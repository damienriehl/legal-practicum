import { isIP } from "node:net";
import { json, errorEnvelope } from "./errors.js";
import { readBoundedJson } from "./editor-endpoints.js";
import { DEMO_STEP_IDS, escapeHtml } from "./editor-map.js";
import { hmacHex } from "./session.js";
import { siteverify } from "./turnstile.js";

const COMMENT_FIELDS = new Set(["step", "text", "name", "token", "submissionId"]);
const SUBMISSION_ID = /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i;
const MAX_REQUEST_BYTES = 16 * 1024;
const MAX_TOKEN_LENGTH = 2048;
const CHECK_FAILED = "The human check failed. Try again.";
const DAILY_LIMIT = "The daily comment limit has been reached.";
const ATTEMPT_LIMIT = "Too many attempts. Try again in a few minutes.";
const SEND_FAILED = "Could not send your comment. Try again.";

function ceiling(value, fallback, max = Number.MAX_SAFE_INTEGER) {
  const count = Number(value);
  return Number.isSafeInteger(count) && count > 0 && count <= max ? count : fallback;
}

function trustedIp(request) {
  const ip = request.headers.get("CF-Connecting-IP") || "";
  const version = isIP(ip);
  if (!version || ip.includes("%")) return null;
  return version === 6 ? new URL("http://[" + ip + "]/").hostname.slice(1, -1) : ip;
}

function visitorAddress(ip) {
  if (!ip.includes(":")) return ip;
  const [head, tail] = ip.split("::");
  const groups = head ? head.split(":") : [];
  if (tail !== undefined) {
    const suffix = tail ? tail.split(":") : [];
    groups.push(...Array(8 - groups.length - suffix.length).fill("0"), ...suffix);
  }
  return groups.slice(0, 4).join(":") + "::/64";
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
      Object.keys(body).some(field => !COMMENT_FIELDS.has(field)) ||
      (body.submissionId !== undefined &&
        (typeof body.submissionId !== "string" || !SUBMISSION_ID.test(body.submissionId)))) {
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

  const ip = trustedIp(request);
  if (!ip) return errorEnvelope("turnstile_failed", CHECK_FAILED, 403);

  try {
    const visitorHash = await hmacHex(env.SESSION_SIGNING_KEY, "reviewer-comments:" + visitorAddress(ip));
    const store = env.EDITOR.getByName("global-v1");
    const attempt = await store.reserveReviewerCommentAttempt(visitorHash, {
      windowMs: ceiling(env.REVIEWER_COMMENTS_ATTEMPT_WINDOW_SECONDS, 120, 3600) * 1000,
      perVisitor: ceiling(env.REVIEWER_COMMENTS_ATTEMPTS_PER_VISITOR, 40),
      perSite: ceiling(env.REVIEWER_COMMENTS_ATTEMPTS_PER_SITE, 600),
    });
    if (!attempt.ok) return errorEnvelope("attempt_limited", ATTEMPT_LIMIT, 429);

    const verified = await siteverify(env.TURNSTILE_SECRET, body.token, ip);
    if (!verified.success || verified.action !== "reviewer_comment" ||
        verified.hostname !== new URL(origin).hostname) {
      return errorEnvelope("turnstile_failed", CHECK_FAILED, 403);
    }

    const result = await store.recordReviewerComment({
      step: body.step, text: body.text, name: body.name?.trim() || null,
      test: body.text.startsWith("[test]"), visitorHash,
      submissionId: body.submissionId?.toLowerCase() || null,
    }, {
      perVisitor: ceiling(env.REVIEWER_COMMENTS_PER_VISITOR_DAY, 60),
      perSite: ceiling(env.REVIEWER_COMMENTS_PER_SITE_DAY, 300),
    });
    if (result.conflict) return errorEnvelope("validation_error", "Invalid comment request.", 400);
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

export function reviewerCommentCursor(params) {
  for (const direction of ["newer", "older"]) {
    const cursor = params.get(direction);
    if (!/^\d+\.\d+$/.test(cursor || "")) continue;
    const [createdAt, id] = cursor.split(".").map(Number);
    if (Number.isSafeInteger(createdAt) && Number.isSafeInteger(id)) return { direction, createdAt, id };
  }
  return null;
}

export function renderReviewerComments({ comments, hasNewer, hasOlder }) {
  const entries = comments.map(({ step, text, name, created_at, test }) => {
    const date = new Date(created_at);
    return '<li class="card"><p>' + escapeHtml(step) + ' · ' +
      '<span>' + escapeHtml(name || "No name") + '</span> · ' +
      '<time datetime="' + escapeHtml(date.toISOString()) + '">' +
      escapeHtml(readableTime.format(date)) + '</time>' +
      (test ? ' · <strong>Test</strong>' : '') +
      '</p><p class="reviewer-comment">' + escapeHtml(text) + '</p></li>';
  }).join("");
  const link = (row, direction, label) =>
    '<a href="/edit/reviewer-comments?' + direction + '=' + row.created_at + '.' + row.id + '">' + label + '</a>';
  const navigation = hasNewer || hasOlder
    ? '<nav class="comment-pages">' + (hasNewer ? link(comments[0], "newer", "Newer") : "") +
      (hasOlder ? link(comments.at(-1), "older", "Older") : "") + '</nav>'
    : '';
  const html = '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<title>Reviewer comments</title><link rel="icon" href="data:,">' +
    '<link rel="stylesheet" href="/edit/site-assets/fonts.css">' +
    '<link rel="stylesheet" href="/edit/site-assets/theme.css">' +
    '<style>main{max-width:48rem;margin:auto;padding:var(--sp-6)}' +
    'ol{list-style:none;padding:0}.card{margin-block:var(--sp-3);overflow-wrap:anywhere}' +
    '.reviewer-comment{white-space:pre-wrap}' +
    '.comment-pages{display:flex;gap:var(--sp-3);padding:var(--sp-3);background:var(--ink,#1d1a16)}' +
    '.comment-pages a{display:inline-flex;align-items:center;justify-content:center;min-height:44px;' +
    'min-width:44px;padding-inline:var(--sp-3);color:var(--ink-invert,#f4efe4)}' +
    '.comment-pages a:focus-visible{outline:2px solid var(--ink-invert,#f4efe4);outline-offset:2px}' +
    '</style></head><body><main>' +
    '<p><a href="/edit/">Back to the editor</a></p><h1>Reviewer comments</h1>' +
    '<p>Comments are kept for one year.</p>' +
    (entries ? '<ol>' + entries + '</ol>' : '<p>No comments yet.</p>') +
    navigation + '</main><script src="/edit/assets/reviewer-comments.js" defer></script></body></html>';
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } });
}
