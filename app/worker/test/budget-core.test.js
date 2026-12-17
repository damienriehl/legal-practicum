import { completeBudgetedOneShot } from "../src/hosted-budget.js";
import { hostedInputTokenUpperBound } from "../src/cost.js";
// BudgetCore DO logic under real SQLite (node:sqlite): BYOK skips spend but NOT
// turn caps; hosted path reserves/settles; turn_id dedupe; mint throttling.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

import { BudgetCore } from "../src/budget-core.js";
import { centsForUsage, worstCaseReserveCents } from "../src/cost.js";
import {
  generateDebriefScorecard,
} from "../src/debrief.js";

// Adapter matching the DO's ctx.storage.sql surface for the queries BudgetCore
// issues: exec(query, ...binds) -> { toArray() }.
class NodeSql {
  constructor() {
    this.db = new DatabaseSync(":memory:");
  }
  exec(query, ...binds) {
    if (binds.length === 0 && query.includes(";")) {
      this.db.exec(query); // multi-statement schema
      return { toArray: () => [] };
    }
    const st = this.db.prepare(query);
    if (/^\s*select/i.test(query)) {
      return { toArray: () => st.all(...binds) };
    }
    st.run(...binds);
    return { toArray: () => [] };
  }
}

function makeCore(now) {
  const core = new BudgetCore(new NodeSql(), now);
  core.initSchema();
  return core;
}

function spent(core, pool = "public") {
  const col = pool === "demo" ? "demo_cents" : "public_cents";
  const row = core._one(`SELECT ${col} AS c FROM budget WHERE id=1`);
  return row ? row.c : 0;
}

const BASE = {
  personaId: "m00.per.tester",
  pool: "public",
  capPublicCents: 700,
  capDemoCents: 300,
  maxTurns: 3,
  reserveCents: 5,
};

test("hosted preflight reserves worst-case cents; settle replaces with actual", () => {
  const core = makeCore();
  const pre = core.preflight("sid-1", { ...BASE, turnId: "t1", skipBudget: false });
  assert.ok(pre.ok);
  assert.equal(pre.turn, 1);
  assert.equal(spent(core), 5); // reserve added
  core.settle("sid-1", { input_tokens: 20_000, output_tokens: 300 }, pre.admissionId, { reply: "hi" }, "claude-haiku-4-5");
  // actual = ceil((20000*100 + 300*500)/1e6) = ceil(2.15) = 3 cents
  assert.equal(spent(core), 3); // reserve 5 removed, actual 3 recorded
});

test("BYOK skipBudget: no spend gate, no reserve — but turn cap still bites", () => {
  const core = makeCore();
  // Exhaust the public pool completely.
  core.sql.exec("INSERT INTO budget VALUES (1,?,500,0)", core._today());
  assert.equal(spent(core), 500);

  // Hosted request is now blocked...
  const hosted = core.preflight("sid-h", { ...BASE, turnId: "h1", skipBudget: false });
  assert.equal(hosted.ok, false);
  assert.equal(hosted.reason, "cap_exceeded");

  // ...but BYOK sails through the money gate.
  for (let i = 1; i <= 3; i++) {
    const pre = core.preflight("sid-b", { ...BASE, turnId: "b" + i, skipBudget: true });
    assert.ok(pre.ok, "byok turn " + i);
    assert.equal(pre.turn, i);
    core.settle("sid-b", null, pre.admissionId, { reply: "r" + i }); // usage=null: bill nothing
  }
  // Pool unchanged by three BYOK turns.
  assert.equal(spent(core), 500);

  // Turn cap (maxTurns=3) still enforced for BYOK.
  const over = core.preflight("sid-b", { ...BASE, turnId: "b4", skipBudget: true });
  assert.equal(over.ok, false);
  assert.equal(over.reason, "turn_limit");
});

test("turn_id dedupe: settled turn replays without re-billing; in-flight duplicate rejected", () => {
  const core = makeCore();
  const pre = core.preflight("sid-d", { ...BASE, turnId: "dup", skipBudget: false });
  assert.ok(pre.ok);
  // Duplicate while in flight (not yet settled) -> rejected, turn NOT incremented.
  const inflight = core.preflight("sid-d", { ...BASE, turnId: "dup", skipBudget: false });
  assert.equal(inflight.ok, false);
  assert.equal(inflight.reason, "duplicate");

  core.settle("sid-d", { input_tokens: 100, output_tokens: 10 }, pre.admissionId, { reply: "cached" }, "claude-haiku-4-5");
  const before = spent(core);
  const replay = core.preflight("sid-d", { ...BASE, turnId: "dup", skipBudget: false });
  assert.ok(replay.ok);
  assert.equal(replay.replay, true);
  assert.deepEqual(replay.result, { reply: "cached" });
  assert.equal(spent(core), before); // no re-billing
  // And the turn counter did not advance on the replay.
  const next = core.preflight("sid-d", { ...BASE, turnId: "next", skipBudget: false });
  assert.equal(next.turn, 2);
});

test("rollback: upstream failure burns no turn and refunds the reserve", () => {
  const core = makeCore();
  const first = core.preflight("sid-r", { ...BASE, turnId: "r1", skipBudget: false });
  assert.equal(spent(core), 5);
  core.fail("sid-r", null, first.admissionId, BASE.personaId);
  assert.equal(spent(core), 0);
  assert.equal(core.committedTurnsForPersona("sid-r", BASE.personaId), 0);
  const pre = core.preflight("sid-r", { ...BASE, turnId: "r2", skipBudget: false });
  assert.equal(pre.turn, 1); // the failed turn was not burned
});

test("stream failure bills known usage but clears replay and permits same-turn retry", () => {
  const core = makeCore();
  const pre = core.preflight("sid-f", { ...BASE, turnId: "same", skipBudget: false });
  assert.equal(spent(core), 5);

  const failed = core.fail(
    "sid-f",
    { input_tokens: 20_000, output_tokens: 300 },
    pre.admissionId,
    BASE.personaId,
    "claude-haiku-4-5",
  );
  assert.deepEqual(failed, { ok: true, actualCents: 3 });
  assert.equal(spent(core), 3, "reserve is replaced with known provider usage");
  assert.equal(core.committedTurnsForPersona("sid-f", BASE.personaId), 0);
  assert.deepEqual(
    core.fail("sid-f", { input_tokens: 20_000, output_tokens: 300 }, pre.admissionId, BASE.personaId, "claude-haiku-4-5"),
    { ok: true },
    "repeated failure finalization is a no-op"
  );
  assert.equal(spent(core), 3);

  const retry = core.preflight("sid-f", { ...BASE, turnId: "same", skipBudget: false });
  assert.equal(retry.ok, true);
  assert.equal(retry.replay, undefined, "failed partial output was not stored for replay");
  assert.equal(retry.turn, 1, "the failed turn was returned before retry");
});

test("failure fallback leaves an already-settled turn intact", () => {
  const core = makeCore();
  const pre = core.preflight("sid-settled", { ...BASE, turnId: "settled", skipBudget: false });
  core.settle(
    "sid-settled",
    { input_tokens: 20_000, output_tokens: 300 },
    pre.admissionId,
    { reply: "durable" },
    "claude-haiku-4-5",
  );
  const settledSpend = spent(core);

  assert.deepEqual(
    core.fail(
      "sid-settled",
      { input_tokens: 40_000, output_tokens: 600 },
      pre.admissionId,
      BASE.personaId
    ),
    { ok: true }
  );
  assert.equal(spent(core), settledSpend, "settled usage is not charged again");
  assert.equal(core.committedTurnsForPersona("sid-settled", BASE.personaId), 1);
  const session = core._one("SELECT turns,last_result FROM sessions WHERE sid=?", "sid-settled");
  assert.equal(session.turns, 1);
  assert.deepEqual(JSON.parse(session.last_result), { reply: "durable" });

  const replay = core.preflight("sid-settled", {
    ...BASE,
    turnId: "settled",
    skipBudget: false,
  });
  assert.equal(replay.replay, true);
  assert.deepEqual(replay.result, { reply: "durable" });
});

test("debrief-oracle guard counts committed per-persona turns", () => {
  const core = makeCore();
  for (let i = 1; i <= 6; i++) {
    const pre = core.preflight("sid-g", { ...BASE, maxTurns: 20, turnId: "g" + i, skipBudget: true });
    core.settle("sid-g", null, pre.admissionId, { reply: "r" + i });
  }
  assert.equal(core.committedTurnsForPersona("sid-g", "m00.per.tester"), 6);
  assert.equal(core.committedTurnsForPersona("sid-g", "m00.per.other"), 0);
  assert.equal(core.committedTurnsForPersona("sid-unknown", "m00.per.tester"), 0);
});

test("mint throttling: per-IP ceiling and global cap; bypass skips the IP brake", () => {
  const core = makeCore();
  const opts = { maxSessionsPerDay: 100, perIpCeiling: 2, bypass: false };
  assert.ok(core.mint("ip-a", opts).ok);
  assert.ok(core.mint("ip-a", opts).ok);
  const third = core.mint("ip-a", opts);
  assert.equal(third.ok, false);
  assert.equal(third.reason, "rate_limited");
  // Bypass (demo) skips the per-IP ceiling.
  assert.ok(core.mint("ip-a", { ...opts, bypass: true }).ok);
  // Global cap.
  const tight = makeCore();
  assert.ok(tight.mint("ip-1", { maxSessionsPerDay: 1, perIpCeiling: 10, bypass: false }).ok);
  assert.equal(tight.mint("ip-2", { maxSessionsPerDay: 1, perIpCeiling: 10, bypass: false }).ok, false);
});

test("one-shot reservations atomically bound concurrent provider starts", () => {
  const core = makeCore();
  const opts = { pool: "public", capPublicCents: 5, capDemoCents: 5, reserveCents: 3 };
  assert.deepEqual(core.reserveOneShot("call-1", opts), { ok: true });
  assert.equal(spent(core), 3);
  assert.deepEqual(core.reserveOneShot("call-2", opts), {
    ok: false,
    reason: "cap_exceeded",
    resetAt: new Date(Date.parse(core._today()) + 86_400_000).toISOString(),
  });
  assert.deepEqual(core.reserveOneShot("call-1", opts), {
    ok: true,
    replay: true,
  });
  assert.deepEqual(
    core.settleOneShot("call-1", { input_tokens: 20_000, output_tokens: 300 }, false, "claude-haiku-4-5"),
    { ok: true, actualCents: 3 }
  );
  assert.equal(spent(core), 3);
  assert.deepEqual(core.reserveOneShot("call-2", { ...opts, reserveCents: 2 }), { ok: true });
});

test("failed one-shot calls release their full reserve", () => {
  const core = makeCore();
  const opts = { pool: "demo", capPublicCents: 5, capDemoCents: 5, reserveCents: 5 };
  assert.equal(core.reserveOneShot("failed-call", opts).ok, true);
  assert.equal(spent(core, "demo"), 5);
  assert.deepEqual(core.settleOneShot("failed-call", null), { ok: true, actualCents: 0 });
  assert.equal(spent(core, "demo"), 0);
  assert.deepEqual(core.settleOneShot("failed-call", null), {
    ok: true,
    replay: true,
    actualCents: 0,
  });
});

test("a lost reserve response reconciles the same reservation id without double-reserving", async () => {
  const core = makeCore();
  const opts = { pool: "public", capPublicCents: 5, capDemoCents: 5, reserveCents: 3 };
  let reserveCalls = 0;
  let providerCalls = 0;
  const budget = {
    async reserveOneShot(id, options) {
      reserveCalls += 1;
      const result = core.reserveOneShot(id, options);
      if (reserveCalls === 1) throw new Error("response lost after commit");
      return result;
    },
    async settleOneShot(...args) {
      return core.settleOneShot(...args);
    },
  };

  const result = await completeBudgetedOneShot({
    budget,
    reservationId: "lost-reserve-response",
    pool: "public",
    caps: { capPublicCents: 5, capDemoCents: 5 },
    model: "claude-haiku-4-5",
    inputTokens: 1000,
    maxTokens: 1200,
    complete: async () => {
      providerCalls += 1;
      return {
        ok: true,
        text: "paid completion",
        usage: { input_tokens: 1000, output_tokens: 100 },
      };
    },
  });

  assert.equal(result.ok, true);
  assert.equal(reserveCalls, 2);
  assert.equal(providerCalls, 1);
  assert.equal(spent(core), centsForUsage("claude-haiku-4-5", result.usage));
});

test("settling the same reservation id twice is idempotent", () => {
  const core = makeCore();
  const opts = { pool: "public", capPublicCents: 5, capDemoCents: 5, reserveCents: 3 };
  const usage = { input_tokens: 20_000, output_tokens: 300 };

  assert.deepEqual(core.reserveOneShot("settle-twice", opts), { ok: true });
  assert.deepEqual(core.settleOneShot("settle-twice", usage, false, "claude-haiku-4-5"), {
    ok: true,
    actualCents: 3,
  });
  assert.equal(spent(core), 3);
  assert.deepEqual(core.settleOneShot("settle-twice", usage, false, "claude-haiku-4-5"), {
    ok: true,
    replay: true,
    actualCents: 3,
  });
  assert.equal(spent(core), 3);
});

test("a settled reservation cannot authorize a replay on its signed UTC day or later", () => {
  const clock = { value: new Date("2026-08-20T12:00:00Z") };
  const core = makeCore(() => clock.value);
  const opts = { pool: "public", capPublicCents: 5, capDemoCents: 5, reserveCents: 3, hostedDay: "2026-08-20" };
  const usage = { input_tokens: 20_000, output_tokens: 300 };

  assert.deepEqual(core.reserveOneShot("daily-replay", opts), { ok: true });
  assert.deepEqual(core.settleOneShot("daily-replay", usage, false, "claude-haiku-4-5"), {
    ok: true,
    actualCents: 3,
  });
  assert.deepEqual(core.reserveOneShot("daily-replay", opts), {
    ok: false,
    reason: "duplicate",
  });
  assert.equal(spent(core), 3);

  clock.value = new Date("2026-08-21T12:00:00Z");
  assert.deepEqual(core.reserveOneShot("daily-replay", opts), { ok: false, reason: "tour_session_expired" });
  assert.equal(core.reserveOneShot("new-day", { ...opts, hostedDay: "2026-08-21" }).ok, true);
  assert.equal(spent(core), 3);
});

test("a committed settle with a lost response reconciles and returns the paid completion", async () => {
  const core = makeCore();
  let settleCalls = 0;
  const budget = {
    reserveOneShot: (id, options) => core.reserveOneShot(id, options),
    settleOneShot(id, usage, retainedCents, model) {
      settleCalls += 1;
      const result = core.settleOneShot(id, usage, retainedCents, model);
      if (settleCalls === 1) throw new Error("response lost after commit");
      return result;
    },
  };
  const usage = { input_tokens: 1000, output_tokens: 300 };

  const result = await completeBudgetedOneShot({
    budget,
    reservationId: "lost-settle-response",
    pool: "public",
    caps: { capPublicCents: 5, capDemoCents: 5 },
    model: "claude-haiku-4-5",
    inputTokens: 1000,
    maxTokens: 1200,
    complete: async () => ({ ok: true, text: "paid completion", usage }),
  });

  assert.equal(result.ok, true);
  assert.equal(settleCalls, 2);
  assert.equal(spent(core), centsForUsage("claude-haiku-4-5", usage));
  assert.equal(core._one("SELECT COUNT(*) AS count FROM one_shot_reservations").count, 0);
  assert.equal(core._one("SELECT COUNT(*) AS count FROM one_shot_settlements").count, 1);
});

test("token-dense debrief input settles at but never above its exact admitted cap", async () => {
  const model = "claude-haiku-5-5";
  const body = JSON.stringify({ model, max_tokens: 2400, messages: [{ role: "user", content: "\u0000".repeat(24_000) }] });
  const inputTokens = hostedInputTokenUpperBound(body);
  const maxTokens = 2400;
  const exactCap = 10;
  assert.equal(worstCaseReserveCents(model, inputTokens, maxTokens), exactCap);
  const core = makeCore();

  const result = await completeBudgetedOneShot({
    budget: core,
    reservationId: "dense-cap-boundary",
    pool: "public",
    caps: { capPublicCents: exactCap, capDemoCents: exactCap },
    model,
    inputTokens,
    maxTokens,
    complete: async () => ({
      ok: true,
      text: "paid completion",
      usage: { input_tokens: 1, cache_creation_input_tokens: 143_999, output_tokens: 2400 },
    }),
  });

  assert.equal(result.ok, true);
  assert.equal(spent(core), exactCap);
  assert.deepEqual(
    core.reserveOneShot("over-cap", {
      pool: "public",
      capPublicCents: exactCap,
      capDemoCents: exactCap,
      reserveCents: 1,
    }),
    { ok: false, reason: "cap_exceeded", resetAt: new Date(Date.parse(core._today()) + 86_400_000).toISOString() },
  );
});

test("one-shot settlement rolls back every mutation when finalization aborts", () => {
  const core = makeCore();
  const opts = { pool: "public", capPublicCents: 5, capDemoCents: 5, reserveCents: 3 };
  assert.deepEqual(core.reserveOneShot("atomic-settlement", opts), { ok: true });
  core.sql.exec(`
    CREATE TRIGGER abort_one_shot_delete
    BEFORE DELETE ON one_shot_reservations
    WHEN OLD.id = 'atomic-settlement'
    BEGIN
      SELECT RAISE(ABORT, 'forced settlement abort');
    END;
  `);

  assert.throws(
    () => core.settleOneShot("atomic-settlement", { input_tokens: 20_000, output_tokens: 300 }, false, "claude-haiku-4-5"),
    /forced settlement abort/,
  );
  assert.equal(spent(core), 3, "the original reserve remains charged");
  assert.equal(
    core._one("SELECT COUNT(*) AS count FROM one_shot_reservations WHERE id=?", "atomic-settlement").count,
    1,
  );
  assert.equal(
    core._one("SELECT COUNT(*) AS count FROM one_shot_settlements WHERE id=?", "atomic-settlement").count,
    0,
  );
});

test("an unresolved boundary call reduces the new day's allowance until settlement", () => {
  const clock = { value: new Date("2026-08-20T23:59:59Z") };
  const core = makeCore(() => clock.value);
  const opts = { pool: "public", capPublicCents: 5, capDemoCents: 5, reserveCents: 5 };
  assert.equal(core.reserveOneShot("interrupted-call", opts).ok, true);

  clock.value = new Date("2026-08-21T00:00:00Z");
  assert.equal(core.reserveOneShot("next-day-call", opts).reason, "cap_exceeded");
  assert.equal(spent(core), 5);
  assert.equal(core.settleOneShot("interrupted-call", { input_tokens: 100, output_tokens: 10 }, false, "claude-haiku-4-5").actualCents, 1);
  assert.equal(spent(core), 1);
  assert.equal(core.reserveOneShot("next-day-call", { ...opts, reserveCents: 4 }).ok, true);
});

test("a settled one-shot ID cannot invoke the provider again", async () => {
  const core = makeCore();
  const opts = { pool: "public", capPublicCents: 5, capDemoCents: 5, reserveCents: 1 };
  assert.equal(core.reserveOneShot("finished-call", opts).ok, true);
  core.settleOneShot("finished-call", null);
  let calls = 0;
  const result = await completeBudgetedOneShot({
    budget: core, reservationId: "finished-call", pool: "public", caps: opts,
    model: "claude-haiku-5-5", inputTokens: 100, maxTokens: 300,
    complete: () => { calls++; return { ok: true, text: "duplicate" }; },
  });
  assert.equal(calls, 0);
  assert.equal(result.ok, false);
});

test("a debrief truncation retry settles both provider calls to their actual combined cost", async () => {
  const core = makeCore();
  const usages = [
    { input_tokens: 20_000, output_tokens: 1200, thought_tokens: 300 },
    { input_tokens: 20_000, output_tokens: 900, thought_tokens: 100 },
  ];
  const scorecard = {
    schema_version: "1.0.0",
    matter_id: "m00",
    persona_id: "m00.per.tester",
    axis_a: {
      facts_elicited: [], revealed_if_asked_missed: [],
      rapport_gated_unearned: [], rule_4_2_flags: [],
    },
    axis_b: Object.fromEntries([
      "rapport_opening", "listening_t_funnel", "understanding_goals",
      "explanation_next_steps", "overall_confidence",
    ].map((key) => [key, { score: 5, comment: "ok" }])),
    ethics_score: 0,
    narrative: "A sound first pass.",
    self_reflection_prompt: "What would you ask next?",
  };
  const responses = [
    { ok: true, text: "{", stop_reason: "max_tokens", usage: usages[0] },
    { ok: true, text: JSON.stringify(scorecard), stop_reason: "stop", usage: usages[1] },
  ];
  let attempt = 0;

  const result = await generateDebriefScorecard({
    complete: (maxTokens) => completeBudgetedOneShot({
      budget: core,
      reservationId: `debrief-budget-${++attempt}`,
      pool: "public",
      caps: { capPublicCents: 700, capDemoCents: 300 },
      model: "claude-haiku-4-5",
      inputTokens: 20_000,
      maxTokens,
      complete: async () => responses.shift(),
    }),
    persona: { disclosure: {} },
    factMap: {},
  });

  assert.equal(result.ok, true);
  assert.equal(spent(core), centsForUsage("claude-haiku-4-5", usages[0]) + centsForUsage("claude-haiku-4-5", usages[1]));
  assert.equal(core._one("SELECT COUNT(*) AS count FROM one_shot_reservations").count, 0);
});

test("memo assessment request cap is atomic per session and resets each UTC day", () => {
  const clock = { value: new Date("2026-08-20T12:00:00Z") };
  const core = makeCore(() => clock.value);

  assert.deepEqual(core.claimAssessmentRequest("sid-a", 2), {
    ok: true,
    count: 1,
    remaining: 1,
  });
  assert.deepEqual(core.claimAssessmentRequest("sid-a", 2), {
    ok: true,
    count: 2,
    remaining: 0,
  });
  assert.deepEqual(core.claimAssessmentRequest("sid-a", 2), {
    ok: false,
    reason: "rate_limited",
  });
  assert.equal(core.claimAssessmentRequest("sid-b", 2).ok, true, "cap is per session");

  clock.value = new Date("2026-08-21T12:00:00Z");
  assert.deepEqual(core.claimAssessmentRequest("sid-a", 2), {
    ok: true,
    count: 1,
    remaining: 1,
  });
});

test("overshoot: an interview cannot reserve 10 cents after 495 cents are spent", () => {
  const core = makeCore();
  core.sql.exec("INSERT INTO budget VALUES (1,?,495,0)", core._today());
  const result = core.preflight("interview", { ...BASE, turnId: "next", reserveCents: 10 });
  assert.equal(result.ok, false);
  assert.equal(result.reason, "cap_exceeded");
});

test("overshoot: concurrent feedback reservations across pools admit only one", async () => {
  const core = makeCore();
  core.sql.exec("INSERT INTO budget VALUES (1,?,290,200)", core._today());
  const opts = { capPublicCents: 500, capDemoCents: 300, reserveCents: 10 };
  const results = await Promise.all([
    Promise.resolve().then(() => core.reserveOneShot("feedback-public", { ...opts, pool: "public" })),
    Promise.resolve().then(() => core.reserveOneShot("feedback-demo", { ...opts, pool: "demo" })),
  ]);
  assert.equal(results.filter((result) => result.ok).length, 1);
  assert.equal(results.find((result) => !result.ok).reason, "cap_exceeded");
  assert.equal(spent(core) + spent(core, "demo"), 500);
});

test("overshoot: settled demo spending counts toward the combined cap", () => {
  const core = makeCore();
  core.sql.exec("INSERT INTO budget VALUES (1,?,200,300)", core._today());
  const result = core.reserveOneShot("feedback-public", {
    pool: "public", capPublicCents: 500, capDemoCents: 300, reserveCents: 1,
  });
  assert.equal(result.ok, false);
  assert.equal(result.reason, "cap_exceeded");
});

test("midnight UTC carries hosted chat reservations and fences their finalizers", () => {
  let now = new Date("2026-12-17T23:59:59.999Z");
  const core = makeCore(() => now);
  const opts = { ...BASE, turnId: "reused-turn", reserveCents: 10 };
  core.sql.exec("INSERT INTO budget VALUES (1,?,490,0)", core._today());
  const before = core.preflight("interview", opts);
  assert.equal(before.ok, true);
  assert.equal(spent(core), 500);
  assert.equal(core.preflight("another", opts).resetAt, "2026-12-18T00:00:00.000Z");

  now = new Date("2026-12-18T00:00:00.000Z");
  assert.equal(core.preflight("interview", opts).reason, "duplicate");
  assert.equal(core.preflight("another", { ...opts, reserveCents: 491 }).reason, "cap_exceeded");
  assert.equal(spent(core), 10);

  const usage = { input_tokens: 10_000, output_tokens: 0 };
  const model = "claude-haiku-4-5";
  const payload = { reply: "Synthetic answer" };
  assert.equal(core.settle("interview", usage, before.admissionId, payload, model).actualCents, 1);
  const after = core.preflight("interview", opts);
  assert.equal(after.ok, true);
  assert.equal(core.settle("interview", usage, before.admissionId, payload, model).replay, true);
  assert.equal(spent(core), 11);
  assert.equal(core.settle("interview", usage, after.admissionId, payload, model).actualCents, 1);
  assert.equal(spent(core), 2);
});

test("upgrading a ledger at midnight preserves the existing charge and opens a fresh admission", () => {
  const core = makeCore(() => new Date("2026-08-21T00:00:00Z"));
  core.sql.exec("DROP INDEX chat_hold_expiry");
  core.sql.exec("ALTER TABLE sessions DROP COLUMN last_expires_at");
  core.sql.exec("ALTER TABLE sessions DROP COLUMN last_admission_id");
  core.sql.exec("INSERT INTO budget VALUES (1,'2026-08-20',5,0)");
  core.sql.exec(`INSERT INTO sessions (sid,day,turns,last_turn_id,last_reserve,last_pool) VALUES
    ('old','2026-08-20',1,'old-turn',5,'public'),
    ('own-key','2026-08-21',1,'own-key-turn',0,'public')`);

  core.initSchema();
  assert.equal(core.preflight("own-key", { ...BASE, turnId: "own-key-turn", skipBudget: true }).ok, true);
  assert.equal(spent(core), 5);
  const admission = core.preflight("old", { ...BASE, turnId: "fresh-turn" });
  assert.ok(admission.admissionId);
  assert.equal(admission.turn, 1);
  assert.equal(spent(core), 10); // the legacy hold could have completed on either side of midnight
  assert.equal(core._one("SELECT public_cents FROM closed_budget WHERE day='2026-08-20'").public_cents, 5);
});

function deployedLedger() {
  const sql = new NodeSql();
  sql.exec(readFileSync(new URL("./fixtures/deployed-budget-schema.sql", import.meta.url), "utf8"));
  sql.exec(`
    INSERT INTO budget VALUES (1,'2026-08-20',17,4);
    INSERT INTO one_shot_settlements VALUES ('yesterday-evaluation','2026-08-20','public',8,8);
    INSERT INTO sessions (sid,day,turns,last_turn_id,last_pool,last_result) VALUES
      ('yesterday','2026-08-20',1,'yesterday-turn','public','{"reply":"Yesterday"}');
    -- The deployed rollover kept one spend row and dropped old settlements.
    UPDATE budget SET day='2026-08-21',public_cents=3,demo_cents=2 WHERE id=1;
    DELETE FROM one_shot_settlements WHERE day<>'2026-08-21';
    INSERT INTO one_shot_settlements VALUES ('old-evaluation','2026-08-21','public',3,3);
    INSERT INTO sessions (sid,day,turns,last_turn_id,last_pool,last_result) VALUES
      ('today','2026-08-21',1,'today-turn','public','{"reply":"Today"}');
  `);
  return new BudgetCore(sql, () => new Date("2026-08-21T12:00:00Z"));
}

test("upgrading a deployed ledger preserves today's spend and chat replay without creating holds", () => {
  const core = deployedLedger();
  core.initSchema();
  assert.equal(core.nextHoldExpiry(), null);
  assert.equal(core._one("SELECT COUNT(*) AS n FROM expired_holds").n, 0);
  assert.equal(core._one("SELECT COUNT(*) AS n FROM closed_budget").n, 0);
  assert.equal(core._one("SELECT COUNT(*) AS n FROM sessions WHERE last_reserve <> 0").n, 0);
  assert.equal(core._one("SELECT COUNT(*) AS n FROM one_shot_reservations").n, 0);
  assert.equal(spent(core), 3);
  assert.equal(spent(core, "demo"), 2);
  const changes = () => core._one("SELECT total_changes() AS n").n;
  const beforeSweep = changes();
  core.sweepExpired();
  assert.equal(changes(), beforeSweep);
  assert.deepEqual(core.preflight("today", { ...BASE, turnId: "today-turn" }), {
    ok: true, replay: true, result: { reply: "Today" },
  });
  assert.equal(core._one("SELECT last_result FROM sessions WHERE sid='yesterday'").last_result, '{"reply":"Yesterday"}');
  assert.equal(core.reserveOneShot("first-reservation", BASE).ok, true);
  assert.equal(spent(core), 8);
  assert.equal(core.settleOneShot("first-reservation", null).actualCents, 0);
  assert.equal(spent(core), 3);
  assert.equal(spent(core, "demo"), 2);
});

for (const [day, expected] of [["2026-08-20", 8], ["2026-08-19", 3]]) {
  test(`upgrading a deployed ledger with a stale chat reserve from ${day} accounts for its actual carry`, () => {
    const core = deployedLedger();
    // The old rollover reset budget totals without carrying chat reserves.
    core.sql.exec(`INSERT INTO sessions (sid,day,turns,last_turn_id,last_reserve,last_pool)
      VALUES ('stale',?,1,'old-turn',5,'public')`, day);
    core.initSchema();
    assert.equal(spent(core), expected);
    assert.equal(spent(core, "demo"), 2);
    assert.equal(core._one("SELECT public_cents FROM closed_budget WHERE day=?", day).public_cents, 5);
    assert.equal(core.nextHoldExpiry(), null);
    assert.equal(core._one("SELECT last_reserve FROM sessions WHERE sid='stale'").last_reserve, 0);
  });
}

for (const kind of ["chat", "evaluator"]) for (const rolled of [false, true]) {
  test(`expired ${kind} keeps both possible billing days when rollover is ${rolled ? "before" : "after"} expiry`, () => {
    const firstDay = "2026-08-20";
    const secondDay = "2026-08-21";
    let now = new Date(`${firstDay}T23:59:59Z`);
    const core = makeCore(() => now);
    const opts = { ...BASE, turnId: "boundary-turn", reserveCents: 5 };
    const admission = kind === "chat" ? core.preflight("interview", opts) : core.reserveOneShot("evaluation", opts);
    assert.equal(admission.ok, true);
    const usage = { input_tokens: 20_000, output_tokens: 300 };
    const model = "claude-haiku-4-5";
    const finish = (usage, day) => kind === "chat"
      ? core.settle("interview", usage, admission.admissionId, { reply: "Answer" }, model, false, day)
      : core.settleOneShot("evaluation", usage, false, model, day);
    const full = { ...opts, reserveCents: 500 };
    const probe = () => core.reserveOneShot("new-reservation", full);
    const firstDaySpend = () => core._one("SELECT public_cents FROM closed_budget WHERE day=?", firstDay).public_cents;

    if (rolled) {
      now = new Date(`${secondDay}T00:00:00Z`);
      assert.equal(probe().reason, "cap_exceeded");
    }
    now = new Date(`${secondDay}T00:15:00Z`);
    core.sweepExpired();
    assert.equal(probe().reason, "cap_exceeded");
    assert.equal(spent(core), 5);
    assert.equal(firstDaySpend(), 5);
    finish(usage, undefined);
    assert.equal(spent(core), 5);
    assert.equal(firstDaySpend(), 5);

    // Exercise corrections in both directions, including after a new chat
    // admission has reused the expired admission's replay slot.
    if (kind === "chat") assert.equal(core.preflight("interview", { ...opts, skipBudget: true }).ok, true);
    const completedDay = rolled ? firstDay : secondDay;
    assert.equal(finish(usage, completedDay).actualCents, 3);
    assert.equal(finish(usage, completedDay).replay, true);
    assert.equal(spent(core), rolled ? 0 : 3);
    assert.equal(firstDaySpend(), rolled ? 3 : 0);
  });
}
