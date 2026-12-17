# Worker / LLM Implementation Facts

## 1. Hosted models and prices

The signed tour uses `claude-haiku-5-5` for interviews and debriefs and
`claude-sonnet-5-5` for feedback. The visitor's own key uses the configured BYOK
allowlist and default. Rates below are cents per million tokens, with five-minute
cache writes.

| Model | Input | Output | Cache read | Cache write |
|---|---:|---:|---:|---:|
| Haiku 4.5 alias and pinned 20251001 | 100 | 500 | 10 | 125 |
| Haiku 5.5, prompt at most 100,000 tokens | 10 | 50 | 1 | 12.5 |
| Haiku 5.5, prompt over 100,000 tokens | 50 | 250 | 5 | 62.5 |
| Sonnet 5.5 | 200 | 1000 | 10 | 250 |

Haiku 5.5 adds uncached input, cache reads, and cache writes to choose a tier
for the entire request. Thinking counts in `output_tokens` and shares the
`max_tokens` limit with visible output. An unpriced model fails closed.

## 2. Prompt caching

The interview sends a byte-stable shared system block first and the
persona-specific material second. A conversation breakpoint rides on the latest
message. Haiku 4.5 requires 4096 tokens for a cacheable prefix. Haiku 5.5 and
Sonnet 5.5 require 512. Interview tests check that the breakpoint is sent and
that a nonzero `usage.cache_read_input_tokens` reaches the caller on a repeat turn.
A live cache hit requires a provider-backed check.

## 3. Hosted spend

A single SQLite Durable Object admits calls against each pool's configured cap
and the 500-cent combined UTC-day cap, counting settled spend and reservations.
Zero disables a pool. Invalid configuration fails closed. Reservations assume
all input is cache creation at the most expensive applicable tier and that
the full output budget is used. The input bound counts every byte of the exact
serialized UTF-8 request as a token and adds 64 tokens for provider framing.
Each hosted POST requires a current-day reservation. Unresolved reservations
count against the next day at rollover. Settlement rounds complete reported cost
up to cents. A confirmed provider rejection releases the reservation. If usage
is missing or incomplete, the Worker retains the reserved amount. BYOK bypasses
spending only.

## 4. Streaming and response handling

Anthropic uses raw `fetch`. The newer models default to adaptive thinking. The
Haiku 5.5 interview uses low effort. Requests omit manual thinking, sampling
overrides, assistant prefill, forced tool choice, and server-side fallbacks.
Evaluators use prompt-defined JSON and validate the result on the Worker.
The stream skips non-text blocks, reads usage and refusal at termination, and
releases text only after a successful newer-model response.

## 5. Credential handling

All provider requests run through the Worker, which supplies the provider
authorization header. The tour's credential is a Worker secret. Use the
production enablement runbook to provision it.

## 6. Error handling

A model refusal returns a plain message and settles actual reported usage.
Hosted interviews and feedback reserve one provider attempt. Debrief reserves
for its bounded transport retry and independently reserves any truncation retry.
BYOK retains the provider retry rules. The Worker logs request metadata and
keeps the hosted credential in the provider authorization header.
