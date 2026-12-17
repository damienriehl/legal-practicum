import { test } from "node:test";
import assert from "node:assert/strict";
import { worker, BudgetCounter, durableObject } from "./coverage-runtime-helper.mjs";

const origin = "https://tour.example.test";
const env = {
  ALLOWED_ORIGINS: origin,
  ANTHROPIC_API_KEY: "hosted-fixture",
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

async function status(settings, expected) {
  const response = await worker.fetch(request(), settings);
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

test("status uses the combined cap and refreshes after UTC rollover", async t => {
  const settings = await budgetEnv(t);
  const counter = settings.fixture.object;
  let now = new Date("2026-12-16T23:59:00Z");
  counter.core.now = () => now;
  const reserve = (id, pool, cents) => counter.reserveOneShot(id, {
    pool, capPublicCents: 500, capDemoCents: 300, reserveCents: cents,
  });
  assert.equal((await reserve("fixture-a", "demo", 120)).ok, true);
  assert.equal((await reserve("fixture-b", "public", 380)).ok, true);
  await counter.settleOneShot("fixture-a", null, true);
  await counter.settleOneShot("fixture-b", null, true);
  await status(settings, { hosted: true, limit_reached: true });
  now = new Date("2026-12-17T00:00:00Z");
  await status(settings, { hosted: true, limit_reached: false });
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
  t.mock.method(globalThis, "fetch", async () => Response.json({ success: true }));
  const response = await worker.fetch(request(origin, "/v1/session?tour=1&cf_ts=fixture-pass"), settings);
  assert.equal(response.status, 429);
  const { error } = await response.json();
  assert.equal(error.code, "cap_exceeded");
  assert.match(error.reset_at, /T00:00:00\.000Z$/);
  assert.equal(settings.fixture.sql.exec("SELECT * FROM mints").toArray().length, 0);
});
