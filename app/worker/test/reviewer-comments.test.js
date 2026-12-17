import { test } from "node:test";
import assert from "node:assert/strict";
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
const BODY = { step: "oral-exercise", text: "Could a judge score this on a phone?", token: "fixture-pass" };

async function fixture(t, overrides = {}) {
  const store = await durableObject(EditorStore);
  t.after(store.close);
  const verifications = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, "https://challenges.cloudflare.com/turnstile/v0/siteverify");
    const fields = new URLSearchParams(options.body);
    verifications.push(fields.get("response"));
    return Response.json({ success: fields.get("response") === BODY.token });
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
  const post = (fields = {}, { origin = ORIGIN, ip = IP } = {}) => worker.fetch(new Request(WORKER + INTAKE, {
    method: "POST",
    headers: {
      ...(origin ? { Origin: origin } : {}),
      "Content-Type": "application/json",
      "CF-Connecting-IP": ip,
    },
    body: JSON.stringify({ ...BODY, ...fields }),
  }), env);
  const get = (path, headers) => worker.fetch(new Request(WORKER + path, { headers }), env);
  const preflight = (origin) => worker.fetch(new Request(WORKER + INTAKE, {
    method: "OPTIONS",
    headers: { Origin: origin, "Access-Control-Request-Method": "POST" },
  }), env);
  const readAsEditor = () => get(READING, { Authorization: "Bearer " + EDIT_TOKEN });
  const query = (sql) => store.sql.exec(sql).toArray();
  return { post, get, preflight, readAsEditor, query, verifications, store };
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
  assert.deepEqual(f.verifications, [BODY.token]);
  const reading = await f.readAsEditor();
  assert.equal(reading.status, 200);
  assert.equal(reading.headers.get("Cache-Control"), "private, no-store");
  const html = await reading.text();
  for (const text of [BODY.step, BODY.text, "Reviewer"]) assert(html.includes(text), text);
  assert.match(html, /<time datetime="\d{4}-\d{2}-\d{2}T[^"]+">[^<]+ UTC<\/time>/);
  assert.equal(f.query("SELECT COUNT(*) AS count FROM suggestions")[0].count, 0);
  const [row] = f.query("SELECT * FROM reviewer_comments");
  assert.deepEqual({ ...row, id: null, created_at: null }, {
    id: null, step: BODY.step, text: BODY.text, name: "Reviewer", created_at: null, test: 0,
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
  assert.deepEqual(f.verifications, [BODY.token]);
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
