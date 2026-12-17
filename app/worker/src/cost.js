// Anthropic prices in cents per million tokens, using the five-minute cache write rate.
const HAIKU_45 = { input: 100, output: 500, cacheRead: 10, cacheWrite: 125 };
const HAIKU_55_LONG = { input: 50, output: 250, cacheRead: 5, cacheWrite: 62.5 };
const PRICES = new Map([
  ["claude-haiku-4-5", HAIKU_45],
  ["claude-haiku-4-5-20251001", HAIKU_45],
  ["claude-haiku-5-5", { input: 10, output: 50, cacheRead: 1, cacheWrite: 12.5 }],
  ["claude-sonnet-5-5", { input: 200, output: 1000, cacheRead: 10, cacheWrite: 250 }],
]);

export function hasHostedPrice(model) {
  return PRICES.has(model);
}

function ratesFor(model, promptTokens) {
  if (model === "claude-haiku-5-5" && promptTokens > 100_000) return HAIKU_55_LONG;
  const rates = PRICES.get(model);
  if (!rates) throw new RangeError("Hosted model has no price.");
  return rates;
}

// Provider token counts are nonnegative integers. Missing or malformed fields
// cannot credit or poison a pool.
export function normalizeTokenCount(value) {
  return Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

export function centsForUsage(model, usage) {
  const u = usage || {};
  const input = normalizeTokenCount(u.input_tokens);
  const output = normalizeTokenCount(u.output_tokens);
  const cacheWrite = normalizeTokenCount(u.cache_creation_input_tokens);
  const cacheRead = normalizeTokenCount(u.cache_read_input_tokens);
  const rates = ratesFor(model, input + cacheWrite + cacheRead);
  // Anthropic already includes thinking in output_tokens. It reports cached
  // inputs separately from input_tokens.
  return Math.ceil((
    input * rates.input + output * rates.output +
    cacheWrite * rates.cacheWrite + cacheRead * rates.cacheRead
  ) / 1_000_000);
}

export function worstCaseReserveCents(model, inputTokens, maxTokens) {
  const rates = model === "claude-haiku-5-5" && inputTokens > 90_000
    ? HAIKU_55_LONG : ratesFor(model, inputTokens);
  // All input could create a new cache entry, and max_tokens also bounds thinking.
  return Math.ceil((inputTokens * rates.cacheWrite + maxTokens * rates.output) / 1_000_000);
}

export function hostedInputTokenUpperBound(serializedRequest) {
  // Count every serialized UTF-8 byte as a token, plus provider framing.
  return new TextEncoder().encode(serializedRequest).length + 64;
}

export function hasCompleteHostedUsage(usage) {
  if (!usage) return false;
  const valid = (value) => Number.isSafeInteger(value) && value >= 0;
  return valid(usage.input_tokens) && valid(usage.output_tokens) &&
    [usage.cache_creation_input_tokens, usage.cache_read_input_tokens].every(
      (value) => value == null || valid(value),
    );
}

export function warnIfPromptExceedsBound(usage, inputBound) {
  if (inputBound == null || !usage) return;
  const promptTokens = normalizeTokenCount(usage.input_tokens) +
    normalizeTokenCount(usage.cache_read_input_tokens) +
    normalizeTokenCount(usage.cache_creation_input_tokens);
  if (promptTokens > inputBound) console.warn("hosted_prompt_bound_exceeded");
}
