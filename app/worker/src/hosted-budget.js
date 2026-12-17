import { worstCaseReserveCents } from "./cost.js";
import { errorEnvelope } from "./errors.js";
import { TOUR_SESSION_EXPIRED, utcDay } from "./session.js";

function readCap(value) {
  if (typeof value !== "string" || !/^\d+$/.test(value)) return null;
  const cents = Number(value);
  return Number.isSafeInteger(cents) ? cents : null;
}

export function hostedCaps(env) {
  const capPublicCents = readCap(env.PUBLIC_BUDGET_CENTS);
  const capDemoCents = readCap(env.DEMO_RESERVE_CENTS);
  if (capPublicCents === null || capDemoCents === null) return null;
  return { capPublicCents, capDemoCents };
}

export function hostedLimitResponse(resetAt) {
  return errorEnvelope("cap_exceeded", "The demo's daily limit has been reached.", 429, {
    reset_at: resetAt,
  });
}

function isBudgetTransitionResult(result) {
  if (result === null || typeof result !== "object" || Array.isArray(result)) {
    return false;
  }
  if (result.ok === true) return true;
  return result.ok === false && typeof result.reason === "string" && result.reason.length > 0;
}

export async function reconcileBudgetTransition(transition) {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const result = await transition();
      if (isBudgetTransitionResult(result)) return result;
    } catch {
      // A transition can commit before its RPC acknowledgment is lost. Replay
      // the same idempotent operation once to confirm its durable result.
    }
  }
  return null;
}

export async function completeBudgetedOneShot({
  budget,
  reservationId,
  pool,
  caps,
  model,
  inputTokens,
  maxTokens,
  hostedDay,
  complete,
}) {
  const reserveCents = Math.max(
    1,
    worstCaseReserveCents(model, inputTokens, maxTokens),
  );
  const reservation = {
    pool,
    capPublicCents: caps.capPublicCents,
    capDemoCents: caps.capDemoCents,
    hostedDay,
    reserveCents,
  };
  let reserveUnconfirmed = false;
  const reserved = await reconcileBudgetTransition(async () => {
    try {
      const result = await budget.reserveOneShot(reservationId, reservation);
      if (!isBudgetTransitionResult(result)) reserveUnconfirmed = true;
      return result;
    } catch (error) {
      reserveUnconfirmed = true;
      throw error;
    }
  });
  if (!reserved?.ok) {
    if (reserveUnconfirmed && (!reserved || reserved.reason === TOUR_SESSION_EXPIRED.code)) {
      // No POST started. Release the hold if an earlier reserve committed.
      await reconcileBudgetTransition(() => budget.settleOneShot(reservationId, null));
    }
    if (reserved?.reason === TOUR_SESSION_EXPIRED.code) return { ok: false, kind: TOUR_SESSION_EXPIRED.code };
    return reserved?.reason === "cap_exceeded"
      ? { ok: false, kind: "cap", resetAt: reserved.resetAt }
      : { ok: false, kind: "upstream" };
  }

  let completion;
  let retain = false;
  if (hostedDay && hostedDay !== utcDay()) {
    completion = { ok: false, kind: TOUR_SESSION_EXPIRED.code };
  } else {
    try {
      completion = await complete();
      retain = !!completion.ambiguous_attempts;
    } catch {
      completion = { ok: false, kind: "upstream" };
      retain = true;
    }
  }
  const settled = await reconcileBudgetTransition(() => budget.settleOneShot(
    reservationId, completion.usage ?? null, retain, model,
  ));
  if (!settled) {
    return { ok: false, kind: "upstream", subtype: "settle_unconfirmed" };
  }
  if (!settled.ok) {
    return { ok: false, kind: "upstream" };
  }
  return completion;
}
