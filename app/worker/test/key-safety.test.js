import assert from "node:assert/strict";
import { test } from "node:test";
import bundle from "../personas/personas.generated.json" with { type: "json" };
import { BudgetCounter, durableObject, worker } from "./coverage-runtime-helper.mjs";

const PREFIX = ["sk", "ant", ""].join("-");
const SHAPE = new RegExp(PREFIX + "[A-Za-z0-9_-]{20,}");
const HOSTED = PREFIX + "api03-" + "H".repeat(36);
const OTHER = PREFIX + "api03-" + "B".repeat(36);
const ORIGIN = "https://review.example.test";
const [personaId, persona] = Object.entries(bundle.personas).find(([, entry]) => bundle.rubrics[entry.matter_id]);
const message = [{ role: "user", content: "Tell me what happened." }];

function checkClean(value, label) {
  // Report only the label, even if this assertion catches a leak.
  assert.ok(!value.includes(HOSTED) && !SHAPE.test(value), `Credential exposed in ${label}`);
}

test("key-safety assertion catches both configured and other Anthropic key shapes", () => {
  for (const canary of [HOSTED, OTHER]) {
    assert.throws(() => checkClean("prefix " + canary, "canary"), /Credential exposed in canary/);
  }
});

test("Worker endpoints, refusals, upstream failures, streaming and logs keep credentials server-side", async (t) => {
  const budget = await durableObject(BudgetCounter);
  t.after(budget.close);
  const env = {
    ALLOWED_ORIGINS: ORIGIN, SESSION_SIGNING_KEY: "synthetic-signing-secret",
    TURNSTILE_ENABLED: "false", ANTHROPIC_API_KEY: HOSTED,
    HOSTED_INTERVIEW_MODEL: "claude-haiku-5-5", HOSTED_DEBRIEF_MODEL: "claude-haiku-5-5",
    HOSTED_FEEDBACK_MODEL: "claude-sonnet-5-5", PUBLIC_BUDGET_CENTS: "500", DEMO_RESERVE_CENTS: "300",
    BUDGET: { getByName: () => budget.object },
  };
  const logs = [];
  for (const level of ["log", "info", "warn", "error", "debug"]) {
    t.mock.method(console, level, (...args) => logs.push(args.map(String).join(" ")));
  }
  let upstreamMode = "refusal";
  let sentCredentialOnlyInHeader = true;
  const transport = t.mock.method(globalThis, "fetch", async (_url, opts) => {
    sentCredentialOnlyInHeader &&= opts.headers["x-api-key"] === HOSTED && !opts.body.includes(HOSTED);
    if (upstreamMode === "reject") {
      return new Response(HOSTED, { status: 401, headers: { "x-upstream-private": OTHER } });
    }
    if (upstreamMode === "stream") {
      const frame = (data) => "data: " + JSON.stringify(data) + "\n\n";
      return new Response(
        frame({ type: "message_start", message: { usage: { input_tokens: 100 } } }) +
        frame({ type: "content_block_start", content_block: { type: "thinking", thinking: "" } }) +
        frame({ type: "content_block_delta", delta: { type: "text_delta", text: "Reply " + OTHER.slice(0, 5) } }) +
        frame({ type: "content_block_delta", delta: { type: "text_delta", text: OTHER.slice(5) } }) +
        frame({ type: "message_delta", delta: { stop_reason: "end_turn" }, usage: { output_tokens: 20 } }) +
        frame({ type: "message_stop" }),
      );
    }
    return Response.json({
      stop_reason: upstreamMode === "refusal" ? "refusal" : "end_turn",
      content: [{ type: "thinking", thinking: "" }, { type: "text", text: HOSTED + " " + OTHER }],
      usage: { input_tokens: 100, output_tokens: 20, cache_read_input_tokens: HOSTED },
    }, { headers: { "x-upstream-private": HOSTED } });
  });
  async function request(path, { method = "GET", body, headers = {} } = {}) {
    const response = await worker.fetch(new Request("https://worker.example.test" + path, {
      method, headers: { Origin: ORIGIN, ...headers },
      body: body ? JSON.stringify(body) : undefined,
    }), env, {});
    const text = await response.text();
    checkClean(text, path + " body");
    for (const [name, value] of response.headers) {
      checkClean(name, path + " header name");
      checkClean(value, path + " header value");
    }
    return { status: response.status, text };
  }

  const minted = await request("/v1/session?tour=1");
  assert.equal(minted.status, 200);
  const { session_token, sid } = JSON.parse(minted.text);
  const input = {
    session_token, persona_id: personaId, matter_id: persona.matter_id,
    messages: message, transcript: message, deliverable_text: "Synthetic evidence.",
  };
  for (let turn = 0; turn < 6; turn++) {
    const turnId = `completed-${turn}`;
    budget.object.preflight(sid, { pool: "public", personaId, turnId, maxTurns: 20, skipBudget: true });
    budget.object.settle(sid, null, turnId, { reply: "Earlier answer" });
  }
  for (const path of ["/v1/chat", "/v1/debrief", "/v1/critique", "/v1/memo-assessment"]) {
    upstreamMode = "refusal";
    const refused = await request(path, { method: "POST", body: input });
    assert.equal(refused.status, 422, path);
    assert.equal(JSON.parse(refused.text).error.code, "model_refusal");
    upstreamMode = "reject";
    assert.equal((await request(path, { method: "POST", body: input })).status, 503);
  }
  upstreamMode = "reply";
  const jsonReply = await request("/v1/chat", { method: "POST", body: input });
  const reply = JSON.parse(jsonReply.text);
  assert.equal(reply.reply, "[redacted] [redacted]");
  assert.equal(reply.usage.cache_read_input_tokens, 0);
  env.STREAMING = "true";
  upstreamMode = "stream";
  const streamReply = await request("/v1/chat", { method: "POST", body: input });
  assert.match(streamReply.text, /event: done/);
  assert.match(streamReply.text, /Reply \[redacted\]/);
  assert.equal((await request("/v1/chat", {
    method: "OPTIONS", headers: { "Access-Control-Request-Method": "POST" },
  })).status, 204);
  await request("/edit");
  await request("/edit/v1/assessment");
  assert.equal((await request("/missing")).status, 404);
  env.BUDGET = { getByName() { throw new Error(HOSTED + " " + OTHER); } };
  assert.equal((await request("/v1/session")).status, 500);

  assert.equal(transport.mock.callCount(), 10);
  assert.ok(sentCredentialOnlyInHeader, "credential should be sent only in the provider auth header");
  assert.ok(logs.length > 0);
  for (const line of logs) checkClean(line, "Worker log");
});
