// Budget cost math — pure cents calc incl. all cache token types.
import { test } from "node:test";
import assert from "node:assert/strict";
import { centsForUsage, worstCaseReserveCents } from "../src/cost.js";

test("plain input+output priced and rounded up", () => {
  // 1,000,000 input @100 + 1,000,000 output @500 = 600 cents exactly.
  assert.equal(centsForUsage("claude-haiku-4-5", { input_tokens: 1_000_000, output_tokens: 1_000_000 }), 600);
  // Sub-cent usage rounds UP to 1 cent (never under-bill).
  assert.equal(centsForUsage("claude-haiku-4-5", { input_tokens: 1 }), 1);
  assert.equal(centsForUsage("claude-haiku-4-5", {}), 0);
});

test("cache_creation billed at 125 and cache_read at 10 cents/MTok", () => {
  // Only cache write: 1,000,000 @125 = 125 cents.
  assert.equal(centsForUsage("claude-haiku-4-5", { cache_creation_input_tokens: 1_000_000 }), 125);
  // Only cache read: 1,000,000 @10 = 10 cents.
  assert.equal(centsForUsage("claude-haiku-4-5", { cache_read_input_tokens: 1_000_000 }), 10);
  // Mixed: 500k in(50) + 300 out(0.15) + 400k cwrite(50) + 2M cread(20) = 120.15 -> ceil 121.
  const cents = centsForUsage("claude-haiku-4-5", {
    input_tokens: 500_000,
    output_tokens: 300,
    cache_creation_input_tokens: 400_000,
    cache_read_input_tokens: 2_000_000,
  });
  assert.equal(cents, 121);
});

test("a cached interview turn is far cheaper than an uncached one", () => {
  // Scaled so cent-rounding doesn't collapse the two; a 5100-token prefix served
  // from cache (@10) instead of full input (@100) is the ~10x saving.
  const uncached = centsForUsage("claude-haiku-4-5", { input_tokens: 520_000, output_tokens: 25_000 });
  const cached = centsForUsage("claude-haiku-4-5", { input_tokens: 9_000, output_tokens: 25_000, cache_read_input_tokens: 510_000 });
  assert.ok(cached < uncached, "cache_read should reduce cost");
});

test("worst-case reserve assumes cache creation + full output", () => {
  // 5000 input @125 + 300 output @500 = 0.625 + 0.15 = 0.775 cents -> ceil 1.
  assert.equal(worstCaseReserveCents("claude-haiku-4-5", 5000, 300), 1);
  // Bigger: 50,000 input @125 + 1500 out @500 = 6.25 + 0.75 = 7.
  assert.equal(worstCaseReserveCents("claude-haiku-4-5", 50_000, 1500), 7);
});

test("Haiku always reserves the higher tier while billing follows reported usage", () => {
  assert.equal(worstCaseReserveCents("claude-haiku-5-5", 40_000, 300), 3);
  assert.equal(worstCaseReserveCents("claude-haiku-5-5", 100_000, 300), 7);
  assert.equal(worstCaseReserveCents("claude-haiku-5-5", 100_001, 300), 7);
  assert.equal(centsForUsage("claude-haiku-5-5", {
    input_tokens: 0, cache_creation_input_tokens: 40_000, output_tokens: 300,
  }), 1);
});
