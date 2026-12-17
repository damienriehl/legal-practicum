import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { worker, EditorStore, durableObject } from "./coverage-runtime-helper.mjs";
import { mintSession } from "../src/session.js";

const ORIGIN = "https://legalpracticum.org";
const DEV = "https://sonsteng-dev.damienriehl.com";
const WORKER = "https://worker.example.test";
const INTAKE = "/v1/reviewer-comments";
const READING = "/edit/reviewer-comments";
const SIGNING = "comments-fixture-signing";
const EDIT_TOKEN = "comments-fixture-edit-token";
const IP = "192.0.2.12";
const BODY = { step: "oral-exercise", text: "Could a judge score this on a phone?" };

async function fixture(t, overrides = {}) {
  const store = await durableObject(EditorStore);
  t.after(store.close);
  const verifications = [];
  const verifiedIps = [];
  const claims = new Map();
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, "https://challenges.cloudflare.com/turnstile/v0/siteverify");
    const fields = new URLSearchParams(options.body);
    const token = fields.get("response");
    verifications.push(token);
    verifiedIps.push(fields.get("remoteip"));
    const claim = claims.get(token);
    claims.delete(token);
    return Response.json(claim || { success: false });
  });
  const env = {
    ALLOWED_ORIGINS: [ORIGIN, DEV].join(","),
    SESSION_SIGNING_KEY: SIGNING,
    EDIT_TOKEN_SCOPES: JSON.stringify({ john: { edit: 1 } }),
    EDIT_TOKEN_JOHN: EDIT_TOKEN,
    TURNSTILE_SECRET: "comments-fixture-verifier",
    TURNSTILE_ENABLED: "false",
    EDITOR: { getByName(name) { assert.equal(name, "global-v1"); return store.object; } },
    ...overrides,
  };
  const issueToken = (origin = ORIGIN, overrides = {}) => {
    const token = randomUUID();
    claims.set(token, { success: true, action: "reviewer_comment", hostname: new URL(origin).hostname, ...overrides });
    return token;
  };
  const request = (body, { origin = ORIGIN, ip = IP, forwarded } = {}) => worker.fetch(new Request(WORKER + INTAKE, {
    method: "POST",
    headers: {
      ...(origin ? { Origin: origin } : {}),
      "Content-Type": "application/json",
      ...(ip ? { "CF-Connecting-IP": ip } : {}),
      ...(forwarded ? { "X-Forwarded-For": forwarded } : {}),
    },
    body,
    ...(body instanceof ReadableStream ? { duplex: "half" } : {}),
  }), env);
  const post = (fields = {}, options = {}) => request(JSON.stringify({
    ...BODY, token: issueToken(options.origin || ORIGIN), ...fields,
  }), options);
  const get = (path, headers) => worker.fetch(new Request(WORKER + path, { headers }), env);
  const preflight = (origin) => worker.fetch(new Request(WORKER + INTAKE, {
    method: "OPTIONS",
    headers: { Origin: origin, "Access-Control-Request-Method": "POST" },
  }), env);
  const readAsEditor = (path = READING) => get(path, { Authorization: "Bearer " + EDIT_TOKEN });
  const query = (sql) => store.sql.exec(sql).toArray();
  return { post, request, issueToken, get, preflight, readAsEditor, query, verifications, verifiedIps, store };
}

async function error(response, status, code, message) {
  assert.equal(response.status, status);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), ORIGIN);
  const envelope = (await response.json()).error;
  assert.equal(envelope.code, code);
  assert.equal(envelope.message, message);
}

test("a named Faculty comment reaches the editing page without changing page text", async (t) => {
  const f = await fixture(t);
  const response = await f.post({ name: "Reviewer" });
  assert.equal(response.status, 201);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), ORIGIN);
  assert.deepEqual(await response.json(), { ok: true });
  assert.equal(f.verifications.length, 1);
  const reading = await f.readAsEditor();
  assert.equal(reading.status, 200);
  assert.equal(reading.headers.get("Cache-Control"), "private, no-store");
  const html = await reading.text();
  for (const text of [BODY.step, BODY.text, "Reviewer"]) assert(html.includes(text), text);
  assert.match(html, /<time datetime="\d{4}-\d{2}-\d{2}T[^"]+">[^<]+ UTC<\/time>/);
  assert.equal(f.query("SELECT COUNT(*) AS count FROM suggestions")[0].count, 0);
  const [row] = f.query("SELECT * FROM reviewer_comments");
  assert.deepEqual({ ...row, id: null, created_at: null }, {
    id: null, step: BODY.step, text: BODY.text, name: "Reviewer", created_at: null, test: 0, submission_id: null,
  });
  assert(!JSON.stringify(f.query("SELECT * FROM reviewer_comment_visitors")).includes(IP));
});

test("a 1,001-character comment is refused before siteverify", async (t) => {
  const f = await fixture(t);
  await error(await f.post({ text: "x".repeat(1001) }), 413, "comment_too_long", "Use 1,000 characters or fewer.");
  assert.deepEqual(f.verifications, []);
  assert.deepEqual(f.query("SELECT * FROM reviewer_comments"), []);
});

test("blank text and a name over 80 characters are refused by the Worker", async (t) => {
  const f = await fixture(t);
  await error(await f.post({ text: " \n " }), 400, "validation_error", "Enter a comment.");
  await error(await f.post({ name: "x".repeat(81) }), 413, "name_too_long", "Use 80 characters or fewer for your name.");
  assert.deepEqual(f.verifications, []);
});

test("missing and failed bot tokens are refused even when session verification is disabled", async (t) => {
  const f = await fixture(t);
  for (const token of [undefined, "fixture-fail"]) {
    await error(await f.post({ token }), 403, "turnstile_failed", "The human check failed. Try again.");
  }
  assert.deepEqual(f.verifications, ["fixture-fail"]);
  assert.deepEqual(f.query("SELECT * FROM reviewer_comments"), []);
});

test("only allowlisted origins can post or preflight", async (t) => {
  const f = await fixture(t);
  for (const origin of ["https://outside.example.test", null]) {
    const response = await f.post({}, { origin });
    assert.equal(response.status, 403);
    assert.equal(response.headers.get("Access-Control-Allow-Origin"), null);
    assert.equal((await response.json()).error.code, "origin_forbidden");
  }
  const outside = await f.preflight("https://outside.example.test");
  assert.equal(outside.status, 403);
  assert.equal(outside.headers.get("Access-Control-Allow-Origin"), null);
  for (const origin of [ORIGIN, DEV]) {
    const response = await f.preflight(origin);
    assert.equal(response.status, 204);
    assert.equal(response.headers.get("Access-Control-Allow-Origin"), origin);
  }
  const dev = await f.post({}, { origin: DEV });
  assert.equal(dev.status, 201);
  assert.equal(dev.headers.get("Access-Control-Allow-Origin"), DEV);
  assert.equal(f.verifications.length, 1);
});

test("a visitor is refused after their daily ceiling and can send after midnight UTC", async (t) => {
  const f = await fixture(t, { REVIEWER_COMMENTS_PER_VISITOR_DAY: "2" });
  let now = Date.parse("2026-12-17T23:59:59Z");
  f.store.object.core.now = () => now;
  for (let i = 0; i < 2; i++) assert.equal((await f.post()).status, 201);
  await error(await f.post(), 429, "rate_limited", "The daily comment limit has been reached.");
  assert.equal((await f.post({}, { ip: "192.0.2.13" })).status, 201);
  now += 1000;
  assert.equal((await f.post()).status, 201);
  assert.equal(f.query("SELECT COUNT(*) AS count FROM reviewer_comment_visitors")[0].count, 1);
});

test("simultaneous posts across visitors and public origins share the daily site ceiling", async (t) => {
  const f = await fixture(t, { REVIEWER_COMMENTS_PER_SITE_DAY: "1" });
  const responses = await Promise.all([f.post(), f.post({}, { ip: "192.0.2.13", origin: DEV })]);
  assert.deepEqual(responses.map(r => r.status).sort(), [201, 429]);
  assert.equal((await responses.find(r => r.status === 429).json()).error.code, "rate_limited");
  assert.equal(f.query("SELECT COUNT(*) AS count FROM reviewer_comments")[0].count, 1);
});

test("an unknown step identifier is refused", async (t) => {
  const f = await fixture(t);
  await error(await f.post({ step: "missing-step" }), 400, "validation_error", "Choose a tour step.");
  assert.deepEqual(f.verifications, []);
});

test("markup renders as escaped text with newest first, a Test label, and an optional name", async (t) => {
  const f = await fixture(t);
  assert.equal((await f.post({ text: "Older comment", name: " " })).status, 201);
  assert.equal((await f.post({ text: "[test] <img src=x> & review", name: "<b>Reviewer</b>" })).status, 201);
  const html = await (await f.readAsEditor()).text();
  assert(!html.includes("<img src=x>"));
  assert(!html.includes("<b>Reviewer</b>"));
  assert.match(html, /&lt;b&gt;Reviewer&lt;\/b&gt;/);
  assert.match(html, />Test</);
  assert.match(html, />No name</);
  const latest = html.indexOf("[test] &lt;img src=x&gt; &amp; review");
  assert(latest >= 0 && latest < html.indexOf("Older comment"));
  assert.deepEqual(f.query("SELECT test, name FROM reviewer_comments ORDER BY id").map(row => ({ ...row })), [
    { test: 0, name: null }, { test: 1, name: "<b>Reviewer</b>" },
  ]);
});

test("a public session sees the same response as a missing editing page", async (t) => {
  const f = await fixture(t);
  const { token } = await mintSession(SIGNING, { sid: "comments-public" });
  const headers = { "X-Session-Token": token, Authorization: "Bearer " + token };
  const reading = await f.get(READING, headers);
  const missing = await f.get("/edit/missing-comments-page", headers);
  assert.equal(reading.status, 404);
  assert.equal(reading.status, missing.status);
  assert.deepEqual([...reading.headers], [...missing.headers]);
  assert.equal(await reading.text(), await missing.text());
});

test("the edit-scope sign-in opens the page even with no comments", async (t) => {
  const f = await fixture(t);
  const signIn = await f.get(READING + "?t=" + EDIT_TOKEN);
  assert.equal(signIn.status, 302);
  const cookie = signIn.headers.get("Set-Cookie").split(";")[0];
  const reading = await f.get(READING, { Cookie: cookie });
  assert.equal(reading.status, 200);
  assert.match(await reading.text(), /No comments yet\./);
});

test("the editing page can display the timestamp in the reader's browser timezone", async (t) => {
  const f = await fixture(t);
  f.store.object.core.now = () => Date.parse("2026-12-17T01:30:00Z");
  assert.equal((await f.post()).status, 201);
  const html = await (await f.readAsEditor()).text();
  const [, scriptPath] = html.match(/<script src="([^"]+)" defer><\/script>/) || [];
  assert.equal(scriptPath, "/edit/assets/reviewer-comments.js");
  const script = await f.get(scriptPath);
  assert.equal(script.status, 200);
  const time = { dateTime: "2026-12-17T01:30:00.000Z", textContent: "UTC fallback" };
  runInNewContext(await script.text(), {
    document: { querySelectorAll: () => [time] },
    Intl: {
      DateTimeFormat: function (locale, options) {
        assert.equal(options.timeZone, undefined);
        return new Intl.DateTimeFormat("en-US", { ...options, timeZone: "America/Chicago" });
      },
    },
  });
  assert.match(time.textContent, /Dec 16, 2026.*7:30 PM/);
});

test("per-visitor and shared attempt ceilings bound verification even for failed tokens", async (t) => {
  const f = await fixture(t, {
    REVIEWER_COMMENTS_ATTEMPT_WINDOW_SECONDS: "60",
    REVIEWER_COMMENTS_ATTEMPTS_PER_VISITOR: "1",
    REVIEWER_COMMENTS_ATTEMPTS_PER_SITE: "2",
  });
  let now = Date.parse("2026-12-17T12:00:00Z");
  f.store.object.core.now = () => now;
  const rejected = "Too many attempts. Try again in a few minutes.";
  assert.equal((await f.post({ token: "invalid" })).status, 403);
  await error(await f.post(), 429, "attempt_limited", rejected);
  assert.equal((await f.post({ token: "invalid" }, { ip: "192.0.2.13", origin: DEV })).status, 403);
  await error(await f.post({}, { ip: "192.0.2.14" }), 429, "attempt_limited", rejected);
  assert.deepEqual(f.verifications, ["invalid", "invalid"]);
  assert.equal(f.store.alarms.at(-1), now + 60000);
  now += 60000;
  await f.store.object.alarm();
  assert.deepEqual(f.query("SELECT * FROM reviewer_comment_attempts"), []);
  assert.equal((await f.post()).status, 201);
});

test("addresses in one IPv6 /64 share an attempt ceiling before the site ceiling", async (t) => {
  const f = await fixture(t, {
    REVIEWER_COMMENTS_ATTEMPTS_PER_VISITOR: "1",
    REVIEWER_COMMENTS_ATTEMPTS_PER_SITE: "2",
  });
  f.store.object.core.now = () => Date.parse("2026-12-17T12:00:00Z");
  const invalid = { token: "invalid" };
  assert.equal((await f.post(invalid, { ip: "2001:db8:0:1::1" })).status, 403);
  await error(await f.post(invalid, { ip: "2001:db8:0:1:1::2" }), 429,
    "attempt_limited", "Too many attempts. Try again in a few minutes.");
  assert.equal((await f.post({}, { ip: "2001:db8:0:2::1" })).status, 201);
  assert.deepEqual(f.verifiedIps, ["2001:db8:0:1::1", "2001:db8:0:2::1"]);
});

test("comments require a valid edge IP and share the daily ceiling within an IPv6 /64", async (t) => {
  const f = await fixture(t, { REVIEWER_COMMENTS_PER_VISITOR_DAY: "1" });
  for (const ip of [null, "invalid", "192.0.2.12, 192.0.2.13", "[2001:db8::1]", "fe80::1%eth0"]) {
    await error(await f.post({}, { ip, forwarded: IP }), 403, "turnstile_failed", "The human check failed. Try again.");
  }
  assert.deepEqual(f.verifications, []);
  assert.equal((await f.post({}, { ip: "2001:DB8::2:0:0:0:1" })).status, 201);
  await error(await f.post({}, { ip: "2001:0db8:0:2:0:0:0:1" }), 429, "rate_limited", "The daily comment limit has been reached.");
  await error(await f.post({}, { ip: "2001:db8::2:3:4:5:6" }), 429, "rate_limited", "The daily comment limit has been reached.");
  assert.equal((await f.post({}, { ip: "2001:db8::3:0:0:0:1" })).status, 201);
});

test("default visitor limits allow 40 attempts per two minutes and 60 comments per UTC day", async (t) => {
  const f = await fixture(t);
  let now = Date.parse("2026-12-17T12:00:00Z");
  f.store.object.core.now = () => now;
  for (let i = 0; i < 40; i++) assert.equal((await f.post()).status, 201, "Comment " + (i + 1));
  now += 119999;
  await error(await f.post(), 429, "attempt_limited", "Too many attempts. Try again in a few minutes.");
  now += 1;
  for (let i = 40; i < 60; i++) assert.equal((await f.post()).status, 201, "Comment " + (i + 1));
  await error(await f.post(), 429, "rate_limited", "The daily comment limit has been reached.");
});

test("all Worker environments set the review class limits", () => {
  const config = JSON.parse(readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8")
    .replace(/^\s*\/\/.*$/gm, ""));
  const limits = {
    REVIEWER_COMMENTS_PER_VISITOR_DAY: "60",
    REVIEWER_COMMENTS_PER_SITE_DAY: "300",
    REVIEWER_COMMENTS_ATTEMPT_WINDOW_SECONDS: "120",
    REVIEWER_COMMENTS_ATTEMPTS_PER_VISITOR: "40",
    REVIEWER_COMMENTS_ATTEMPTS_PER_SITE: "600",
  };
  for (const [environment, { vars }] of Object.entries({ default: config, ...config.env })) {
    for (const [name, value] of Object.entries(limits)) {
      assert.equal(vars[name], value, environment + " " + name);
    }
  }
});

test("only a verified comment action for the requesting hostname can post", async (t) => {
  const f = await fixture(t);
  for (const claim of [
    { action: "session_mint" },
    { action: undefined },
    { hostname: new URL(DEV).hostname },
    { hostname: undefined },
  ]) {
    const token = f.issueToken(ORIGIN, claim);
    await error(await f.post({ token }), 403, "turnstile_failed", "The human check failed. Try again.");
  }
  assert.equal(f.verifications.length, 4);
  assert.deepEqual(f.query("SELECT * FROM reviewer_comments"), []);
  assert.equal((await f.post()).status, 201);
});

test("inbox pages sort by timestamp and ID in both directions", async (t) => {
  const f = await fixture(t);
  const now = Date.parse("2026-12-17T12:00:00Z");
  f.store.object.core.now = () => now;
  for (let i = 1; i <= 116; i++) {
    f.store.sql.exec("INSERT INTO reviewer_comments (step,text,created_at,test) VALUES (?,?,?,0)",
      BODY.step, "Page comment " + i, now + Number(i === 1));
  }
  const read = async (path) => (await f.readAsEditor(path)).text();
  const ids = (html) => [...html.matchAll(/Page comment (\d+)/g)].map(match => Number(match[1]));
  const link = (html, label) => html.match(new RegExp('href="([^"]+)">' + label + '</a>'))?.[1];
  const first = await read();
  const second = await read(link(first, "Older"));
  const last = await read(link(second, "Older"));
  const expected = [1, ...Array.from({ length: 115 }, (_, i) => 116 - i)];
  assert.deepEqual(ids(first), expected.slice(0, 50));
  assert.deepEqual(ids(second), expected.slice(50, 100));
  assert.deepEqual(ids(last), expected.slice(100));
  assert.deepEqual(ids(await read(link(last, "Newer"))), ids(second));
  assert.deepEqual(ids(await read(link(second, "Newer"))), ids(first));
  assert.equal(link(first, "Newer"), undefined);
  assert.equal(link(last, "Older"), undefined);
  assert.deepEqual(ids(await read(READING + "?older=invalid")), ids(first));
  assert.match(first, /Comments are kept for one year\./);
  assert.match(first, /min-height:44px/);
});

test("the shared alarm removes year-old comments while preserving today's quota", async (t) => {
  const f = await fixture(t, { REVIEWER_COMMENTS_PER_SITE_DAY: "1" });
  const day = 86400000;
  let now = Date.parse("2026-12-17T12:00:00Z");
  f.store.object.core.now = () => now;
  f.store.sql.exec("INSERT INTO reviewer_comments (step,text,created_at,test) VALUES (?,?,?,0)",
    BODY.step, "Expiring comment", now - 365 * day + 1);
  assert.equal((await f.post()).status, 201);
  assert.equal(f.store.alarms.at(-1), now + 1);
  now += 1;
  await f.store.object.alarm();
  assert.deepEqual(f.query("SELECT text FROM reviewer_comments").map(row => row.text), [BODY.text]);
  await error(await f.post(), 429, "rate_limited", "The daily comment limit has been reached.");
});

test("visitor rows expire at UTC rollover without another comment and preserve the assessment alarm", async (t) => {
  const f = await fixture(t);
  let now = Date.parse("2026-12-17T23:56:59Z");
  f.store.object.core.now = () => now;
  f.store.object.core.nextAssessmentAuditExpiry = () => Date.parse("2026-12-18T00:05:00Z");
  assert.equal((await f.post()).status, 201);
  assert.equal(f.store.alarms.at(-1), Date.parse("2026-12-17T23:58:00Z"));
  now = f.store.alarms.at(-1);
  await f.store.object.alarm();
  assert.deepEqual(f.query("SELECT * FROM reviewer_comment_attempts"), []);
  assert.equal(f.query("SELECT count FROM reviewer_comment_visitors")[0].count, 1);
  assert.equal(f.store.alarms.at(-1), Date.parse("2026-12-18T00:00:00Z"));
  now = f.store.alarms.at(-1);
  await f.store.object.alarm();
  assert.deepEqual(f.query("SELECT * FROM reviewer_comment_visitors"), []);
  assert.equal(f.query("SELECT COUNT(*) AS count FROM reviewer_comments")[0].count, 1);
  assert.equal(f.store.alarms.at(-1), Date.parse("2026-12-18T00:05:00Z"));
});

test("simultaneous retries with one submission ID consume one comment and one quota slot", async (t) => {
  const f = await fixture(t, { REVIEWER_COMMENTS_PER_VISITOR_DAY: "1", REVIEWER_COMMENTS_PER_SITE_DAY: "1" });
  const submissionId = randomUUID();
  const responses = await Promise.all([f.post({ submissionId }), f.post({ submissionId })]);
  assert.deepEqual(responses.map(response => response.status).sort(), [201, 201]);
  assert.equal((await f.post({ submissionId })).status, 201);
  await error(await f.post({ submissionId, text: "Different comment" }), 400, "validation_error", "Invalid comment request.");
  await error(await f.post({ submissionId: "invalid" }), 400, "validation_error", "Invalid comment request.");
  assert.equal(f.query("SELECT COUNT(*) AS count FROM reviewer_comments")[0].count, 1);
  assert.equal(f.query("SELECT count FROM reviewer_comment_visitors")[0].count, 1);
});

test("a consumed verification token cannot grow the inbox or daily quota", async (t) => {
  const f = await fixture(t);
  const token = f.issueToken();
  assert.equal((await f.post({ token })).status, 201);
  await error(await f.post({ token }), 403, "turnstile_failed", "The human check failed. Try again.");
  assert.equal(f.query("SELECT COUNT(*) AS count FROM reviewer_comments")[0].count, 1);
  assert.equal(f.query("SELECT count FROM reviewer_comment_visitors")[0].count, 1);
});

test("a streamed body over the byte limit is canceled before verification", async (t) => {
  const f = await fixture(t);
  let canceled = false;
  const encoder = new TextEncoder();
  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(encoder.encode('{"text":"'));
      for (let i = 0; i < 3; i++) controller.enqueue(encoder.encode("x".repeat(8192)));
    },
    cancel() { canceled = true; },
  });
  await error(await f.request(body), 413, "request_too_large", "The comment request is too large.");
  assert.equal(canceled, true);
  assert.deepEqual(f.verifications, []);
  assert.deepEqual(f.query("SELECT * FROM reviewer_comments"), []);
});
