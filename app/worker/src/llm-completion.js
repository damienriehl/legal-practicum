import { hostedInputTokenUpperBound } from "./cost.js";
import { completeBudgetedOneShot } from "./hosted-budget.js";
import { buildRequest as buildAnthropicRequest } from "./providers/anthropic.js";
import { waitForProviderRetry } from "./providers/common.js";
import { getProvider } from "./providers/registry.js";

// One upstream completion via the resolved provider adapter.
export async function callUpstream(up, {
  system,
  messages,
  maxTokens,
  jsonMode,
  thinkingBudget,
  providerMaxAttempts,
  request,
}) {
  const provider = getProvider(up.provider);
  const result = await provider.complete({
    system, messages, maxTokens, thinkingBudget,
    providerCfg: { apiKey: up.apiKey, model: up.model, jsonMode: !!jsonMode },
    providerMaxAttempts, request, hosted: !up.skipBudget,
  });
  if (result.stop_reason === "refusal") return { ...result, ok: false, kind: "refusal" };
  return result;
}

export function buildHostedEvaluationRequest(providerCfg, prompt, maxTokens) {
  const request = buildAnthropicRequest({
    system: null, messages: [{ role: "user", content: prompt }], maxTokens, providerCfg,
  });
  request.body = JSON.stringify(request.body);
  return request;
}

export async function completeEvaluation(stub, session, up, prompt, maxTokens, jsonMode, providerMaxAttempts) {
  const messages = [{ role: "user", content: prompt }];
  const opts = {
    system: null, messages, maxTokens, jsonMode, providerMaxAttempts,
    thinkingBudget: up.provider === "google" ? 0 : undefined,
  };
  if (up.skipBudget) return callUpstream(up, opts);

  const request = buildHostedEvaluationRequest(up, prompt, maxTokens);
  const inputTokens = hostedInputTokenUpperBound(request.body);
  for (let attempt = 1; ; attempt++) {
    const result = await completeBudgetedOneShot({
      budget: stub, reservationId: crypto.randomUUID(), pool: session.p, caps: up.caps,
      model: up.model, inputTokens, maxTokens, hostedDay: session.d,
      complete: () => callUpstream(up, { ...opts, request, providerMaxAttempts: 1 }),
    });
    const retryable = result.kind === "upstream" && !result.subtype &&
      (result.status === 429 || result.status >= 500 || (!result.status && result.ambiguous_attempts));
    if (!retryable || attempt >= providerMaxAttempts) return result;
    await waitForProviderRetry(result.status, result.retryAfter);
  }
}
