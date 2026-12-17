// providers/anthropic.js — Anthropic Messages API adapter (non-streaming).
//
// The ONLY provider with prompt caching: when `system` is a {prefix, tail} pair
// (a chat turn), the prefix (Segment A, ≥4096 tokens, byte-stable) is sent as the
// first system block with cache_control ephemeral so it caches once and reuses
// across every persona/session, and a second cache_control breakpoint rides the
// last message (the conversation-history breakpoint). Evaluator calls pass
// system=null + the whole prompt as one user message — no caching (they vary).
//
// Evaluators use prompt-defined JSON and server-side validation. They send no
// tools, sampling overrides, manual thinking budget, or assistant prefill.

import { completeWithRetry, normalizeStopReason } from "./common.js";

const URL_ = "https://api.anthropic.com/v1/messages";
export function usesAdaptiveThinking(model) {
  return model === "claude-haiku-5-5" || model === "claude-sonnet-5-5";
}

const VERSION = "2023-06-01";
const EPHEMERAL = { type: "ephemeral" };

function systemBlocks(system) {
  if (system == null) return undefined;
  if (typeof system === "string") return [{ type: "text", text: system }];
  return [
    { type: "text", text: system.prefix + "\n\n", cache_control: EPHEMERAL },
    { type: "text", text: system.tail },
  ];
}

function messagesWithBreakpoint(messages, cacheLast) {
  return messages.map((m, i) => {
    if (!cacheLast || i !== messages.length - 1) return { role: m.role, content: m.content };
    return { role: m.role, content: [{ type: "text", text: m.content, cache_control: EPHEMERAL }] };
  });
}

// Pure request builder (unit-tested): returns { url, headers, body }.
export function buildRequest({ system, messages, maxTokens, providerCfg }) {
  const chatMode = system != null && typeof system === "object";
  const body = {
    model: providerCfg.model,
    max_tokens: maxTokens,
    messages: messagesWithBreakpoint(messages, chatMode),
  };
  const sys = systemBlocks(system);
  if (sys) body.system = sys;
  if (chatMode && providerCfg.model === "claude-haiku-5-5") {
    body.output_config = { effort: "low" };
  }
  return {
    url: URL_,
    headers: { "x-api-key": providerCfg.apiKey, "anthropic-version": VERSION },
    body,
  };
}

export function buildStreamingRequest(opts) {
  const request = buildRequest(opts);
  request.body.stream = true;
  return request;
}

// Pure response parser: Anthropic usage already has the canonical shape.
export function parseResponse(data) {
  const stop_reason = normalizeStopReason(data.stop_reason);
  if (stop_reason === "refusal") return { text: "", usage: data.usage || {}, stop_reason };
  const text = (data.content || [])
    .filter((b) => b.type === "text")
    .map((b) => b.text)
    .join("");
  return {
    text,
    usage: data.usage || {},
    stop_reason,
  };
}

export function complete(opts) {
  return completeWithRetry(
    () => opts.request ?? buildRequest(opts), parseResponse, opts.providerMaxAttempts, opts.hosted,
  );
}
