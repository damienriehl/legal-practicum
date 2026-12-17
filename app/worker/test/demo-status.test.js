import { test } from "node:test";
import assert from "node:assert/strict";
import { mintSession } from "../src/session.js";
import { worker, BudgetCounter, durableObject } from "./coverage-runtime-helper.mjs";

const origin = "https://tour.example.test";
const env = {
  ALLOWED_ORIGINS: origin,
  ANTHROPIC_API_KEY: "hosted-fixture",
  HOSTED_INTERVIEW_MODEL: "claude-haiku-5-5",
  HOSTED_FEEDBACK_MODEL: "claude-sonnet-5-5",
  PUBLIC_BUDGET_CENTS: "500",
  DEMO_RESERVE_CENTS: "300",
  TURNSTILE_ENABLED: "true",
  TURNSTILE_SECRET: "verification-fixture",
  SESSION_SIGNING_KEY: "signing-fixture",
};

function request(from = origin, path = "/v1/demo-status", method = "GET") {
  const headers = from ? { Origin: from } : {};
  if (method === "OPTIONS") headers["Access-Control-Request-Method"] = "GET";
  return new Request("https://worker.example.test" + path, { method, headers });
}

async function status(settings, expected, step) {
  const path = step ? '/v1/demo-status?step=' + step : '/v1/demo-status';
  const response = await worker.fetch(request(origin, path), settings);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), origin);
  assert.match(response.headers.get("Vary"), /\bOrigin\b/i);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.deepEqual(await response.json(), expected);
}

async function budgetEnv(t) {
  const fixture = await durableObject(BudgetCounter);
  t.after(() => fixture.close());
  return { ...env, BUDGET: { getByName: () => fixture.object }, fixture };
}

for (const [field, value] of [
  ["ANTHROPIC_API_KEY", undefined],
  ["PUBLIC_BUDGET_CENTS", "500junk"],
  ["DEMO_RESERVE_CENTS", undefined],
  ["TURNSTILE_ENABLED", "false"],
  ["TURNSTILE_SECRET", undefined],
]) {
  test(`status reports unavailable with unusable ${field}`, async () => {
    await status({ ...env, [field]: value }, { hosted: false, limit_reached: false });
  });
}

test("status is open, then limited by held spend, then open after release", async t => {
  const settings = await budgetEnv(t);
  const counter = settings.fixture.object;
  await status(settings, { hosted: true, limit_reached: false });
  assert.equal((await counter.reserveOneShot("fixture-hold", {
    pool: "public", capPublicCents: 500, capDemoCents: 300, reserveCents: 500,
  })).ok, true);
  await status(settings, { hosted: true, limit_reached: true });
  await counter.settleOneShot("fixture-hold", null, false);
  await status(settings, { hosted: true, limit_reached: false });
});

test("status projects expiry and UTC rollover without changing any ledger bytes", async t => {
  const settings = await budgetEnv(t);
  const counter = settings.fixture.object;
  const { sql, alarms } = settings.fixture;
  const changes = sql.db.createSession();
  let now = new Date("2026-12-16T23:48:00Z");
  counter.core.now = () => now;
  const reserve = (id, pool, cents) => counter.reserveOneShot(id, {
    pool, capPublicCents: 500, capDemoCents: 300, reserveCents: cents,
  });
  assert.equal((await reserve("old-hold", "demo", 90)).ok, true);
  await counter.settleOneShot("old-hold", null, true);
  assert.equal((await counter.preflight("same-day-interview", {
    personaId: "fixture-persona", pool: "public", turnId: "pending-question", maxTurns: 10,
    capPublicCents: 500, capDemoCents: 300, reserveCents: 10,
  })).ok, true);
  now = new Date("2026-12-16T23:50:00Z");
  assert.equal((await reserve("crossing-hold", "public", 400)).ok, true);
  const before = changes.changeset();
  const totalChanges = () => sql.exec("SELECT total_changes() AS writes").toArray()[0].writes;
  const writes = totalChanges();
  const scheduled = [...alarms];
  const unchanged = () => {
    assert.deepEqual(changes.changeset(), before);
    assert.equal(totalChanges(), writes);
    assert.deepEqual(alarms, scheduled);
  };
  await status(settings, { hosted: true, limit_reached: true });
  unchanged();
  now = new Date("2026-12-17T00:00:00Z");
  await status(settings, { hosted: true, limit_reached: false });
  unchanged();
  now = new Date("2026-12-17T00:04:00Z");
  await status({ ...settings, PUBLIC_BUDGET_CENTS: "444" }, { hosted: true, limit_reached: true });
  unchanged();
  now = new Date("2026-12-17T00:06:00Z");
  await status({ ...settings, PUBLIC_BUDGET_CENTS: "400" }, { hosted: true, limit_reached: true });
  unchanged();
  now = new Date("2026-12-18T00:00:00Z");
  await status(settings, { hosted: true, limit_reached: false });
  unchanged();

  const initialization = [];
  const coldCounter = new BudgetCounter({
    storage: { sql, transactionSync: sql.transactionSync.bind(sql), setAlarm(at) { alarms.push(at); } },
    blockConcurrencyWhile(run) { initialization.push(run()); },
  }, settings);
  await Promise.all(initialization);
  coldCounter.core.now = () => now;
  await status({ ...settings, BUDGET: { getByName: () => coldCounter } }, { hosted: true, limit_reached: false });
  unchanged();
});

test("status requires an explicit allowlisted Origin and supports preflight", async () => {
  for (const method of ["GET", "OPTIONS"]) {
    for (const from of ["https://other.example.test", "null", null]) {
      const response = await worker.fetch(request(from, "/v1/demo-status", method), env);
      assert.equal(response.status, 403);
      assert.equal(response.headers.get("Access-Control-Allow-Origin"), null);
    }
  }
  const preflight = await worker.fetch(request(origin, "/v1/demo-status", "OPTIONS"), env);
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("Access-Control-Allow-Origin"), origin);
});

test("a verified tour mint at the limit returns the next UTC reset", async t => {
  const settings = await budgetEnv(t);
  settings.PUBLIC_BUDGET_CENTS = "0";
  const available = new Set(["fixture-pass"]);
  const verify = t.mock.method(globalThis, "fetch", async (url, options) => {
    const form = new URLSearchParams(options.body);
    const valid = url === "https://challenges.cloudflare.com/turnstile/v0/siteverify" &&
      options.method === "POST" && form.get("secret") === env.TURNSTILE_SECRET &&
      available.delete(form.get("response"));
    return Response.json({ success: valid });
  });
  const path = "/v1/session?tour=1&cf_ts=fixture-pass";
  const response = await worker.fetch(request(origin, path), settings);
  assert.equal(verify.mock.callCount(), 1);
  assert.equal(response.status, 429);
  const { error } = await response.json();
  assert.equal(error.code, "cap_exceeded");
  assert.match(error.reset_at, /T00:00:00\.000Z$/);
  assert.equal(settings.fixture.sql.exec("SELECT * FROM mints").toArray().length, 0);
  const replay = await worker.fetch(request(origin, path), settings);
  assert.equal(replay.status, 403);
  assert.equal(verify.mock.callCount(), 2);
});

test("status is uncached for errors, origin rejection and preflight", async () => {
  const settings = { ...env, BUDGET: { getByName() { throw new Error("fixture"); } } };
  for (const [from, method, code] of [
    [origin, "GET", 500], [null, "GET", 403], [origin, "POST", 404],
    [null, "OPTIONS", 403], [origin, "OPTIONS", 204],
  ]) {
    const response = await worker.fetch(request(from, "/v1/demo-status", method), settings);
    assert.equal(response.status, code);
    assert.equal(response.headers.get("Cache-Control"), "no-store", method + " " + code);
  }
});

test("status and verified mint leave room for the biggest feedback reservation", async t => {
  const settings = await budgetEnv(t);
  const counter = settings.fixture.object;
  const reserve = (id, cents) => counter.reserveOneShot(id, {
    pool: "public", capPublicCents: 500, capDemoCents: 300, reserveCents: cents,
  });
  // The maximum JSON-escaped memo, rubric and output reserve total 35 cents.
  assert.equal((await reserve("spend-almost-all", 465)).ok, true);
  await status(settings, { hosted: true, limit_reached: false });
  assert.equal((await reserve("one-more-cent", 1)).ok, true);
  await status(settings, { hosted: true, limit_reached: true });
  t.mock.method(globalThis, "fetch", async () => Response.json({ success: true }));
  const mint = await worker.fetch(request(origin, "/v1/session?tour=1&cf_ts=another-fixture"), settings);
  assert.equal(mint.status, 429);
});

for (const tour of [true, false]) {
  test(`chat with a quoted question ${tour ? "stores only a completion receipt" : "replays the original reply"}`, async t => {
    const settings = {...await budgetEnv(t), MAX_TURNS: '1'};
    const { token, sid } = await mintSession(settings.SESSION_SIGNING_KEY, { tour });
    const question = "Was the door unlocked?";
    const quote = `You asked: "${question}"`;
    const provider = t.mock.method(globalThis, "fetch", async () => Response.json({
      content: [{ type: "text", text: quote }],
      stop_reason: "end_turn",
      usage: { input_tokens: 10, output_tokens: 12 },
    }));
    const run = () => worker.fetch(new Request("https://worker.example.test/v1/chat", {
      method: "POST", headers: { Origin: origin },
      body: JSON.stringify({
        session_token: token, turn_id: "quoted-question", persona_id: "m05.per.halvard", matter_id: "m05",
        messages: [{ role: "user", content: question }],
        ...(tour ? {} : { byok: { provider: "anthropic", api_key: "fixture-only" } }),
      }),
    }), settings);
    const first = await run();
    assert.equal(first.status, 200);
    const answer = await first.json();
    assert.equal(answer.reply, quote);
    const stored = settings.fixture.sql.exec("SELECT * FROM sessions WHERE sid=?", sid).toArray()[0];
    const duplicate = await run();
    if (tour) {
      assert.doesNotMatch(JSON.stringify(stored), /door unlocked/);
      assert.deepEqual(JSON.parse(stored.last_result), { completed: true, turn: 1, remaining: 0, state: 'ended', usage: answer.usage });
      assert.equal(duplicate.status, 409);
      const replay = await duplicate.json();
      assert.equal(replay.error.code, "tour_reply_unavailable");
      assert.deepEqual(replay.receipt, JSON.parse(stored.last_result));
      assert.doesNotMatch(JSON.stringify(replay), /door unlocked/);
    } else {
      assert.equal(duplicate.status, 200);
      assert.deepEqual(await duplicate.json(), answer);
    }
    assert.equal(provider.mock.callCount(), 1);
  });
}

test('the global mint ceiling limits both steps even with a full spending allowance', async t => {
  const settings = {...await budgetEnv(t), MAX_SESSIONS_PER_DAY: '1'};
  t.mock.method(globalThis, 'fetch', async () => Response.json({success: true}));
  const mint = step => worker.fetch(request(origin, '/v1/session?tour=1&cf_ts=fixture&step=' + step), settings);
  assert.equal((await mint('interview')).status, 200);
  for (const step of ['interview', 'feedback']) {
    await status(settings, {hosted: true, limit_reached: true}, step);
    const response = await mint(step);
    assert.equal(response.status, 429);
    assert.equal((await response.json()).error.code, 'cap_exceeded');
  }
});

for (const [field, available, unavailable] of [
  ['HOSTED_FEEDBACK_MODEL', 'interview', 'feedback'],
  ['HOSTED_INTERVIEW_MODEL', 'feedback', 'interview'],
]) {
  test(`status and mint isolate a broken ${unavailable} model`, async t => {
    const settings = {...await budgetEnv(t), [field]: 'unpriced-fixture'};
    t.mock.method(globalThis, 'fetch', async () => Response.json({success: true}));
    const mint = step => worker.fetch(request(origin, '/v1/session?tour=1&cf_ts=fixture&step=' + step), settings);
    await status(settings, {hosted: true, limit_reached: false}, available);
    await status(settings, {hosted: false, limit_reached: false}, unavailable);
    assert.equal((await mint(available)).status, 200);
    assert.equal((await mint(unavailable)).status, 503);
  });
}
