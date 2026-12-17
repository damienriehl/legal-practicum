import assert from "node:assert/strict";
import { test } from "node:test";
import { centsForUsage, hostedInputTokenUpperBound, worstCaseReserveCents } from "../src/cost.js";

test("Sonnet 5.5 prices one million input and 100,000 output tokens at 300 cents", () => {
  assert.equal(centsForUsage("claude-sonnet-5-5", { input_tokens: 1_000_000, output_tokens: 100_000 }), 300);
});

test("Haiku 5.5 prices an 80,000-token prompt with 20,000 output at 2 cents", () => {
  assert.equal(centsForUsage("claude-haiku-5-5", { input_tokens: 80_000, output_tokens: 20_000 }), 2);
});

test("Haiku 5.5 prices the entire request at the higher tier above 100,000 prompt tokens", () => {
  const usage = {
    input_tokens: 60_000, cache_read_input_tokens: 20_000, cache_creation_input_tokens: 20_000,
    output_tokens: 20_000,
  };
  assert.equal(centsForUsage("claude-haiku-5-5", usage), 2);
  for (const field of ["input_tokens", "cache_read_input_tokens", "cache_creation_input_tokens"]) {
    assert.equal(centsForUsage("claude-haiku-5-5", { ...usage, [field]: usage[field] + 1 }), 10);
  }
  assert.equal(worstCaseReserveCents("claude-haiku-5-5", 100_000, 20_000), 3);
  assert.equal(worstCaseReserveCents("claude-haiku-5-5", 100_001, 20_000), 12);
});

test("Haiku 4.5 pinned and alias rates agree, and no unknown model is priced", () => {
  const usage = { input_tokens: 1_000_000, output_tokens: 1_000_000 };
  assert.equal(centsForUsage("claude-haiku-4-5-20251001", usage), 600);
  assert.throws(() => centsForUsage("unpriced", usage), RangeError);
  assert.throws(() => worstCaseReserveCents("constructor", 100, 100), RangeError);
});

test("input estimate covers serialized UTF-8, tokenizer margin, and provider framing", () => {
  const messages = [{ role: "user", content: "\u0800".repeat(24_000) }];
  const system = "Server prompt";
  const bytes = new TextEncoder().encode(JSON.stringify({ system, messages })).length;
  assert.equal(hostedInputTokenUpperBound(system, messages), Math.ceil(bytes * 1.3) + 64);
});
