import { worstCaseReserveCents } from "./cost.js";
import { errorEnvelope } from "./errors.js";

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

async function reconcileBudgetTransition(transition) {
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
  providerMaxAttempts,
  complete,
}) {
  const perCallReserveCents = Math.max(
    1,
    worstCaseReserveCents(model, inputTokens, maxTokens),
  );
  const reservation = {
    pool,
    capPublicCents: caps.capPublicCents,
    capDemoCents: caps.capDemoCents,
    // A fetch rejection can occur after the provider accepted and billed the
    // POST. Reserve every allowed provider request, then retain one per-call
    // worst case for each response whose usage was lost.
    reserveCents: perCallReserveCents * providerMaxAttempts,
  };
  const reserved = await reconcileBudgetTransition(
    () => budget.reserveOneShot(reservationId, reservation),
  );
  if (!reserved?.ok) {
    return reserved?.reason === "cap_exceeded"
      ? { ok: false, kind: "cap", resetAt: reserved.resetAt }
      : { ok: false, kind: "upstream" };
  }

  let completion;
  try {
    completion = await complete();
  } catch {
    completion = { ok: false, kind: "upstream" };
  }

  const settled = await reconcileBudgetTransition(
    () => budget.settleOneShot(
      reservationId,
      completion.usage ?? null,
      Math.min(completion.ambiguous_attempts || 0, providerMaxAttempts) * perCallReserveCents,
      model,
    ),
  );
  if (!settled) {
    return { ok: false, kind: "upstream", subtype: "settle_unconfirmed" };
  }
  if (!settled.ok) {
    return { ok: false, kind: "upstream" };
  }
  return completion;
}
