// Pure debrief completion/validation orchestration. The router supplies the
// provider call and server-owned oracle inputs; this module decides whether a
// completion is retryable without importing Cloudflare runtime bindings.

import {
  detectDebriefOracleLeak,
  parseModelJson,
  redactDebriefOracle,
  validateDebriefScorecard,
} from "./validate.js";

export const DEBRIEF_INITIAL_MAX_TOKENS = 1200;
// The prompt documents a 1.5-2k-token scorecard. 2400 covers the high end with
// 20% headroom while applying only to the single truncation retry.
export const DEBRIEF_RETRY_MAX_TOKENS = 2400;

const GENERIC_VALIDATION_MESSAGE = "The debrief could not be generated. Please try again.";

export function debriefValidationMessage(subtype) {
  return subtype === "truncated"
    ? "The debrief exceeded the provider output limit. Please try again."
    : GENERIC_VALIDATION_MESSAGE;
}

export async function generateDebriefScorecard({ complete, persona, factMap }) {
  const run = async (maxTokens) => {
    try {
      return await complete(maxTokens);
    } catch {
      return { ok: false, kind: "upstream" };
    }
  };

  let attemptCount = 1;
  let result = await run(DEBRIEF_INITIAL_MAX_TOKENS);
  const initialStopReason = result.stop_reason;
  const attempt = (outcome) => ({
    count: attemptCount,
    ...(initialStopReason ? { initial_stop_reason: initialStopReason } : {}),
    outcome,
  });
  if (!result.ok) {
    return {
      ok: false,
      kind: "upstream",
      upstreamResult: result,
      attempt: attempt("initial_upstream_failed"),
    };
  }

  if (result.stop_reason === "max_tokens") {
    attemptCount = 2;
    result = await run(DEBRIEF_RETRY_MAX_TOKENS);
    if (!result.ok) {
      return {
        ok: false,
        kind: "upstream",
        upstreamResult: result,
        attempt: attempt("retry_upstream_failed"),
      };
    }
    if (result.stop_reason === "max_tokens") {
      return {
        ok: false,
        kind: "validation",
        subtype: "truncated",
        attempt: attempt("retry_truncated"),
        ...(result.usageMetadata ? { usageMetadata: result.usageMetadata } : {}),
      };
    }
  }

  const parsed = parseModelJson(result.text);
  if (!parsed) {
    return {
      ok: false,
      kind: "validation",
      subtype: "unparseable",
      attempt: attempt(attemptCount === 2 ? "retry_invalid" : "invalid"),
    };
  }

  const check = validateDebriefScorecard(parsed);
  if (!check.ok) {
    return {
      ok: false,
      kind: "validation",
      subtype: "wrong_shape",
      errors: check.errors,
      attempt: attempt(attemptCount === 2 ? "retry_invalid" : "invalid"),
    };
  }

  redactDebriefOracle(parsed, persona, factMap);
  const leakField = detectDebriefOracleLeak(parsed, persona, factMap);
  if (leakField) {
    return {
      ok: false,
      kind: "validation",
      subtype: "oracle_leak",
      leakField,
      attempt: attempt(attemptCount === 2 ? "retry_invalid" : "invalid"),
    };
  }

  return {
    ok: true,
    scorecard: parsed,
    attempt: attempt(attemptCount === 2 ? "recovered" : "completed"),
  };
}
