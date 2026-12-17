// budget.js — BudgetCounter, the single global SQLite Durable Object. All logic
// lives in budget-core.js (node-testable behind a SQL adapter); this class is
// the thin DO shell: schema init once via blockConcurrencyWhile, then every RPC
// method delegates to the core synchronously (the DO's single-threaded model is
// the atomicity guarantee — no await between a core method's reads and writes).
//
// One global instance, routed by constant name: env.BUDGET.getByName("global-v1").
// A single daily cap requires a single authority; state persists to SQLite so a
// reschedule loses nothing. See budget-core.js for the accounting model (incl.
// the BYOK skipBudget path: money skipped, every other cap still enforced).

import { DurableObject } from "cloudflare:workers";
import { BudgetCore } from "./budget-core.js";

export class BudgetCounter extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.core = new BudgetCore(ctx.storage.sql);
    ctx.blockConcurrencyWhile(async () => {
      // Admission schedules alarms durably. Existing holds need a new alarm
      // here only when a schema upgrade supplies their expiry timestamps.
      if (ctx.storage.transactionSync(() => this.core.initSchema())) await this._scheduleHoldExpiry();
    });
  }

  async _scheduleHoldExpiry() {
    const expiresAt = this.core.nextHoldExpiry();
    if (expiresAt === null) return;
    try {
      await this.ctx.storage.setAlarm(expiresAt);
    } catch {
      // State may have moved while the write was outstanding. Retry for the
      // earliest hold still present, and fail admission if it stays unscheduled.
      const next = this.core.nextHoldExpiry();
      if (next !== null) await this.ctx.storage.setAlarm(next);
    }
  }

  async alarm() {
    this.ctx.storage.transactionSync(() => this.core.sweepExpired());
    await this._scheduleHoldExpiry();
  }

  _sweepThen(action) {
    return this.ctx.storage.transactionSync(() => {
      this.core.sweepExpired();
      return action();
    });
  }

  mint(ipHash, opts) {
    return this._sweepThen(() => this.core.mint(ipHash, opts));
  }

  hostedAvailability(options) {
    return this.core.hostedAvailability(options);
  }

  async preflight(sid, opts) {
    const result = this.ctx.storage.transactionSync(() => this.core.preflight(sid, opts));
    if (result.ok && !result.replay && !opts.skipBudget) await this._scheduleHoldExpiry();
    return result;
  }

  settle(sid, usage, admissionId, result, model, retainReserve, completedDay, unknownBillingUntil) {
    return this.ctx.storage.transactionSync(() => this.core.settle(
      sid, usage, admissionId, result, model, retainReserve, completedDay, unknownBillingUntil,
    ));
  }

  fail(sid, usage, admissionId, personaId, model, retainReserve, completedDay, unknownBillingUntil) {
    return this.ctx.storage.transactionSync(() => this.core.fail(
      sid, usage, admissionId, personaId, model, retainReserve, completedDay, unknownBillingUntil,
    ));
  }

  committedTurnsForPersona(sid, personaId) {
    return this._sweepThen(() => this.core.committedTurnsForPersona(sid, personaId));
  }

  claimAssessmentRequest(sid, maxRequests, requestId) {
    return this._sweepThen(() => this.core.claimAssessmentRequest(sid, maxRequests, requestId));
  }

  finishTourAssessment(requestId, state) {
    return this.ctx.storage.transactionSync(() => this.core.finishTourAssessment(requestId, state));
  }

  async reserveOneShot(id, opts) {
    const result = this.ctx.storage.transactionSync(() => this.core.reserveOneShot(id, opts));
    if (result.ok) await this._scheduleHoldExpiry();
    return result;
  }

  settleOneShot(id, usage, retainReserve, model, completedDay) {
    return this.ctx.storage.transactionSync(() => this.core.settleOneShot(id, usage, retainReserve, model, completedDay));
  }
}
