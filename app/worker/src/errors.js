// errors.js — the typed error envelope + JSON response helpers. No cloudflare
// imports, so it is unit-testable under node. Every non-200 the Worker returns
// uses errorEnvelope, and (for allowlisted origins) is wrapped by withCors so the
// browser never masks it as an opaque CORS error.
//
// Envelope shape (API-CONTRACTS.md): { error: { code, message, in_character? } }.
// in_character is supplied for cap_exceeded / turn_limit / upstream_unavailable so
// the UI can show the client's in-character line instead of a raw error.

export const ERROR_CODES = new Set([
  "cap_exceeded",
  "model_refusal",
  "turn_limit",
  "rate_limited",
  "validation_error",
  "upstream_unavailable",
  "origin_forbidden",
  "session_invalid",
  "tour_session_expired",
  "tour_reply_unavailable",
  "tour_turn_pending",
  "tour_feedback_pending",
  "tour_feedback_unavailable",
  "no_hosted_key",
]);

export const IN_CHARACTER = {
  cap_exceeded: "I'm sorry — I've run out of time today and need to get going. Thank you, this was helpful.",
  turn_limit: "I've kept you a while and I really should get going. Thank you — this gave me a lot to think about.",
  upstream_unavailable: "Sorry — you're cutting out, I can barely hear you. This connection is terrible. Can we try again in a moment?",
};

export function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "content-type": "application/json" },
  });
}

export function errorEnvelope(code, message, status, extra = {}) {
  const err = { code, message };
  if (IN_CHARACTER[code]) err.in_character = IN_CHARACTER[code];
  if (extra.in_character) err.in_character = extra.in_character;
  if (extra.reset_at) err.reset_at = extra.reset_at;
  return json(extra.receipt ? { error: err, receipt: extra.receipt } : { error: err }, status);
}

export const MODEL_REFUSAL_MESSAGE = "The AI could not respond to this request. Try rephrasing it.";
