const ANTHROPIC_PREFIX = ["sk", "ant", ""].join("-");
const ANTHROPIC_KEY = new RegExp(ANTHROPIC_PREFIX + "[A-Za-z0-9_-]{20,}", "g");
const UNFINISHED_ANTHROPIC_KEY = new RegExp(ANTHROPIC_PREFIX + "[A-Za-z0-9_-]*$");

export function scrubModelText(text, hostedSecret) {
  const scrubbed = hostedSecret ? text.replaceAll(hostedSecret, "[redacted]") : text;
  return scrubbed.replace(ANTHROPIC_KEY, "[redacted]");
}

// Hold a possible credential across SSE event boundaries before sending any of it.
export function modelTextFilter(hostedSecret) {
  let pending = "";
  return {
    push(text) {
      const combined = pending + text;
      const scrubbed = scrubModelText(combined, hostedSecret);
      let keep = scrubbed.match(UNFINISHED_ANTHROPIC_KEY)?.[0].length ?? 0;
      for (const prefix of [ANTHROPIC_PREFIX, hostedSecret]) {
        if (!prefix) continue;
        for (let size = Math.min(prefix.length - 1, scrubbed.length); size > keep; size--) {
          if (scrubbed.endsWith(prefix.slice(0, size))) {
            keep = size;
            break;
          }
        }
      }
      pending = keep > 0 ? scrubbed.slice(-keep) : "";
      return scrubbed.slice(0, scrubbed.length - keep);
    },
    flush() {
      const text = scrubModelText(pending, hostedSecret);
      pending = "";
      return text;
    },
  };
}

// Scrub the serialized scorecard too: parsing model JSON may have decoded
// escape sequences that hid credential-shaped text from the first pass.
export function modelJson(payload, env) {
  return new Response(scrubModelText(JSON.stringify(payload), env.ANTHROPIC_API_KEY), {
    headers: { "content-type": "application/json" },
  });
}
