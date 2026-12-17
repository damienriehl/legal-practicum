import { json, errorEnvelope } from "./errors.js";
import { readBoundedJson } from "./editor-endpoints.js";
import { DEMO_STEP_IDS, escapeHtml } from "./editor-map.js";
import { clientIp, hmacHex } from "./session.js";
import { siteverify } from "./turnstile.js";

const COMMENT_FIELDS = new Set(["step", "text", "name", "token"]);
const MAX_REQUEST_BYTES = 16 * 1024;
const MAX_TOKEN_LENGTH = 2048;
const CHECK_FAILED = "The human check failed. Try again.";
const DAILY_LIMIT = "The daily comment limit has been reached.";
const SEND_FAILED = "Could not send your comment. Try again.";

function ceiling(value, fallback) {
  const count = Number(value);
  return Number.isSafeInteger(count) && count > 0 ? count : fallback;
}

export async function reviewerCommentEndpoint(request, env, origin) {
  if (!origin) return errorEnvelope("origin_forbidden", "Origin not allowed.", 403);
  const parsed = await readBoundedJson(request, MAX_REQUEST_BYTES);
  if (!parsed.ok) {
    if (parsed.reason === "too_large")
      return errorEnvelope("request_too_large", "The comment request is too large.", 413);
    return errorEnvelope("validation_error", "Invalid comment request.", 400);
  }
  const body = parsed.value;
  if (!body || typeof body !== "object" || Array.isArray(body) ||
      Object.keys(body).some(field => !COMMENT_FIELDS.has(field))) {
    return errorEnvelope("validation_error", "Invalid comment request.", 400);
  }
  if (!DEMO_STEP_IDS.has(body.step)) return errorEnvelope("validation_error", "Choose a tour step.", 400);
  if (typeof body.text !== "string" || !body.text.trim())
    return errorEnvelope("validation_error", "Enter a comment.", 400);
  if (body.text.length > 1000)
    return errorEnvelope("comment_too_long", "Use 1,000 characters or fewer.", 413);
  if (body.name !== undefined && typeof body.name !== "string")
    return errorEnvelope("validation_error", "Invalid comment request.", 400);
  if (body.name?.length > 80)
    return errorEnvelope("name_too_long", "Use 80 characters or fewer for your name.", 413);
  if (typeof body.token !== "string" || !body.token.trim() || body.token.length > MAX_TOKEN_LENGTH)
    return errorEnvelope("turnstile_failed", CHECK_FAILED, 403);
  if (!env.TURNSTILE_SECRET || !env.SESSION_SIGNING_KEY)
    return errorEnvelope("comment_unavailable", SEND_FAILED, 503);

  const ip = clientIp(request);
  const verified = await siteverify(env.TURNSTILE_SECRET, body.token, ip);
  if (!verified.success) return errorEnvelope("turnstile_failed", CHECK_FAILED, 403);

  try {
    const visitorHash = await hmacHex(env.SESSION_SIGNING_KEY, "reviewer-comments:" + ip);
    const result = await env.EDITOR.getByName("global-v1").recordReviewerComment({
      step: body.step, text: body.text, name: body.name?.trim() || null,
      test: body.text.startsWith("[test]"), visitorHash,
    }, {
      perVisitor: ceiling(env.REVIEWER_COMMENTS_PER_VISITOR_DAY, 10),
      perSite: ceiling(env.REVIEWER_COMMENTS_PER_SITE_DAY, 300),
    });
    if (!result.ok) return errorEnvelope("rate_limited", DAILY_LIMIT, 429);
    return json({ ok: true }, 201);
  } catch {
    return errorEnvelope("comment_unavailable", SEND_FAILED, 503);
  }
}

const readableTime = new Intl.DateTimeFormat("en-US", {
  year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
  timeZone: "UTC", timeZoneName: "short",
});

export function renderReviewerComments(comments) {
  const entries = comments.map(({ step, text, name, created_at, test }) => {
    const date = new Date(created_at);
    return '<li class="card"><p>' + escapeHtml(step) + ' · ' +
      '<span>' + escapeHtml(name || "No name") + '</span> · ' +
      '<time datetime="' + escapeHtml(date.toISOString()) + '">' +
      escapeHtml(readableTime.format(date)) + '</time>' +
      (test ? ' · <strong>Test</strong>' : '') +
      '</p><p class="reviewer-comment">' + escapeHtml(text) + '</p></li>';
  }).join("");
  const html = '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<title>Reviewer comments</title><link rel="icon" href="data:,">' +
    '<link rel="stylesheet" href="/edit/site-assets/fonts.css">' +
    '<link rel="stylesheet" href="/edit/site-assets/theme.css">' +
    '<style>main{max-width:48rem;margin:auto;padding:var(--sp-6)}' +
    'ol{list-style:none;padding:0}.card{margin-block:var(--sp-3);overflow-wrap:anywhere}' +
    '.reviewer-comment{white-space:pre-wrap}</style></head><body><main>' +
    '<p><a href="/edit/">Back to the editor</a></p><h1>Reviewer comments</h1>' +
    (entries ? '<ol>' + entries + '</ol>' : '<p>No comments yet.</p>') +
    '</main><script src="/edit/assets/reviewer-comments.js" defer></script></body></html>';
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } });
}
