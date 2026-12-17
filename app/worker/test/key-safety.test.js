import assert from "node:assert/strict";
import { inspect } from "node:util";
import { mintSession } from "../src/session.js";
import { test } from "node:test";
import bundle from "../personas/personas.generated.json" with { type: "json" };
import { BudgetCounter, durableObject, worker } from "./coverage-runtime-helper.mjs";

const PREFIX = ["sk", "ant", ""].join("-");
const SHAPE = new RegExp(PREFIX + "[A-Za-z0-9_-]{20,}");
const HOSTED = ["exact", "fixture", "H".repeat(36)].join(":");
const OTHER = PREFIX + "api03-" + "B".repeat(36);
const ORIGIN = "https://review.example.test";
const [personaId, persona] = Object.entries(bundle.personas).find(([, entry]) => bundle.rubrics[entry.matter_id]);
const message = [{ role: "user", content: "Tell me what happened." }];

function checkClean(value, label) {
  // Report only the label, even if this assertion catches a leak.
  assert.ok(!value.includes(HOSTED) && !SHAPE.test(value), `Credential exposed in ${label}`);
}

function formatLog(args) { return inspect(args, { depth: null, maxArrayLength: null, maxStringLength: null }); }

test("key-safety assertion catches both configured and other Anthropic key shapes", () => {
  for (const canary of [HOSTED, OTHER]) {
    assert.throws(() => checkClean("prefix " + canary, "canary"), /Credential exposed in canary/);
    assert.throws(() => checkClean(formatLog([{ inner: { canary } }]), "log"), /Credential exposed in log/);
  }
});

test("Worker endpoints, refusals, upstream failures, streaming and logs keep credentials server-side", async (t) => {
  const budget = await durableObject(BudgetCounter);
  t.after(budget.close);
  const env = {
    ALLOWED_ORIGINS: ORIGIN, SESSION_SIGNING_KEY: "synthetic-signing-secret",
    TURNSTILE_ENABLED: "false", ANTHROPIC_API_KEY: HOSTED,
    HOSTED_INTERVIEW_MODEL: "claude-haiku-5-5", HOSTED_DEBRIEF_MODEL: "claude-haiku-5-5",
    HOSTED_FEEDBACK_MODEL: "claude-sonnet-5-5", PUBLIC_BUDGET_CENTS: "500", DEMO_RESERVE_CENTS: "300",
    BUDGET: { getByName: () => budget.object },
  };
  const logs = [];
  for (const level of ["log", "info", "warn", "error", "debug"]) {
    t.mock.method(console, level, (...args) => logs.push(formatLog(args)));
  }
  let upstreamMode = "refusal";
  let usedAuthHeader = true;
  const outbound = [];
  const transport = t.mock.method(globalThis, "fetch", async (url, opts) => {
    const headers = new Headers(opts.headers);
    usedAuthHeader &&= headers.get("x-api-key") === HOSTED;
    headers.delete("x-api-key");
    outbound.push({ url, headers: JSON.stringify([...headers]), body: opts.body });
    if (upstreamMode === "reject") {
      return new Response(HOSTED, { status: 401, headers: { "x-upstream-private": OTHER } });
    }
    if (upstreamMode === "stream-error") {
      return new Response('event: error\ndata: ' + JSON.stringify({ type: "error", error: {
        message: "private request diagnostic " + HOSTED.split(":").join(" "),
      } }) + '\n\n');
    }
    if (upstreamMode === "stream") {
      const frame = (data) => "data: " + JSON.stringify(data) + "\n\n";
      return new Response(
        frame({ type: "message_start", message: { usage: { input_tokens: 100 } } }) +
        frame({ type: "content_block_start", content_block: { type: "thinking", thinking: "" } }) +
        frame({ type: "content_block_delta", delta: { type: "text_delta", text: "Reply " + OTHER.slice(0, 5) } }) +
        frame({ type: "content_block_delta", delta: { type: "text_delta", text: OTHER.slice(5) } }) +
        frame({ type: "message_delta", delta: { stop_reason: "end_turn" }, usage: { output_tokens: 20 } }) +
        frame({ type: "message_stop" }),
      );
    }
    const canaries = HOSTED + " " + OTHER;
    const cards = {
      debrief: () => ({
        schema_version: "1.0.0", matter_id: persona.matter_id, persona_id: personaId,
        axis_a: { facts_elicited: [], revealed_if_asked_missed: [], rapport_gated_unearned: [], rule_4_2_flags: [] },
        axis_b: Object.fromEntries([
          "rapport_opening", "listening_t_funnel", "understanding_goals", "explanation_next_steps", "overall_confidence",
        ].map((id) => [id, { score: 5, comment: "Discussion" }])),
        ethics_score: 0, narrative: canaries, self_reflection_prompt: "What would you ask next?",
      }),
      critique: () => {
        const rubricId = bundle.rubrics[persona.matter_id].id || persona.matter_id + ".rub";
        return {
          schema_version: "1.0.0", matter_id: persona.matter_id, rubric_id: rubricId,
          criteria: [{ criterion_id: rubricId + ".c01", score: 1, weight_points: 2, evidence: "Discussion", suggestions: "Expand reasoning" }],
          total: { earned: 1, possible: 2 }, narrative: canaries, revise_resubmit_note: "Revise",
        };
      },
      memo: () => {
        const instrument = bundle.assessment_instrument;
        return {
          schema_version: "1.0.0", instrument_id: instrument.id,
          instrument_version: instrument.instrument_version, instrument_content_hash: instrument.content_hash,
          headings: instrument.content.dimensions.map(({ id }) => ({
            heading_id: id, evidence_spans: ["Synthetic evidence."], score: 4, rationale: canaries,
          })),
        };
      },
    };
    if (cards[upstreamMode]) {
      return Response.json({
        stop_reason: "end_turn", usage: { input_tokens: 100, output_tokens: 20 },
        content: [{ type: "text", text: JSON.stringify(cards[upstreamMode]()) }],
      });
    }
    return Response.json({
      stop_reason: upstreamMode === "refusal" ? "refusal" : "end_turn",
      content: [{ type: "thinking", thinking: "" }, { type: "text", text: HOSTED + " " + OTHER }],
      usage: { input_tokens: 100, output_tokens: 20, cache_read_input_tokens: HOSTED },
    }, { headers: { "x-upstream-private": HOSTED } });
  });
  async function request(path, { method = "GET", body, headers = {} } = {}) {
    const response = await worker.fetch(new Request("https://worker.example.test" + path, {
      method, headers: { Origin: ORIGIN, ...headers },
      body: body ? JSON.stringify(path === "/v1/memo-assessment" ? { ...body, request_id: crypto.randomUUID() } : body) : undefined,
    }), env, {});
    const text = await response.text();
    checkClean(text, path + " body");
    for (const [name, value] of response.headers) {
      checkClean(name, path + " header name");
      checkClean(value, path + " header value");
    }
    return { status: response.status, text };
  }

  const { token: session_token, sid } = await mintSession(env.SESSION_SIGNING_KEY, { tour: true });
  const input = {
    session_token, persona_id: personaId, matter_id: persona.matter_id,
    messages: message, transcript: message, deliverable_text: "Synthetic evidence.",
  };
  for (let turn = 0; turn < 6; turn++) {
    const turnId = `completed-${turn}`;
    const pre = await budget.object.preflight(sid, { pool: "public", personaId, turnId, maxTurns: 20, skipBudget: true });
    budget.object.settle(sid, null, pre.admissionId, { reply: "Earlier answer" });
  }
  for (const path of ["/v1/chat", "/v1/debrief", "/v1/critique", "/v1/memo-assessment"]) {
    upstreamMode = "refusal";
    const refused = await request(path, { method: "POST", body: input });
    assert.equal(refused.status, 422, path);
    assert.equal(JSON.parse(refused.text).error.code, "model_refusal");
    upstreamMode = "reject";
    assert.equal((await request(path, { method: "POST", body: input })).status, 503);
  }
  for (const [mode, path] of [
    ["debrief", "/v1/debrief"], ["critique", "/v1/critique"], ["memo", "/v1/memo-assessment"],
  ]) {
    upstreamMode = mode;
    const evaluated = await request(path, { method: "POST", body: input });
    assert.equal(evaluated.status, 200, path);
    assert.match(evaluated.text, /\[redacted\] \[redacted\]/, path);
  }
  upstreamMode = "reply";
  const jsonReply = await request("/v1/chat", { method: "POST", body: input });
  const reply = JSON.parse(jsonReply.text);
  assert.equal(reply.reply, "[redacted] [redacted]");
  assert.equal(reply.usage.cache_read_input_tokens, 0);
  env.STREAMING = "true";
  upstreamMode = "stream";
  const streamReply = await request("/v1/chat", { method: "POST", body: input });
  assert.match(streamReply.text, /event: done/);
  assert.match(streamReply.text, /Reply \[redacted\]/);
  upstreamMode = "stream-error";
  const streamError = await request("/v1/chat", { method: "POST", body: input });
  assert.match(streamError.text, /The interview stream was interrupted/);
  assert.doesNotMatch(streamError.text, /private request diagnostic/);
  assert.equal((await request("/v1/chat", {
    method: "OPTIONS", headers: { "Access-Control-Request-Method": "POST" },
  })).status, 204);
  await request("/edit");
  await request("/edit/v1/assessment");
  assert.equal((await request("/missing")).status, 404);
  env.BUDGET = { getByName() { throw new Error(HOSTED + " " + OTHER); } };
  assert.equal((await request("/v1/session")).status, 500);

  assert.equal(transport.mock.callCount(), 14);
  assert.ok(usedAuthHeader, "provider auth header should carry the credential");
  for (const { url, headers, body } of outbound) {
    checkClean(decodeURIComponent(url), "provider URL");
    checkClean(headers, "provider non-auth headers");
    checkClean(body, "provider request body");
  }
  assert.ok(logs.length > 0);
  for (const line of logs) checkClean(line, "Worker log");
});
