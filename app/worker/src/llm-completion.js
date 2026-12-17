import { hostedInputTokenUpperBound } from "./cost.js";
import { completeBudgetedOneShot } from "./hosted-budget.js";
import { scrubModelText } from "./model-output.js";
import { getProvider } from "./providers/registry.js";

// One upstream completion via the resolved provider adapter.
export async function callUpstream(up, {
  system,
  messages,
  maxTokens,
  jsonMode,
  thinkingBudget,
  providerMaxAttempts,
  hostedSecret,
}) {
  const provider = getProvider(up.provider);
  const result = await provider.complete({
    system, messages, maxTokens, thinkingBudget,
    providerCfg: { apiKey: up.apiKey, model: up.model, jsonMode: !!jsonMode },
    providerMaxAttempts,
  });
  if (result.stop_reason === "refusal") return { ...result, ok: false, kind: "refusal" };
  if (typeof result.text === "string") result.text = scrubModelText(result.text, hostedSecret);
  return result;
}

export function completeEvaluation(env, stub, session, up, prompt, maxTokens, jsonMode, providerMaxAttempts) {
  const messages = [{ role: "user", content: prompt }];
  const complete = () => callUpstream(up, {
    system: null, messages, maxTokens, jsonMode, providerMaxAttempts,
    thinkingBudget: up.provider === "google" ? 0 : undefined,
    hostedSecret: env.ANTHROPIC_API_KEY,
  });
  if (up.skipBudget) return complete();
  return completeBudgetedOneShot({
    budget: stub, reservationId: crypto.randomUUID(), pool: session.p, caps: up.caps,
    model: up.model, inputTokens: hostedInputTokenUpperBound(null, messages),
    maxTokens, providerMaxAttempts, complete,
  });
}
