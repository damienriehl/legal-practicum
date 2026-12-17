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
  const rates = ratesFor(model, inputTokens);
  // All input could create a new cache entry, and max_tokens also bounds thinking.
  return Math.ceil((inputTokens * rates.cacheWrite + maxTokens * rates.output) / 1_000_000);
}

export function hostedInputTokenUpperBound(system, messages) {
  // Serialized UTF-8 counts even token-dense Unicode at one token per byte.
  // Add 30% margin for the newer tokenizer and 64 tokens of provider framing.
  // Chat supplies the exact on-wire system and message blocks, including caching.
  const bytes = new TextEncoder().encode(JSON.stringify({ system, messages })).length;
  return Math.ceil(bytes * 1.3) + 64;
}
