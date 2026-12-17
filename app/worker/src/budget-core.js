// budget-core.js — ALL BudgetCounter logic, extracted behind a minimal SQL
// interface so it runs both inside the Durable Object (ctx.storage.sql) and
// under node:sqlite in unit tests. budget.js is the thin DO wrapper.
//
// The sql adapter contract: sql.exec(query, ...binds) -> { toArray(): rows }.
// Multi-statement schema strings are executed with no binds.
//
// Accounting model (admit against settled spend plus outstanding reservations):
//   preflight — gates BEFORE the upstream call: turn_id dedupe, turn cap, and
//               (unless opts.skipBudget — the BYOK path, where the user pays
//               with their own key) the pool spend cap + a worst-case reserve.
//   settle    — AFTER the reply: replaces the reserve with the ACTUAL cost
//               (usage=null on BYOK: nothing billed) + stores the replay result.
//   fail      — clears replay state, returns the turn, and settles usage.
// Confirmed rejections release their reserve. Unconfirmed usage retains it.
// BYOK skips MONEY only: turn caps, dedupe, per-persona counts, mint throttle,
// and the ≥6-turn debrief guard all still apply.

import { centsForUsage, hasCompleteHostedUsage } from "./cost.js";

const COMBINED_CAP_CENTS = 500;

function charge(model, usage, reserve, retainReserve) {
  if (retainReserve || (usage != null && !hasCompleteHostedUsage(usage))) return reserve;
  return usage ? centsForUsage(model, usage) : 0;
}

export const SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS budget (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    day TEXT NOT NULL,
    public_cents INTEGER NOT NULL,
    demo_cents INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sessions (
    sid TEXT PRIMARY KEY,
    day TEXT NOT NULL,
    turns INTEGER NOT NULL,
    last_turn_id TEXT,
    last_admission_id TEXT,
    last_reserve INTEGER NOT NULL DEFAULT 0,
    last_pool TEXT,
    last_result TEXT
  );
  CREATE TABLE IF NOT EXISTS persona_turns (
    sid TEXT NOT NULL,
    persona_id TEXT NOT NULL,
    day TEXT NOT NULL,
    turns INTEGER NOT NULL,
    PRIMARY KEY (sid, persona_id)
  );
  CREATE TABLE IF NOT EXISTS mints (day TEXT PRIMARY KEY, count INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS ip_mints (
    iphash TEXT NOT NULL,
    day TEXT NOT NULL,
    count INTEGER NOT NULL,
    PRIMARY KEY (iphash, day)
  );
  CREATE TABLE IF NOT EXISTS one_shot_reservations (
    id TEXT PRIMARY KEY,
    day TEXT NOT NULL,
    pool TEXT NOT NULL,
    reserve_cents INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS one_shot_settlements (
    id TEXT PRIMARY KEY,
    day TEXT NOT NULL,
    pool TEXT NOT NULL,
    reserve_cents INTEGER NOT NULL,
    actual_cents INTEGER NOT NULL
  );
  CREATE TRIGGER IF NOT EXISTS one_shot_reserve_budget
  AFTER INSERT ON one_shot_reservations
  BEGIN
    UPDATE budget SET
      public_cents = public_cents + CASE WHEN NEW.pool = 'demo' THEN 0 ELSE NEW.reserve_cents END,
      demo_cents = demo_cents + CASE WHEN NEW.pool = 'demo' THEN NEW.reserve_cents ELSE 0 END
    WHERE id = 1;
  END;
  CREATE TRIGGER IF NOT EXISTS one_shot_settle_budget
  AFTER INSERT ON one_shot_settlements
  BEGIN
    UPDATE budget SET
      public_cents = MAX(0, public_cents + CASE
        WHEN NEW.pool = 'demo' THEN 0 ELSE NEW.actual_cents - NEW.reserve_cents END),
      demo_cents = MAX(0, demo_cents + CASE
        WHEN NEW.pool = 'demo' THEN NEW.actual_cents - NEW.reserve_cents ELSE 0 END)
    WHERE id = 1;
    DELETE FROM one_shot_reservations WHERE id = NEW.id;
  END;
  CREATE TABLE IF NOT EXISTS assessment_requests (
    sid TEXT PRIMARY KEY,
    day TEXT NOT NULL,
    count INTEGER NOT NULL
  );
`;

export class BudgetCore {
  constructor(sql, now = () => new Date()) {
    this.sql = sql;
    this.now = now;
  }

  initSchema() {
    this.sql.exec(SCHEMA_SQL);
    if (!this._one("SELECT name FROM pragma_table_info('sessions') WHERE name='last_admission_id'")) {
      this.sql.exec("ALTER TABLE sessions ADD COLUMN last_admission_id TEXT");
      // Old in-flight turns have no admission ID. Book their outstanding charge
      // before clearing the replay slot so an old callback cannot spend again.
      this._rollover(this._today());
      this.sql.exec(`UPDATE sessions SET last_reserve=0, last_pool=NULL, last_turn_id=NULL
        WHERE last_result IS NULL`);
    }
  }

  _today() {
    return this.now().toISOString().slice(0, 10);
  }

  _one(query, ...binds) {
    return this.sql.exec(query, ...binds).toArray()[0];
  }

  _rollover(today) {
    const row = this._one("SELECT day FROM budget WHERE id=1");
    if (!row) {
      this.sql.exec("INSERT INTO budget (id,day,public_cents,demo_cents) VALUES (1,?,0,0)", today);
    } else if (row.day !== today) {
      // Until a boundary call settles, hold its full reservation against the new day.
      this.sql.exec(`
        WITH outstanding AS (
          SELECT last_pool AS pool, last_reserve AS cents FROM sessions WHERE last_reserve > 0
          UNION ALL SELECT pool, reserve_cents FROM one_shot_reservations
        )
        UPDATE budget SET day=?,
          public_cents=COALESCE((SELECT SUM(cents) FROM outstanding WHERE pool='public'), 0),
          demo_cents=COALESCE((SELECT SUM(cents) FROM outstanding WHERE pool='demo'), 0)
        WHERE id=1`, today);
      this.sql.exec("DELETE FROM one_shot_settlements WHERE day<>?", today);
    }
  }

  _poolCol(pool) {
    return pool === "demo" ? "demo_cents" : "public_cents";
  }

  _reservationGate(today, { pool, capPublicCents, capDemoCents, reserveCents }) {
    if (!Number.isSafeInteger(reserveCents) || reserveCents < 1 ||
        ![capPublicCents, capDemoCents].every((cap) => Number.isSafeInteger(cap) && cap >= 0)) {
      return { ok: false, reason: "validation_error" };
    }
    const budget = this._one("SELECT public_cents,demo_cents FROM budget WHERE id=1");
    const spent = budget[this._poolCol(pool)];
    const cap = pool === "demo" ? capDemoCents : capPublicCents;
    if (spent + reserveCents > cap ||
        budget.public_cents + budget.demo_cents + reserveCents > COMBINED_CAP_CENTS) {
      const reset = new Date(today);
      reset.setUTCDate(reset.getUTCDate() + 1);
      return { ok: false, reason: "cap_exceeded", resetAt: reset.toISOString() };
    }
    return { ok: true };
  }

  // ---- Session-mint throttling (the real DoS vector) -----------------------
  mint(ipHash, opts) {
    const today = this._today();
    const { maxSessionsPerDay, perIpCeiling, bypass } = opts;

    const m = this._one("SELECT count FROM mints WHERE day=?", today);
    const mintCount = m ? m.count : 0;
    if (!bypass && mintCount >= maxSessionsPerDay) {
      return { ok: false, reason: "rate_limited" };
    }

    if (!bypass) {
      const ipRow = this._one("SELECT count FROM ip_mints WHERE iphash=? AND day=?", ipHash, today);
      const ipCount = ipRow ? ipRow.count : 0;
      if (ipCount >= perIpCeiling) {
        return { ok: false, reason: "rate_limited" };
      }
      this.sql.exec(
        "INSERT INTO ip_mints (iphash,day,count) VALUES (?,?,1) " +
          "ON CONFLICT(iphash,day) DO UPDATE SET count = count + 1",
        ipHash,
        today
      );
    }

    this.sql.exec(
      "INSERT INTO mints (day,count) VALUES (?,1) ON CONFLICT(day) DO UPDATE SET count = count + 1",
      today
    );
    return { ok: true, day: today };
  }

  // ---- Chat turn accounting ------------------------------------------------
  // opts: { personaId, pool, capPublicCents, capDemoCents, maxTurns,
  //         reserveCents, turnId, skipBudget }
  preflight(sid, opts) {
    const today = this._today();
    const {
      personaId, pool, maxTurns, reserveCents, turnId, skipBudget, hostedDay,
    } = opts;
    if (!skipBudget && hostedDay && hostedDay !== today) {
      return { ok: false, reason: "tour_session_expired" };
    }

    const sess = this._one("SELECT * FROM sessions WHERE sid=?", sid);
    const sameDay = sess && sess.day === today;

    // turn_id dedupe. Same turn_id + same day is a retry/double-submit: if the
    // first call already settled, replay its result without re-billing; if it is
    // still in flight (no stored result yet), reject the duplicate rather than
    // increment the turn again — this closes the pre-settle double-count race.
    if (turnId && sameDay && sess.last_turn_id === turnId) {
      if (sess.last_result) return { ok: true, replay: true, result: JSON.parse(sess.last_result) };
      return { ok: false, reason: "duplicate" };
    }

    // The session has one replay slot. Keep a hosted reservation attached to
    // it until settlement, even if the next request uses a different turn ID.
    if (sess?.last_reserve > 0 || (sameDay && sess.last_turn_id && sess.last_result == null && !skipBudget)) {
      return { ok: false, reason: "duplicate" };
    }

    if (!skipBudget) {
      this._rollover(today);
      const gate = this._reservationGate(today, opts);
      if (!gate.ok) return gate;
    }

    const turns = sameDay ? sess.turns : 0;
    if (turns >= maxTurns) return { ok: false, reason: "turn_limit", turn: turns };

    const admissionId = crypto.randomUUID();
    const effectiveReserve = skipBudget ? 0 : reserveCents;
    const newTurns = turns + 1;
    this.sql.exec(
      "INSERT INTO sessions (sid,day,turns,last_turn_id,last_admission_id,last_reserve,last_pool,last_result) " +
        "VALUES (?,?,?,?,?,?,?,NULL) " +
        "ON CONFLICT(sid) DO UPDATE SET " +
        "turns = CASE WHEN day=? THEN turns+1 ELSE 1 END, " +
        "day=?, last_turn_id=?, last_admission_id=?, last_reserve=?, last_pool=?, last_result=NULL",
      sid, today, newTurns, turnId || null, admissionId, effectiveReserve, pool,
      today, today, turnId || null, admissionId, effectiveReserve, pool
    );

    this.sql.exec(
      "INSERT INTO persona_turns (sid,persona_id,day,turns) VALUES (?,?,?,1) " +
        "ON CONFLICT(sid,persona_id) DO UPDATE SET turns = CASE WHEN day=? THEN turns+1 ELSE 1 END, day=?",
      sid, personaId, today, today, today
    );

    if (effectiveReserve > 0) {
      const col = this._poolCol(pool);
      this.sql.exec(`UPDATE budget SET ${col} = ${col} + ? WHERE id=1`, effectiveReserve);
    }

    return { ok: true, admissionId, turn: newTurns, remaining: Math.max(0, maxTurns - newTurns) };
  }

  _finishChatSpend(sess, usage, model, retainReserve) {
    if (sess.last_reserve === 0) return 0;
    this._rollover(this._today());
    const actual = charge(model, usage, sess.last_reserve, retainReserve);
    const col = this._poolCol(sess.last_pool);
    this.sql.exec(`UPDATE budget SET ${col} = ${col} - ? + ? WHERE id=1`, sess.last_reserve, actual);
    return actual;
  }

  settle(sid, usage, admissionId, result, model, retainReserve = false) {
    const sess = this._one("SELECT * FROM sessions WHERE sid=?", sid);
    if (!admissionId || sess?.last_admission_id !== admissionId || sess.last_result != null) {
      return { ok: true, replay: true };
    }
    const actual = this._finishChatSpend(sess, usage, model, retainReserve);
    this.sql.exec(
      "UPDATE sessions SET last_reserve=0, last_result=? WHERE sid=?",
      JSON.stringify(result), sid
    );
    return { ok: true, actualCents: actual };
  }

  // A lost settlement acknowledgment can reach this fallback after commit.
  // Only an admission still pending in the replay slot can change its state.
  fail(sid, usage, admissionId, personaId, model, retainReserve = false) {
    const sess = this._one("SELECT * FROM sessions WHERE sid=?", sid);
    if (!admissionId || sess?.last_admission_id !== admissionId || sess.last_result != null) return { ok: true };

    const actual = this._finishChatSpend(sess, usage, model, retainReserve);
    this.sql.exec(
      "UPDATE sessions SET turns = MAX(0, turns - 1), last_reserve=0, " +
        "last_turn_id=NULL, last_admission_id=NULL, last_pool=NULL WHERE sid=?",
      sid
    );
    if (personaId) {
      this.sql.exec(
        "UPDATE persona_turns SET turns = MAX(0, turns - 1) WHERE sid=? AND persona_id=? AND day=?",
        sid, personaId, sess.day
      );
    }
    return { ok: true, actualCents: actual };
  }

  // Debrief-oracle guard: committed turns this sid has with this persona today.
  committedTurnsForPersona(sid, personaId) {
    const today = this._today();
    const row = this._one(
      "SELECT day,turns FROM persona_turns WHERE sid=? AND persona_id=?",
      sid, personaId
    );
    if (!row || row.day !== today) return 0;
    return row.turns;
  }

  // Atomic per-session/day gate for memo assessments. This applies to hosted
  // and BYOK requests alike: BYOK skips only platform spend, not request abuse
  // controls or the global audit-write footprint.
  claimAssessmentRequest(sid, maxRequests) {
    const today = this._today();
    if (typeof sid !== "string" || !sid || !Number.isInteger(maxRequests) || maxRequests < 1) {
      return { ok: false, reason: "validation_error" };
    }
    const row = this._one("SELECT day,count FROM assessment_requests WHERE sid=?", sid);
    const count = row && row.day === today ? row.count : 0;
    if (count >= maxRequests) return { ok: false, reason: "rate_limited" };
    const next = count + 1;
    this.sql.exec(
      "INSERT INTO assessment_requests (sid,day,count) VALUES (?,?,1) " +
        "ON CONFLICT(sid) DO UPDATE SET day=excluded.day, " +
        "count=CASE WHEN assessment_requests.day=excluded.day " +
        "THEN assessment_requests.count+1 ELSE 1 END",
      sid,
      today
    );
    return { ok: true, count: next, remaining: Math.max(0, maxRequests - next) };
  }

  reserveOneShot(id, opts) {
    const today = this._today();
    if (opts.hostedDay && opts.hostedDay !== today) {
      return { ok: false, reason: "tour_session_expired" };
    }
    this._rollover(today);
    const { pool, reserveCents } = opts;
    if (typeof id !== "string" || !id) {
      return { ok: false, reason: "validation_error" };
    }
    const existing = this._one("SELECT * FROM one_shot_reservations WHERE id=?", id);
    if (existing) {
      if (existing.day === today && existing.pool === pool && existing.reserve_cents === reserveCents) {
        return { ok: true, replay: true };
      }
      return { ok: false, reason: "duplicate" };
    }
    const settled = this._one("SELECT * FROM one_shot_settlements WHERE id=?", id);
    if (settled) return { ok: false, reason: "duplicate" };
    const gate = this._reservationGate(today, opts);
    if (!gate.ok) return gate;
    this.sql.exec(
      "INSERT INTO one_shot_reservations (id,day,pool,reserve_cents) VALUES (?,?,?,?)",
      id, today, pool, reserveCents
    );
    return { ok: true };
  }

  settleOneShot(id, usage, retainReserve = false, model) {
    const today = this._today();
    this._rollover(today);
    if (typeof retainReserve !== "boolean") {
      return { ok: false, reason: "validation_error" };
    }
    const settled = this._one("SELECT actual_cents FROM one_shot_settlements WHERE id=?", id);
    if (settled) return { ok: true, replay: true, actualCents: settled.actual_cents };
    const row = this._one("SELECT * FROM one_shot_reservations WHERE id=?", id);
    if (!row) return { ok: true, replay: true };
    const actual = charge(model, usage, row.reserve_cents, retainReserve);
    this.sql.exec(
      "INSERT INTO one_shot_settlements (id,day,pool,reserve_cents,actual_cents) " +
        "VALUES (?,?,?,?,?) ON CONFLICT(id) DO NOTHING",
      row.id,
      today,
      row.pool,
      row.reserve_cents,
      actual
    );
    return { ok: true, actualCents: actual };
  }
}
