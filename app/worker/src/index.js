// index.js — router for the Sonsteng client-interview / debrief / critique Worker.
//
// Invariants:
//  * withCors() wraps EVERY return (success AND error) for allowlisted origins,
//    plus an explicit OPTIONS preflight (see cors.js).
//  * The Worker builds the ENTIRE upstream request server-side. Client input is
//    whitelisted to specific fields; system prompt and max_tokens are never read
//    from the client. The one client-controlled upstream input is the BYOK block
//    (their provider + THEIR key + a model from a per-provider allowlist).
//  * PROVIDER-AGNOSTIC BYOK: requests may carry byok {provider, api_key, model?}
//    for anthropic | openai | google. BYOK skips the spend counter (their money)
//    but every other guard still applies (turn caps, dedupe, session validity,
//    input caps, persona injection, ≥6-turn debrief guard). The user's key is
//    NEVER stored and NEVER logged (see the log-scan unit test).
//  * Keyless hosted calls require a signed tour session.
//  * The BudgetCounter DO is the single authority for spend + turn caps + mint
//    throttle + turn_id dedupe + the debrief ≥6-turn oracle guard.
//  * Non-streaming: await the full JSON, settle the exact usage, then return.

import bundle from "../personas/personas.generated.json" with { type: "json" };
import { parseAllowedOrigins, matchOrigin, handlePreflight, withCors } from "./cors.js";
import { mintSession, verifySession, timingSafeEqualStr, TOUR_SESSION_EXPIRED, utcDay, clientIp, hmacHex } from "./session.js";
import { reviewerCommentEndpoint } from "./reviewer-comments.js";
import { gateSessionMint, turnstileEnabled } from "./turnstile.js";
import { getProvider } from "./providers/registry.js";
import { usesAdaptiveThinking } from "./providers/anthropic.js";
import { hostedInputTokenUpperBound, normalizeTokenCount, worstCaseReserveCents } from "./cost.js";
import { hostedLatestPostStart, hostedLimitResponse, reconcileBudgetTransition } from "./hosted-budget.js";
import { modelJson, scrubModelText, scrubModelValue } from "./model-output.js";
import { buildHostedEvaluationRequest, callUpstream, completeEvaluation } from "./llm-completion.js";
import { DEBRIEF_PROVIDER_MAX_ATTEMPTS, PROVIDER_TIMEOUT_MS } from "./providers/common.js";
import { resolveUpstream, resolvePanelUpstreams } from "./byok.js";
import { renderPersona, buildDebriefPrompt, buildCritiquePrompt, buildMemoScorecardPrompt, rubricCriteriaLabels } from "./prompts.js";
import { validateCritiqueScorecard, validateLearnerResultRequest, parseModelJson } from "./validate.js";
import {
  debriefValidationMessage,
  generateDebriefScorecard,
} from "./debrief.js";
import { MEMO_GRADER_MAX_TOKENS, runFormativeMemoPanel, SUMMATIVE_BLOCKERS } from "./panel.js";
import { buildAssessmentAuditInput, persistAssessmentAudit } from "./assessment-audit.js";
import { resolveAssessmentThresholdConfig } from "./assessment-config.js";
import { json, errorEnvelope, MODEL_REFUSAL_MESSAGE } from "./errors.js";
import { editorFetch, accessDoorwayRedirect } from "./editor.js";
import { legacyEditorHostRedirect, publicHostRedirect } from "./host-routing.js";
import { buildStreamingRequest, streamingEnabled, supportsStreaming, startProviderStream, makeChatTransform, pipeProviderStream, drainHostedStream } from "./chat-stream.js";

export { BudgetCounter } from "./budget.js";
export { EditorStore } from "./editor-store.js";

// ---- Tunables ---------------------------------------------------------------
const PER_IP_MINT_CEILING = 20;      // coarse per-IP session-mint brake (~20/day)
const MAX_MESSAGE_CHARS = 4000;      // per-message input cap
const MAX_MESSAGES = 60;             // message-array length ceiling
const MAX_TOTAL_INPUT_CHARS = 24000; // total chat input cap
const CRITIQUE_MAX_CHARS = 18000;    // /critique deliverable size cap (graceful 413)
const MEMO_ASSESSMENT_MAX_CHARS = 18000;
const DEBRIEF_MIN_TURNS = 6;         // debrief-oracle guard
const WARNING_TURN = 15;             // in-character "checks watch"
const CHAT_MAX_TOKENS = 300;
const CRITIQUE_MAX_TOKENS = 1500;

// ---- helpers ----------------------------------------------------------------
function capsFor(env) {
  const maxTurns = parseInt(env.MAX_TURNS, 10) || 20;
  return {
    maxTurns,
    maxSessionsPerDay: parseInt(env.MAX_SESSIONS_PER_DAY, 10) || 200,
    maxAssessmentsPerSessionDay: Math.max(
      1,
      parseInt(env.MAX_ASSESSMENTS_PER_SESSION_DAY, 10) || maxTurns
    ),
  };
}

function budgetStub(env) {
  return env.BUDGET.getByName("global-v1");
}

function logMeta(fields) {
  // Metadata-only structured log (no message content, no query strings). Synchronous.
  try { console.log(scrubModelText(JSON.stringify({ t: Date.now(), ...fields }))); } catch {}
}

// Resolve the upstream (BYOK or hosted) for a request body, or return the typed
// error Response. NEVER log the resolved object — it carries an API key.
function upstreamOrError(env, body, session, task) {
  const up = resolveUpstream(env, body.byok, { tour: session.tour, day: session.d, task });
  if (!up.ok) return { error: errorEnvelope(up.code, up.message, up.status) };
  return { up };
}

// Map an upstream failure to the right envelope. A 4xx "config" failure on a
// BYOK call almost always means the USER'S key or model was rejected — surface
// it as a plain validation_error (never in-character). Hosted config failures
// are OUR bug: log-and-alert semantics, generic upstream error to the client.
function upstreamFailureResponse(up, result, ev, metadata = {}) {
  logMeta({
    ...metadata,
    ev,
    mode: up.mode,
    provider: up.provider,
    kind: result.kind,
    status: result.status || 0,
  });
  if (result.kind === TOUR_SESSION_EXPIRED.code) {
    return errorEnvelope(TOUR_SESSION_EXPIRED.code, TOUR_SESSION_EXPIRED.message, TOUR_SESSION_EXPIRED.status);
  }
  if (result.kind === "cap") return hostedLimitResponse(result.resetAt);
  if (result.kind === "refusal") return errorEnvelope("model_refusal", MODEL_REFUSAL_MESSAGE, 422);
  if (result.kind === "config" && up.mode === "byok") {
    return errorEnvelope(
      "validation_error",
      `The ${up.provider} API rejected the request (HTTP ${result.status}). Check your API key and model.`,
      400
    );
  }
  return errorEnvelope("upstream_unavailable", "The interview service is temporarily unavailable.", 503);
}

const tourReservationByModel = new Map();

function tourUpstream(url, env) {
  const task = url.searchParams.get("step") ?? "feedback";
  if (task !== "interview" && task !== "feedback") {
    return { ok: false, code: "validation_error", message: "Unknown demo step.", status: 400 };
  }
  return resolveUpstream(env, null, { tour: true, day: utcDay(), task });
}

function tourAvailability(budget, pool, upstream, maxSessionsPerDay) {
  // Size a conservative admission reserve against the requested step's model.
  // The maximum escaped memo and rubric provide headroom for a live session.
  let reserveCents = tourReservationByModel.get(upstream.model);
  if (reserveCents === undefined) {
    const prompt = buildMemoScorecardPrompt(bundle.memo_scorecard_template, {
      instrument: bundle.assessment_instrument,
      // One UTF-16 code unit can expand to six bytes when JSON-escaped.
      submission: "\0".repeat(MEMO_ASSESSMENT_MAX_CHARS),
    });
    const request = buildHostedEvaluationRequest(upstream, prompt, MEMO_GRADER_MAX_TOKENS);
    reserveCents = Math.max(1, worstCaseReserveCents(
      upstream.model, hostedInputTokenUpperBound(request.body), MEMO_GRADER_MAX_TOKENS,
    ));
    tourReservationByModel.set(upstream.model, reserveCents);
  }
  return budget.hostedAvailability({ ...upstream.caps, pool, reserveCents, maxSessionsPerDay });
}

async function handleDemoStatus(url, env) {
  const upstream = tourUpstream(url, env);
  const hosted = Boolean(upstream.ok && turnstileEnabled(env) && env.TURNSTILE_SECRET);
  const availability = hosted
    ? await tourAvailability(budgetStub(env), "public", upstream, capsFor(env).maxSessionsPerDay)
    : null;
  return json({ hosted, limit_reached: availability?.reason === "cap_exceeded" });
}

// ---- GET /v1/session --------------------------------------------------------
async function handleSession(request, env, origin) {
  const url = new URL(request.url);
  const bypass = url.searchParams.get("bypass");
  const caps = capsFor(env);

  let isDemo = false;
  if (bypass && env.DEMO_BYPASS_TOKEN) {
    isDemo = await timingSafeEqualStr(bypass, env.DEMO_BYPASS_TOKEN);
  }

  const tour = url.searchParams.get("tour") === "1";
  const tsToken = url.searchParams.get("cf_ts") || "";
  const gate = await gateSessionMint({ env, token: tsToken, isDemo, tour, ip: clientIp(request) });
  if (!gate.ok) {
    logMeta({ ev: "mint_turnstile_reject", reason: gate.reason });
    return errorEnvelope(gate.code, gate.message, gate.status);
  }

  const ipHash = await hmacHex(env.SESSION_SIGNING_KEY, clientIp(request));
  const stub = budgetStub(env);
  const pool = isDemo ? "demo" : "public";
  if (tour) {
    const upstream = tourUpstream(url, env);
    if (!upstream.ok) return errorEnvelope(upstream.code, upstream.message, upstream.status);
    const availability = await tourAvailability(stub, pool, upstream, caps.maxSessionsPerDay);
    if (availability.reason === "cap_exceeded") return hostedLimitResponse(availability.resetAt);
  }
  const mint = await stub.mint(ipHash, {
    maxSessionsPerDay: caps.maxSessionsPerDay,
    perIpCeiling: PER_IP_MINT_CEILING,
    bypass: isDemo && !tour, tour,
  });
  if (!mint.ok) {
    if (mint.reason === "cap_exceeded") return hostedLimitResponse(mint.resetAt);
    logMeta({ ev: "mint_denied", ipHash, reason: mint.reason });
    return errorEnvelope("rate_limited", "Too many sessions have been started today. Please try again later.", 429);
  }

  const { token, sid } = await mintSession(env.SESSION_SIGNING_KEY, {
    pool, tour, day: mint.day,
  });
  logMeta({ ev: "mint", ipHash, pool });
  return json({ session_token: token, sid, pool, max_turns: caps.maxTurns });
}

// ---- shared: verify token + read whitelisted body ---------------------------
async function readJson(request) {
  try { return await request.json(); } catch { return null; }
}

function validMessages(messages) {
  if (!Array.isArray(messages) || messages.length === 0 || messages.length > MAX_MESSAGES) return null;
  let total = 0;
  const clean = [];
  for (const m of messages) {
    if (!m || (m.role !== "user" && m.role !== "assistant") || typeof m.content !== "string") return null;
    if (m.content.length > MAX_MESSAGE_CHARS) return null;
    total += m.content.length;
    if (total > MAX_TOTAL_INPUT_CHARS) return null;
    clean.push({ role: m.role, content: m.content });
  }
  return clean;
}

// ---- POST /v1/chat ----------------------------------------------------------
async function handleChat(request, env, ctx) {
  const body = await readJson(request);
  if (!body) return errorEnvelope("validation_error", "Malformed JSON body.", 400);

  const session = await verifySession(env.SESSION_SIGNING_KEY, body.session_token);
  if (!session) return errorEnvelope("session_invalid", "Invalid or expired session token.", 401);

  const personaId = body.persona_id;
  const matterId = body.matter_id;
  const turnId = typeof body.turn_id === "string" && body.turn_id ? body.turn_id : crypto.randomUUID();
  const messages = validMessages(body.messages);
  if (!messages) return errorEnvelope("validation_error", "messages failed validation (role/content/size).", 400);
  if (typeof personaId !== "string" || typeof matterId !== "string")
    return errorEnvelope("validation_error", "matter_id and persona_id are required.", 400);

  const persona = bundle.personas[personaId];
  if (!persona || persona.matter_id !== matterId)
    return errorEnvelope("validation_error", "Unknown persona for this matter.", 400);

  const { up, error } = upstreamOrError(env, body, session, "interview");
  if (error) return error;

  const caps = capsFor(env);
  const stub = budgetStub(env);
  const system = { prefix: bundle.segment_a, tail: renderPersona(persona) };
  const adaptive = up.provider === "anthropic" && usesAdaptiveThinking(up.model);
  if (adaptive && messages.at(-1).role !== "user") {
    return errorEnvelope("validation_error", "The interview must end with a user message.", 400);
  }
  const stream = streamingEnabled(env) && supportsStreaming(up.provider);
  const opts = { up, system, messages, maxTokens: CHAT_MAX_TOKENS };
  let requestBody;
  let reserveCents = 0;
  let inputBound;
  if (!up.skipBudget) {
    requestBody = stream ? buildStreamingRequest(opts) : getProvider(up.provider).buildRequest({
      ...opts, providerCfg: up,
    });
    requestBody.body = JSON.stringify(requestBody.body);
    inputBound = hostedInputTokenUpperBound(requestBody.body);
    reserveCents = worstCaseReserveCents(up.model, inputBound, CHAT_MAX_TOKENS);
  }

  // BYOK: skipBudget — no spend gate, no reserve (their key, their money). Turn
  // cap, turn_id dedupe, and persona-turn counting still enforced in the DO.
  const latestPostStart = hostedLatestPostStart();
  const admissionId = crypto.randomUUID();
  let unknownBillingUntil;
  const fail = (usage, retainReserve, completedDay) => reconcileBudgetTransition(() => stub.fail(
    session.sid, up.skipBudget ? null : usage, admissionId, personaId, up.model, retainReserve, completedDay,
    unknownBillingUntil,
  ));
  let pre;
  try {
    pre = await stub.preflight(session.sid, {
      personaId, pool: session.p,
      ...up.caps, hostedDay: up.skipBudget ? undefined : session.d,
      maxTurns: caps.maxTurns, reserveCents, inputBound, turnId, admissionId, skipBudget: up.skipBudget,
    });
  } catch (error) {
    // The reservation may have committed before the admission RPC failed.
    if (session.tour !== true) {
      await fail(null, false);
      throw error;
    }
  }
  const admissionConfirmed = pre?.ok === true && (pre.replay === true || pre.admissionId === admissionId);
  const admissionRefused = pre?.ok === false && typeof pre.reason === "string";
  if (!admissionConfirmed && !admissionRefused) {
    await fail(null, false);
    return errorEnvelope("upstream_unavailable", "The interview service is temporarily unavailable.", 503);
  }

  if (pre.ok && pre.replay === true) {
    if (session.tour === true) {
      // Older receipts omit turn metadata. Whitelist the replay fields.
      const turn = pre.result.turn ?? pre.turn;
      const remaining = pre.result.remaining ?? pre.remaining;
      const state = pre.result.state ?? (remaining === 0 ? "ended" : turn >= WARNING_TURN ? "warning" : "active");
      const receipt = { completed: true, turn, remaining, state, usage: pre.result.usage };
      return errorEnvelope("tour_reply_unavailable", "That answer was already sent.", 409, { receipt });
    }
    return json(pre.result);
  }
  if (!pre.ok) {
    if (pre.reason === "turn_limit")
      return errorEnvelope("turn_limit", "This interview has reached its turn limit.", 429);
    if (pre.reason === "duplicate")
      return errorEnvelope(session.tour ? "tour_turn_pending" : "validation_error", "A request for this turn is already in progress.", 409);
    if (pre.reason === TOUR_SESSION_EXPIRED.code) {
      return errorEnvelope(TOUR_SESSION_EXPIRED.code, TOUR_SESSION_EXPIRED.message, TOUR_SESSION_EXPIRED.status);
    }
    if (pre.reason === "cap_exceeded") return hostedLimitResponse(pre.resetAt);
    return errorEnvelope("upstream_unavailable", "The interview service is temporarily unavailable.", 503);
  }

  const turn = pre.turn;
  const state = turn >= caps.maxTurns ? "ended" : turn >= WARNING_TURN ? "warning" : "active";
  // Assemble the client-facing turn payload from the settled `usage`. Shared by
  // both the non-streaming and streaming paths so the client sees the same
  // numbers either way.
  const buildPayload = (reply, usage = {}) => ({
    reply,
    turn,
    remaining: pre.remaining,
    state,
    usage: {
      input_tokens: normalizeTokenCount(usage.input_tokens),
      output_tokens: normalizeTokenCount(usage.output_tokens),
      cache_read_input_tokens: normalizeTokenCount(usage.cache_read_input_tokens),
    },
  });

  const settle = async (payload, usage, retainReserve, completedDay) => {
    const receipt = session.tour === true
      ? { completed: true, turn, remaining: pre.remaining, state, usage: payload.usage }
      : payload;
    const settled = await reconcileBudgetTransition(() => stub.settle(
      session.sid, up.skipBudget ? null : usage, admissionId, receipt, up.model, retainReserve, completedDay,
      unknownBillingUntil,
    ));
    if (!settled?.ok) throw new Error("Chat settlement could not be confirmed.");
  };

  // A reservation can be acknowledged just after midnight. In that case no
  // POST has started, so release it and require a fresh verified tour.
  if (!up.skipBudget && session.d !== utcDay()) {
    await fail(null, false);
    return errorEnvelope(TOUR_SESSION_EXPIRED.code, TOUR_SESSION_EXPIRED.message, TOUR_SESSION_EXPIRED.status);
  }

  if (!up.skipBudget && Date.now() >= latestPostStart) {
    await fail(null, false);
    return upstreamFailureResponse(up, { kind: "upstream" }, "chat_admission_timed_out");
  }

  if (stream) {
    const providerDeadline = Date.now() + PROVIDER_TIMEOUT_MS;
    const started = await startProviderStream({ ...opts, request: requestBody });
    if (!started.ok) {
      await fail(null, !!started.ambiguous);
      return upstreamFailureResponse(up, started, "chat_upstream_fail");
    }
    let terminalUsage;
    let terminalDay;
    const stopUpstream = up.skipBudget ? null : new AbortController();
    const terminal = up.skipBudget ? null : new AbortController();
    const transform = makeChatTransform({
      hosted: !up.skipBudget,
      provider: up.provider,
      hostedSecret: env.ANTHROPIC_API_KEY,
      holdForRefusal: adaptive,
      buildDonePayload: buildPayload,
      onAccounting: (usage, completedDay) => {
        terminalUsage = usage;
        terminalDay = completedDay;
        terminal?.abort();
      },
      onSettle: async (payload, usage, _text, { usageComplete, completedDay }) => {
        await settle(payload, usage, !usageComplete, completedDay);
        logMeta({ ev: "chat_ok", stream: true, mode: up.mode, provider: up.provider, pool: session.p, turn, cache_read: payload.usage.cache_read_input_tokens });
      },
      onFailure: async (usage, _text, { refused, usageComplete, completedDay }) => {
        const finalized = await fail(usage, !usageComplete, completedDay);
        if (!finalized?.ok) throw new Error("Chat failure settlement could not be confirmed.");
        logMeta({ ev: "chat_stream_fail", kind: refused ? "refusal" : "provider", mode: up.mode, provider: up.provider, pool: session.p, turn });
      },
    });
    const normalized = pipeProviderStream({
      upstreamBody: started.upstream.body,
      transform,
      onFailure: () => fail(terminalUsage ?? null, !terminalUsage, terminalDay),
      stopSignal: stopUpstream?.signal,
    });
    // withCors() (applied by the router) preserves this streaming body + headers.
    const body = stopUpstream ? drainHostedStream(normalized, ctx, stopUpstream, terminal.signal, () => {
      unknownBillingUntil = Math.max(Date.now(), providerDeadline);
    }) : normalized;
    return new Response(body, {
      status: 200,
      headers: {
        "content-type": "text/event-stream; charset=utf-8",
        "cache-control": "no-store",
        "x-sonsteng-stream": "1", // robust client-side detection signal
      },
    });
  }

  const result = await callUpstream(up, {
    ...opts, request: requestBody, providerMaxAttempts: up.skipBudget ? undefined : 1,
  });

  if (result.ok && !result.text.trim()) {
    result.ok = false;
    result.kind = "refusal";
  }
  const retainReserve = !!result.ambiguous_attempts;
  if (!result.ok) {
    await fail(result.usage, retainReserve, result.completedDay);
    return upstreamFailureResponse(up, result, "chat_upstream_fail");
  }

  const payload = buildPayload(scrubModelText(result.text, env.ANTHROPIC_API_KEY), result.usage);
  try {
    await settle(payload, result.usage, retainReserve, result.completedDay);
  } catch {
    await fail(result.usage, retainReserve, result.completedDay);
    return upstreamFailureResponse(up, { kind: "upstream" }, "chat_settle_unconfirmed");
  }
  logMeta({ ev: "chat_ok", mode: up.mode, provider: up.provider, pool: session.p, turn, cache_read: payload.usage.cache_read_input_tokens });
  return json(payload);
}

// ---- POST /v1/debrief -------------------------------------------------------
async function handleDebrief(request, env, origin) {
  const body = await readJson(request);
  if (!body) return errorEnvelope("validation_error", "Malformed JSON body.", 400);
  const routing = validateLearnerResultRequest(body);
  if (!routing.ok) return errorEnvelope("validation_error", routing.error, 400);

  const session = await verifySession(env.SESSION_SIGNING_KEY, body.session_token);
  if (!session) return errorEnvelope("session_invalid", "Invalid or expired session token.", 401);

  const personaId = body.persona_id;
  const matterId = body.matter_id;
  const transcript = validMessages(body.transcript);
  if (typeof personaId !== "string" || typeof matterId !== "string" || !transcript)
    return errorEnvelope("validation_error", "matter_id, persona_id, and transcript are required.", 400);

  const persona = bundle.personas[personaId];
  if (!persona || persona.matter_id !== matterId)
    return errorEnvelope("validation_error", "Unknown persona for this matter.", 400);

  const { up, error } = upstreamOrError(env, body, session, "debrief");
  if (error) return error;

  const stub = budgetStub(env);

  // Debrief-oracle guard: the sid must have really conducted this interview.
  // Applies to BYOK too — the guard protects the answer key, not the budget.
  const committed = await stub.committedTurnsForPersona(session.sid, personaId);
  if (committed < DEBRIEF_MIN_TURNS)
    return errorEnvelope("session_invalid", "No completed interview found for this persona.", 403);

  const prompt = buildDebriefPrompt(bundle.debrief_template, {
    matterId, personaId, persona,
    factMap: bundle.fact_map[personaId] || {},
    transcript, interviewerOnOpposingSide: false,
  });
  const outcome = await generateDebriefScorecard({
    complete: (maxTokens) => completeEvaluation(
      stub, session, up, prompt, maxTokens, true, DEBRIEF_PROVIDER_MAX_ATTEMPTS,
    ),
    persona,
    factMap: bundle.fact_map[personaId] || {},
  });
  const attemptMetadata = {
    attempt_count: outcome.attempt.count,
    attempt_outcome: outcome.attempt.outcome,
    ...(outcome.attempt.initial_stop_reason
      ? { initial_stop_reason: outcome.attempt.initial_stop_reason }
      : {}),
  };
  if (!outcome.ok && outcome.kind === "upstream") {
    return upstreamFailureResponse(
      up,
      outcome.upstreamResult,
      "debrief_upstream_fail",
      { pool: session.p, ...attemptMetadata },
    );
  }
  if (!outcome.ok) {
    const metadata = {
      provider: up.provider,
      validation_subtype: outcome.subtype,
      ...attemptMetadata,
      ...(outcome.subtype === "truncated" && outcome.usageMetadata
        ? {
          promptTokenCount: outcome.usageMetadata.promptTokenCount,
          candidatesTokenCount: outcome.usageMetadata.candidatesTokenCount,
          thoughtsTokenCount: outcome.usageMetadata.thoughtsTokenCount,
          totalTokenCount: outcome.usageMetadata.totalTokenCount,
        }
        : {}),
    };
    if (outcome.subtype === "oracle_leak") {
      logMeta({ ev: "debrief_oracle_leak", ...metadata, field: outcome.leakField });
    } else {
      logMeta({
        ev: "debrief_invalid",
        ...metadata,
      });
    }
    return errorEnvelope("validation_error", debriefValidationMessage(outcome.subtype), 502);
  }

  logMeta({
    ev: "debrief_ok",
    mode: up.mode,
    provider: up.provider,
    pool: session.p,
    ...attemptMetadata,
  });
  return modelJson({ scorecard: outcome.scorecard }, env);
}

// ---- POST /v1/memo-assessment ---------------------------------------------
async function handleMemoAssessment(request, env, origin) {
  const body = await readJson(request);
  if (!body) return errorEnvelope("validation_error", "Malformed JSON body.", 400);
  const routing = validateLearnerResultRequest(body);
  if (!routing.ok) return errorEnvelope("validation_error", routing.error, 400);

  // Memo assessment is deliberately formative-only. No request field can promote the
  // assessment_use while calibration and provider-terms prerequisites remain.
  if (body.assessment_use != null && body.assessment_use !== "formative") {
    return errorEnvelope("validation_error", "Memo assessment is available for formative use only.", 400);
  }

  const thresholdResolution = resolveAssessmentThresholdConfig(
    body.assessment_config,
    bundle.assessment_instrument
  );
  if (!thresholdResolution.ok) {
    if (thresholdResolution.kind === "request") {
      return errorEnvelope("validation_error", thresholdResolution.error, 400);
    }
    logMeta({ ev: "memo_assessment_threshold_contract_failed" });
    return errorEnvelope("validation_error", "The memo assessment threshold contract failed.", 502);
  }

  const session = await verifySession(env.SESSION_SIGNING_KEY, body.session_token);
  if (!session) return errorEnvelope("session_invalid", "Invalid or expired session token.", 401);

  const submission = body.deliverable_text;
  if (typeof submission !== "string" || submission.length === 0) {
    return errorEnvelope("validation_error", "deliverable_text is required.", 400);
  }
  if (submission.length > MEMO_ASSESSMENT_MAX_CHARS) {
    return errorEnvelope(
      "validation_error",
      `Deliverable exceeds the ${MEMO_ASSESSMENT_MAX_CHARS}-character limit.`,
      413
    );
  }

  const requestId = session.tour ? body.request_id : undefined;
  if (session.tour && (typeof requestId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(requestId))) {
    return errorEnvelope("validation_error", "A demo feedback request ID is required.", 400);
  }

  const panel = resolvePanelUpstreams(env, {
    byok: body.byok, byokPanel: body.byok_panel, tour: session.tour, day: session.d,
  });
  if (!panel.ok) return errorEnvelope(panel.code, panel.message, panel.status);

  const caps = capsFor(env);
  const stub = budgetStub(env);
  const assessmentClaim = await stub.claimAssessmentRequest(session.sid, caps.maxAssessmentsPerSessionDay, requestId);
  if (!assessmentClaim.ok) {
    const receipt = assessmentClaim.receipt;
    if (receipt) {
      return receipt.state === "pending"
        ? errorEnvelope("tour_feedback_pending", "This memo is still being read.", 409, { receipt })
        : errorEnvelope("tour_feedback_unavailable", "This memo was already submitted.", 409, { receipt });
    }
    logMeta({ ev: "memo_assessment_rate_limited", reason: assessmentClaim.reason });
    return errorEnvelope("rate_limited", "This session has reached the daily memo assessment limit.", 429);
  }
  const credentials = [env.ANTHROPIC_API_KEY, body.session_token, ...panel.graders.map((grader) => grader.apiKey)];
  let assessment;
  let outcome = "failed";
  try {
    const run = await runFormativeMemoPanel({
      submission,
      instrument: bundle.assessment_instrument,
      thresholdConfig: thresholdResolution.config,
      scorecardTemplate: bundle.memo_scorecard_template,
      graders: panel.graders,
      complete: ({ grader, prompt, maxTokens, jsonMode }) => completeEvaluation(
        stub, session, grader, prompt, maxTokens, jsonMode, grader.skipBudget ? undefined : 1,
      ),
    });
    if (!run.ok && run.kind === "upstream") {
      if (run.upstreamResult.kind === "cap" || run.upstreamResult.kind === TOUR_SESSION_EXPIRED.code) outcome = null;
      return upstreamFailureResponse(run.grader, run.upstreamResult, "memo_assessment_upstream_fail");
    }
    if (!run.ok) {
      logMeta({ ev: "memo_assessment_invalid" });
      return errorEnvelope("validation_error", "The memo assessment could not be generated. Please try again.", 502);
    }

    const blockers = new Set(run.result.summative_blockers || []);
    if (run.result.assessment_use !== "formative" || run.result.summative_eligible !== false ||
        !SUMMATIVE_BLOCKERS.every((blocker) => blockers.has(blocker))) {
      logMeta({ ev: "memo_assessment_safety_contract_failed" });
      return errorEnvelope("validation_error", "The memo assessment safety contract failed.", 502);
    }

    assessment = scrubModelValue(run.result, ...credentials);
    outcome = "completed";
  } finally {
    if (requestId) {
      // An unconfirmed outcome leaves the pending fence in place.
      // Releasing a rejected admission is conditional and must run only once.
      if (outcome === null) await stub.finishTourAssessment(requestId, null);
      else await reconcileBudgetTransition(() => stub.finishTourAssessment(requestId, outcome));
    }
  }
  if (session.tour === true) return json({ assessment });

  // Persist the redacted evidence and result before returning a reviewable assessment.
  const auditId = `memo-assessment-${crypto.randomUUID()}`;
  const audit = await persistAssessmentAudit(env, buildAssessmentAuditInput({
    id: auditId,
    submission: scrubModelValue(submission, ...credentials),
    instrument: bundle.assessment_instrument,
    result: assessment,
    graders: panel.graders,
    sessionToken: body.session_token,
    retentionDays: env.ASSESSMENT_AUDIT_RETENTION_DAYS,
  }));
  if (!audit.ok) {
    logMeta({ ev: "memo_assessment_audit_fail", reason: audit.reason || "unknown" });
    return errorEnvelope("upstream_unavailable", "The memo assessment audit could not be recorded. Please try again.", 503);
  }

  logMeta({
    ev: "memo_assessment_ok",
    pool: session.p,
    assurance: assessment.assurance,
    providers: assessment.providers.map((provider) => provider.provider).join(","),
  });
  return json({ assessment, assessment_audit_id: audit.assessment_audit_id });
}

// ---- POST /v1/critique ------------------------------------------------------
async function handleCritique(request, env, origin) {
  const body = await readJson(request);
  if (!body) return errorEnvelope("validation_error", "Malformed JSON body.", 400);
  const routing = validateLearnerResultRequest(body);
  if (!routing.ok) return errorEnvelope("validation_error", routing.error, 400);

  const session = await verifySession(env.SESSION_SIGNING_KEY, body.session_token);
  if (!session) return errorEnvelope("session_invalid", "Invalid or expired session token.", 401);

  const matterId = body.matter_id;
  const deliverable = body.deliverable_text;
  if (typeof matterId !== "string" || typeof deliverable !== "string")
    return errorEnvelope("validation_error", "matter_id and deliverable_text are required.", 400);
  if (deliverable.length > CRITIQUE_MAX_CHARS)
    return errorEnvelope("validation_error", `Deliverable exceeds the ${CRITIQUE_MAX_CHARS}-character limit.`, 413);

  const rubric = bundle.rubrics && bundle.rubrics[matterId];
  if (!rubric) return errorEnvelope("validation_error", "No rubric is available for this matter.", 400);
  const rubricId = rubric.id && /^m\d{2}\.rub$/.test(rubric.id) ? rubric.id : matterId + ".rub";

  const { up, error } = upstreamOrError(env, body, session, "feedback");
  if (error) return error;

  const prompt = buildCritiquePrompt(bundle.critique_template, {
    matterId, rubricId, rubric, deliverable,
  });
  const result = await completeEvaluation(
    budgetStub(env), session, up, prompt, CRITIQUE_MAX_TOKENS, true,
    up.skipBudget ? undefined : 1,
  );
  if (!result.ok) return upstreamFailureResponse(up, result, "critique_upstream_fail");

  const parsed = parseModelJson(result.text);
  const check = parsed && validateCritiqueScorecard(parsed);
  if (!parsed || !check.ok) {
    logMeta({ ev: "critique_invalid" });
    return errorEnvelope("validation_error", "The critique could not be generated. Please try again.", 502);
  }

  logMeta({ ev: "critique_ok", mode: up.mode, provider: up.provider, pool: session.p });
  return modelJson({ scorecard: parsed, criteria_labels: rubricCriteriaLabels(rubric) }, env);
}

// ---- router -----------------------------------------------------------------
export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const statusPath = url.pathname === "/v1/demo-status";
    function cachePolicy(response) {
      if (statusPath) response.headers.set("Cache-Control", "no-store");
      return response;
    }

    // The /edit surface is a self-contained router with its OWN auth, CORS
    // allowlist (the worker's edit origin only), CSRF guard, and strict security
    // headers. It never touches the chat/BYOK path below. Delegated before the
    // chat CORS handling so /edit responses carry the edit headers, not chat CORS.
    // ---- Access door: the bare hostname is a doorway (plan KTD7) ------------
    // Placed before the /edit delegation so it cannot shadow any real path. The
    // decision itself lives in editor.js so it is testable — this module imports
    // cloudflare:workers and cannot be loaded by the test runner.
    const publicRedirect = publicHostRedirect(env, url);
    if (publicRedirect) return cachePolicy(publicRedirect);

    const legacyRedirect = legacyEditorHostRedirect(env, url);
    if (legacyRedirect) return cachePolicy(legacyRedirect);

    const doorway = accessDoorwayRedirect(env, url);
    if (doorway) return doorway;

    if (url.pathname === "/edit" || url.pathname.startsWith("/edit/")) {
      try {
        return await editorFetch(request, env, ctx);
      } catch {
        logMeta({ ev: "edit_unhandled" });
        return new Response("Not found.", {
          status: 500,
          headers: { "content-type": "text/plain; charset=utf-8", "Cache-Control": "private, no-store" },
        });
      }
    }

    const allowed = parseAllowedOrigins(env.ALLOWED_ORIGINS);
    if (request.method === "OPTIONS") return cachePolicy(handlePreflight(request, allowed));

    const origin = matchOrigin(request, allowed);
    // Origin present but not allowlisted -> 403 with NO CORS (browser blocks it).
    if ((request.headers.get("Origin") || statusPath) && !origin) {
      return cachePolicy(errorEnvelope("origin_forbidden", "Origin not allowed.", 403));
    }

    let response;
    try {
      if (request.method === "GET" && url.pathname === "/v1/session") {
        response = await handleSession(request, env, origin);
      } else if (request.method === "GET" && statusPath) {
        response = await handleDemoStatus(url, env);
      } else if (request.method === "POST" && url.pathname === "/v1/reviewer-comments") {
        response = await reviewerCommentEndpoint(request, env, origin);
      } else if (request.method === "POST" && url.pathname === "/v1/chat") {
        response = await handleChat(request, env, ctx);
      } else if (request.method === "POST" && url.pathname === "/v1/debrief") {
        response = await handleDebrief(request, env, origin);
      } else if (request.method === "POST" && url.pathname === "/v1/memo-assessment") {
        response = await handleMemoAssessment(request, env, origin);
      } else if (request.method === "POST" && url.pathname === "/v1/critique") {
        response = await handleCritique(request, env, origin);
      } else {
        response = errorEnvelope("validation_error", "Not found.", 404);
      }
    } catch {
      // Never passThroughOnException; always an in-character-safe JSON error + CORS.
      logMeta({ ev: "unhandled" });
      response = errorEnvelope("upstream_unavailable", "An unexpected error occurred.", 500);
    }

    return withCors(cachePolicy(response), origin);
  },
};
