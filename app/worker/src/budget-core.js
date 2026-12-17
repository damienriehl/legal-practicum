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

import { centsForUsage, hasCompleteHostedUsage, warnIfPromptExceedsBound } from "./cost.js";

const COMBINED_CAP_CENTS = 500;
export const HOLD_TTL_MS = 15 * 60_000;

function nextUtcReset(today) {
  const reset = new Date(today);
  reset.setUTCDate(reset.getUTCDate() + 1);
  return reset.toISOString();
}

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
  CREATE TABLE IF NOT EXISTS closed_budget (
    day TEXT PRIMARY KEY,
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
    last_result TEXT,
    last_expires_at INTEGER,
    last_input_bound INTEGER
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
    reserve_cents INTEGER NOT NULL,
    expires_at INTEGER,
    input_bound INTEGER
  );
  CREATE TABLE IF NOT EXISTS one_shot_settlements (
    id TEXT PRIMARY KEY,
    day TEXT NOT NULL,
    pool TEXT NOT NULL,
    reserve_cents INTEGER NOT NULL,
    actual_cents INTEGER NOT NULL,
    completed_day TEXT
  );
  CREATE TABLE IF NOT EXISTS expired_holds (
    scope TEXT NOT NULL,
    id TEXT NOT NULL,
    reserved_day TEXT NOT NULL,
    expiry_day TEXT NOT NULL,
    pool TEXT NOT NULL,
    reserve_cents INTEGER NOT NULL,
    input_bound INTEGER,
    actual_cents INTEGER,
    PRIMARY KEY (scope, id)
  );
  CREATE TRIGGER IF NOT EXISTS one_shot_reserve_budget
  AFTER INSERT ON one_shot_reservations
  BEGIN
    UPDATE budget SET
      public_cents = public_cents + CASE WHEN NEW.pool = 'demo' THEN 0 ELSE NEW.reserve_cents END,
      demo_cents = demo_cents + CASE WHEN NEW.pool = 'demo' THEN NEW.reserve_cents ELSE 0 END
    WHERE id = 1;
  END;
  CREATE TABLE IF NOT EXISTS tour_feedback_requests (
    id TEXT PRIMARY KEY,
    state TEXT NOT NULL CHECK (state IN ('pending', 'completed', 'failed'))
  );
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
    const addColumn = (table, name, type) => {
      if (this._one(`SELECT name FROM pragma_table_info('${table}') WHERE name=?`, name)) return false;
      this.sql.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${type}`);
      return true;
    };
    if (addColumn("sessions", "last_admission_id", "TEXT")) {
      // Old in-flight own-key turns have no admission ID and cannot settle.
      this.sql.exec(`UPDATE sessions SET last_turn_id=NULL, last_pool=NULL
        WHERE last_reserve=0 AND last_result IS NULL`);
      // The old rollover discarded prior totals and never carried chat holds.
      // Restore the charges that the expiry sweep expects on both ledgers.
      const stranded = this.sql.exec(`
        SELECT sessions.day, last_pool AS pool, SUM(last_reserve) AS cents, budget.day AS active_day
        FROM sessions JOIN budget ON budget.id=1 AND sessions.day < budget.day
        WHERE last_reserve > 0
        GROUP BY sessions.day, last_pool, budget.day`).toArray();
      for (const { day, pool, cents, active_day } of stranded) {
        this._adjustSpend(day, pool, cents);
        this._adjustSpend(active_day, pool, cents);
      }
    }
    addColumn("sessions", "last_input_bound", "INTEGER");
    addColumn("one_shot_reservations", "input_bound", "INTEGER");
    const now = this.now();
    // Legacy holds lack a timestamp. Give them at most one window after upgrade
    // and cap that window at 15 minutes after their reservation day ended.
    const migratedChats = addColumn("sessions", "last_expires_at", "INTEGER");
    if (migratedChats) {
      this.sql.exec(`UPDATE sessions SET last_expires_at =
        CASE WHEN last_admission_id IS NULL THEN MIN(?, strftime('%s', day, '+1 day') * 1000 + ?)
        ELSE MIN(?, strftime('%s', day, '+1 day') * 1000 + ?) END
        WHERE last_reserve > 0`, now.valueOf(), HOLD_TTL_MS, now.valueOf() + HOLD_TTL_MS, HOLD_TTL_MS);
    }
    const migratedEvaluations = addColumn("one_shot_reservations", "expires_at", "INTEGER");
    if (migratedEvaluations) {
      this.sql.exec(`UPDATE one_shot_reservations SET expires_at =
        MIN(?, strftime('%s', day, '+1 day') * 1000 + ?)`, now.valueOf() + HOLD_TTL_MS, HOLD_TTL_MS);
    }
    if (addColumn("one_shot_settlements", "completed_day", "TEXT")) {
      this.sql.exec("DROP TRIGGER IF EXISTS one_shot_settle_budget");
    }
    this.sql.exec(`
      CREATE TRIGGER IF NOT EXISTS one_shot_settle_budget
      AFTER INSERT ON one_shot_settlements
      BEGIN
        UPDATE budget SET
          public_cents = public_cents + CASE WHEN NEW.pool <> 'demo' THEN
            (CASE WHEN NEW.completed_day IS NULL OR NEW.completed_day = day
              THEN NEW.actual_cents ELSE 0 END) - NEW.reserve_cents ELSE 0 END,
          demo_cents = demo_cents + CASE WHEN NEW.pool = 'demo' THEN
            (CASE WHEN NEW.completed_day IS NULL OR NEW.completed_day = day
              THEN NEW.actual_cents ELSE 0 END) - NEW.reserve_cents ELSE 0 END
        WHERE id = 1;
        UPDATE closed_budget SET
          public_cents = public_cents + CASE WHEN NEW.pool <> 'demo'
            THEN NEW.actual_cents - NEW.reserve_cents ELSE 0 END,
          demo_cents = demo_cents + CASE WHEN NEW.pool = 'demo'
            THEN NEW.actual_cents - NEW.reserve_cents ELSE 0 END
        WHERE day = NEW.completed_day;
        DELETE FROM one_shot_reservations WHERE id = NEW.id;
      END;
      CREATE INDEX IF NOT EXISTS chat_hold_expiry ON sessions(last_expires_at) WHERE last_expires_at IS NOT NULL;
      CREATE INDEX IF NOT EXISTS one_shot_hold_expiry ON one_shot_reservations(expires_at);
    `);
    const migratedHolds = migratedChats || migratedEvaluations;
    if (migratedHolds) this.sweepExpired(now);
    return migratedHolds;
  }

  nextHoldExpiry() {
    return this._one(`SELECT MIN(expires_at) AS next FROM (
      SELECT MIN(last_expires_at) AS expires_at FROM sessions WHERE last_expires_at IS NOT NULL
      UNION ALL SELECT MIN(expires_at) FROM one_shot_reservations
    )`).next;
  }

  sweepExpired(now = this.now()) {
    const at = now.valueOf();
    const next = this.nextHoldExpiry();
    if (next === null || next > at) return;
    const chats = this.sql.exec(`SELECT * FROM sessions
      WHERE last_expires_at <= ?`, at).toArray();
    for (const chat of chats) {
      this._recordUnknownOutcome(`chat:${chat.sid}`, chat.last_admission_id, chat.day, chat.last_expires_at,
        chat.last_pool, chat.last_reserve, chat.last_input_bound);
      this.sql.exec(`UPDATE sessions SET last_reserve=0, last_pool=NULL, last_turn_id=NULL,
        last_admission_id=NULL, last_expires_at=NULL, last_input_bound=NULL WHERE sid=?`, chat.sid);
    }
    const evaluations = this.sql.exec("SELECT * FROM one_shot_reservations WHERE expires_at <= ?", at).toArray();
    for (const row of evaluations) {
      this._recordUnknownOutcome("one-shot", row.id, row.day, row.expires_at, row.pool, row.reserve_cents, row.input_bound);
      this.sql.exec("DELETE FROM one_shot_reservations WHERE id=?", row.id);
    }
  }

  _recordUnknownOutcome(scope, id, reservedDay, unknownBillingUntil, pool, reserve, inputBound) {
    const lastBillingDay = new Date(unknownBillingUntil).toISOString().slice(0, 10);
    const activeDay = this._one("SELECT day FROM budget WHERE id=1").day;
    // The original hold remains charged. If rollover already carried the hold
    // to the last possible billing day, keep that carry without charging it twice.
    if (lastBillingDay !== reservedDay && activeDay !== lastBillingDay) this._adjustSpend(lastBillingDay, pool, reserve);
    if (activeDay !== reservedDay && activeDay !== lastBillingDay) this._adjustSpend(activeDay, pool, -reserve);
    if (id) {
      this.sql.exec(`INSERT INTO expired_holds
        (scope,id,reserved_day,expiry_day,pool,reserve_cents,input_bound) VALUES (?,?,?,?,?,?,?)`,
      scope, id, reservedDay, lastBillingDay, pool, reserve, inputBound);
    }
  }

  _adjustSpend(day, pool, delta) {
    const col = this._poolCol(pool);
    const active = this._one("SELECT day FROM budget WHERE id=1");
    if (day === active.day) {
      this.sql.exec(`UPDATE budget SET ${col} = ${col} + ? WHERE id=1`, delta);
    } else {
      this.sql.exec(`INSERT INTO closed_budget (day,public_cents,demo_cents) VALUES (?,?,?)
        ON CONFLICT(day) DO UPDATE SET ${col} = ${col} + ?`,
      day, pool === "demo" ? 0 : delta, pool === "demo" ? delta : 0, delta);
    }
  }

  _finalizeExpiredHold(scope, id, usage, model, retainReserve, completedDay) {
    if (!id) return { ok: true, replay: true };
    const hold = this._one("SELECT * FROM expired_holds WHERE scope=? AND id=?", scope, id);
    if (!hold) return { ok: true, replay: true };
    if (hold.actual_cents !== null || retainReserve || !hasCompleteHostedUsage(usage) ||
      (completedDay !== hold.reserved_day && completedDay !== hold.expiry_day)) {
      return { ok: true, replay: true, actualCents: hold.actual_cents ?? hold.reserve_cents };
    }
    warnIfPromptExceedsBound(usage, hold.input_bound);
    const actual = centsForUsage(model, usage);
    this._adjustSpend(hold.reserved_day, hold.pool, (completedDay === hold.reserved_day ? actual : 0) - hold.reserve_cents);
    if (hold.expiry_day !== hold.reserved_day) {
      this._adjustSpend(hold.expiry_day, hold.pool, (completedDay === hold.expiry_day ? actual : 0) - hold.reserve_cents);
    }
    this.sql.exec("UPDATE expired_holds SET actual_cents=? WHERE scope=? AND id=?", actual, scope, id);
    return { ok: true, actualCents: actual };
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
      // An expiry sweep can have already booked charges against the new day.
      this.sql.exec("INSERT INTO closed_budget SELECT day,public_cents,demo_cents FROM budget WHERE id=1");
      // Expiry sweeps precede rollover, so only recent holds can carry.
      // Until a boundary call settles, hold its full reservation against the new day.
      this.sql.exec(`
        WITH outstanding AS (
          SELECT last_pool AS pool, last_reserve AS cents FROM sessions WHERE last_reserve > 0
          UNION ALL SELECT pool, reserve_cents FROM one_shot_reservations
        )
        UPDATE budget SET day=?,
          public_cents=COALESCE((SELECT public_cents FROM closed_budget WHERE day=?), 0)
            + COALESCE((SELECT SUM(cents) FROM outstanding WHERE pool='public'), 0),
          demo_cents=COALESCE((SELECT demo_cents FROM closed_budget WHERE day=?), 0)
            + COALESCE((SELECT SUM(cents) FROM outstanding WHERE pool='demo'), 0)
        WHERE id=1`, today, today, today);
      this.sql.exec("DELETE FROM closed_budget WHERE day=?", today);
      this.sql.exec("DELETE FROM one_shot_settlements WHERE day<>?", today);
    }
  }

  _poolCol(pool) {
    return pool === "demo" ? "demo_cents" : "public_cents";
  }

  _reservationGate(today, { pool, capPublicCents, capDemoCents, reserveCents }, budget) {
    if (!Number.isSafeInteger(reserveCents) || reserveCents < 1 ||
        ![capPublicCents, capDemoCents].every((cap) => Number.isSafeInteger(cap) && cap >= 0)) {
      return { ok: false, reason: "validation_error" };
    }
    budget ??= this._one("SELECT public_cents,demo_cents FROM budget WHERE id=1");
    const spent = budget[this._poolCol(pool)];
    const cap = pool === "demo" ? capDemoCents : capPublicCents;
    if (spent + reserveCents > cap ||
        budget.public_cents + budget.demo_cents + reserveCents > COMBINED_CAP_CENTS) {
      return { ok: false, reason: "cap_exceeded", resetAt: nextUtcReset(today) };
    }
    return { ok: true };
  }

  hostedAvailability(options) {
    const today = this._today();
    if (this._mintCeilingReached(today, options.maxSessionsPerDay)) {
      return { ok: false, reason: "cap_exceeded", resetAt: nextUtcReset(today) };
    }
    const active = this._one("SELECT day,public_cents,demo_cents FROM budget WHERE id=1");
    if (active?.day === today) return this._reservationGate(today, options, active);

    // Any hold whose expiry falls today or later still counts today: either
    // as a carry across midnight or as a possible charge on its expiry day.
    const midnight = Date.parse(today);
    const projected = this._one(`
      WITH charges AS (
        SELECT last_pool AS pool, last_reserve AS cents FROM sessions WHERE last_expires_at >= ?
        UNION ALL SELECT pool, reserve_cents FROM one_shot_reservations WHERE expires_at >= ?
        UNION ALL SELECT 'public', public_cents FROM closed_budget WHERE day=?
        UNION ALL SELECT 'demo', demo_cents FROM closed_budget WHERE day=?
      )
      SELECT COALESCE(SUM(cents) FILTER (WHERE pool='public'), 0) AS public_cents,
        COALESCE(SUM(cents) FILTER (WHERE pool='demo'), 0) AS demo_cents
      FROM charges`, midnight, midnight, today, today);
    return this._reservationGate(today, options, projected);
  }

  // ---- Session-mint throttling (the real DoS vector) -----------------------
  _mintCeilingReached(today, maxSessionsPerDay) {
    return (this._one("SELECT count FROM mints WHERE day=?", today)?.count ?? 0) >= maxSessionsPerDay;
  }

  mint(ipHash, opts) {
    const today = this._today();
    const { maxSessionsPerDay, perIpCeiling, bypass } = opts;

    if (!bypass && this._mintCeilingReached(today, maxSessionsPerDay)) {
      return opts.tour ? { ok: false, reason: "cap_exceeded", resetAt: nextUtcReset(today) }
        : { ok: false, reason: "rate_limited" };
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
  //         reserveCents, inputBound, turnId, admissionId, skipBudget, hostedDay }
  preflight(sid, opts) {
    const now = this.now();
    const today = now.toISOString().slice(0, 10);
    this.sweepExpired(now);
    const {
      personaId, pool, maxTurns, reserveCents, turnId, skipBudget, hostedDay, inputBound,
      admissionId = crypto.randomUUID(),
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
      if (sess.last_result) {
        const result = JSON.parse(sess.last_result);
        const replay = { ok: true, replay: true, result };
        if (result.completed === true && result.turn === undefined) {
          replay.turn = sess.turns;
          replay.remaining = Math.max(0, maxTurns - sess.turns);
        }
        return replay;
      }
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

    const effectiveReserve = skipBudget ? 0 : reserveCents;
    const newTurns = turns + 1;
    const expiresAt = skipBudget ? null : now.valueOf() + HOLD_TTL_MS;
    this.sql.exec(
      "INSERT INTO sessions (sid,day,turns,last_turn_id,last_admission_id,last_reserve,last_pool,last_result,last_expires_at,last_input_bound) " +
        "VALUES (?,?,?,?,?,?,?,NULL,?,?) " +
        "ON CONFLICT(sid) DO UPDATE SET " +
        "turns = CASE WHEN day=? THEN turns+1 ELSE 1 END, " +
        "day=excluded.day, last_turn_id=excluded.last_turn_id, last_admission_id=excluded.last_admission_id, " +
        "last_reserve=excluded.last_reserve, last_pool=excluded.last_pool, last_result=NULL, " +
        "last_expires_at=excluded.last_expires_at, last_input_bound=excluded.last_input_bound",
      sid, today, newTurns, turnId || null, admissionId, effectiveReserve, pool, expiresAt, inputBound ?? null, today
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

  _bookChatCharge(sess, actual, completedDay) {
    const col = this._poolCol(sess.last_pool);
    this.sql.exec(`UPDATE budget SET ${col} = ${col} - ? +
      CASE WHEN ? IS NULL OR day=? THEN ? ELSE 0 END WHERE id=1`,
      sess.last_reserve, completedDay, completedDay, actual);
    if (completedDay && actual !== sess.last_reserve) {
      this.sql.exec(`UPDATE closed_budget SET ${col} = ${col} - ? + ? WHERE day=?`,
        sess.last_reserve, actual, completedDay);
    }
  }

  _pendingChat(sid, admissionId, now) {
    this.sweepExpired(now);
    const sess = this._one("SELECT * FROM sessions WHERE sid=?", sid);
    return admissionId && sess?.last_admission_id === admissionId && sess.last_result == null ? sess : null;
  }

  _finishChatSpend(sess, usage, model, retainReserve, completedDay, now, unknownBillingUntil) {
    if (sess.last_reserve === 0) return 0;
    if (retainReserve && Number.isFinite(unknownBillingUntil)) {
      this._recordUnknownOutcome(`chat:${sess.sid}`, sess.last_admission_id, sess.day, unknownBillingUntil,
        sess.last_pool, sess.last_reserve, sess.last_input_bound);
      return sess.last_reserve;
    }
    this._rollover(now.toISOString().slice(0, 10));
    warnIfPromptExceedsBound(usage, sess.last_input_bound);
    const actual = charge(model, usage, sess.last_reserve, retainReserve);
    this._bookChatCharge(sess, actual, actual === 0 || completedDay === sess.day ? sess.day : null);
    return actual;
  }

  settle(sid, usage, admissionId, result, model, retainReserve = false, completedDay, unknownBillingUntil) {
    const now = this.now();
    const sess = this._pendingChat(sid, admissionId, now);
    if (!sess) return this._finalizeExpiredHold(`chat:${sid}`, admissionId, usage, model, retainReserve, completedDay);
    const actual = this._finishChatSpend(sess, usage, model, retainReserve, completedDay, now, unknownBillingUntil);
    this.sql.exec(
      "UPDATE sessions SET last_reserve=0, last_expires_at=NULL, last_input_bound=NULL, last_result=? WHERE sid=?",
      JSON.stringify(result), sid
    );
    return { ok: true, actualCents: actual };
  }

  // A lost settlement acknowledgment can reach this fallback after commit.
  // Only an admission still pending in the replay slot can change its state.
  fail(sid, usage, admissionId, personaId, model, retainReserve = false, completedDay, unknownBillingUntil) {
    const now = this.now();
    const sess = this._pendingChat(sid, admissionId, now);
    if (!sess) {
      const correction = this._finalizeExpiredHold(`chat:${sid}`, admissionId, usage, model, retainReserve, completedDay);
      return correction.replay ? { ok: true } : correction;
    }

    const actual = this._finishChatSpend(sess, usage, model, retainReserve, completedDay, now, unknownBillingUntil);
    this.sql.exec(
      "UPDATE sessions SET turns = MAX(0, turns - 1), last_reserve=0, " +
        "last_turn_id=NULL, last_admission_id=NULL, last_pool=NULL, last_expires_at=NULL, last_input_bound=NULL WHERE sid=?",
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
  claimAssessmentRequest(sid, maxRequests, requestId) {
    const today = this._today();
    if (typeof sid !== "string" || !sid || !Number.isInteger(maxRequests) || maxRequests < 1) {
      return { ok: false, reason: "validation_error" };
    }
    if (requestId) {
      const receipt = this._one("SELECT state FROM tour_feedback_requests WHERE id=?", requestId);
      if (receipt) return { ok: false, reason: "duplicate", receipt };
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
    if (requestId) this.sql.exec("INSERT INTO tour_feedback_requests VALUES (?, 'pending')", requestId);
    return { ok: true, count: next, remaining: Math.max(0, maxRequests - next) };
  }

  finishTourAssessment(requestId, state) {
    if (state === null) {
      this.sql.exec("DELETE FROM tour_feedback_requests WHERE id=? AND state='pending'", requestId);
    } else {
      this.sql.exec("UPDATE tour_feedback_requests SET state=? WHERE id=? AND state='pending'", state, requestId);
    }
    return { ok: true };
  }

  reserveOneShot(id, opts) {
    const now = this.now();
    const today = now.toISOString().slice(0, 10);
    this.sweepExpired(now);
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
      if (existing.day === today && existing.pool === pool && existing.reserve_cents === reserveCents && existing.input_bound === (opts.inputBound ?? null)) {
        return { ok: true, replay: true };
      }
      return { ok: false, reason: "duplicate" };
    }
    const settled = this._one(`SELECT id FROM one_shot_settlements WHERE id=?
      UNION ALL SELECT id FROM expired_holds WHERE scope='one-shot' AND id=?`, id, id);
    if (settled) return { ok: false, reason: "duplicate" };
    const gate = this._reservationGate(today, opts);
    if (!gate.ok) return gate;
    this.sql.exec(
      "INSERT INTO one_shot_reservations (id,day,pool,reserve_cents,expires_at,input_bound) VALUES (?,?,?,?,?,?)",
      id, today, pool, reserveCents, now.valueOf() + HOLD_TTL_MS, opts.inputBound ?? null
    );
    return { ok: true };
  }

  settleOneShot(id, usage, retainReserve = false, model, completedDay) {
    const now = this.now();
    const today = now.toISOString().slice(0, 10);
    this.sweepExpired(now);
    this._rollover(today);
    if (typeof retainReserve !== "boolean") {
      return { ok: false, reason: "validation_error" };
    }
    const settled = this._one("SELECT actual_cents FROM one_shot_settlements WHERE id=?", id);
    if (settled) return { ok: true, replay: true, actualCents: settled.actual_cents };
    const row = this._one("SELECT * FROM one_shot_reservations WHERE id=?", id);
    if (!row) return this._finalizeExpiredHold("one-shot", id, usage, model, retainReserve, completedDay);
    warnIfPromptExceedsBound(usage, row.input_bound);
    const actual = charge(model, usage, row.reserve_cents, retainReserve);
    this.sql.exec(
      "INSERT INTO one_shot_settlements (id,day,pool,reserve_cents,actual_cents,completed_day) " +
        "VALUES (?,?,?,?,?,?)",
      row.id,
      today,
      row.pool,
      row.reserve_cents,
      actual,
      actual === 0 || completedDay === row.day ? row.day : null,
    );
    return { ok: true, actualCents: actual };
  }
}
