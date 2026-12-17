# Worker API — Contract v1

Authoritative request/response contract for the Sonsteng client-interview
Worker (`app/worker/`). The chat/critique UI is built against this exact
contract. **Do not deviate without versioning.** Base path: `/v1`.

- System prompt and `max_tokens` are **always server-built**; the client can
  never supply `system`, `max_tokens`, or `tools`. Client input is restricted to
  the whitelisted fields below. The one client-controlled upstream input is the
  optional **`byok`** block (below): their provider, **their** key, and a model
  restricted to a per-provider allowlist.
- **CORS:** every response — success *and* error — carries
  `Access-Control-Allow-Origin` echoing the matched allowlisted origin (plus
  `Vary: Origin`). A request from a non-allowlisted origin gets a bare `403`
  with **no** ACAO (the browser blocks it — the allowlist working).
- **Response framing.** Responses are a single JSON body except for
  `POST /v1/chat` when the deployment-only `STREAMING` flag is enabled. In
  that case the same v1 client request may receive normalized SSE for any
  supported provider. The response declares `text/event-stream` and
  `x-sonsteng-stream: 1`; clients must branch on either header. Streaming is
  disabled by default and is enabled on DEV only while provider validation is
  incomplete.

The normalized SSE event contract is provider-independent:

- `delta` carries `{ "text": "..." }`.
- `done` carries the same successful reply payload as the JSON path, after
  the provider completion marker and server-side settlement. Hosted settlement
  uses terminal accounting when valid and the full reservation when usage is unknown.
- `error` carries a Worker-owned `{ "message": "..." }`. A refusal or a completed
  answer with no visible text also includes `"code": "model_refusal"`. Transport,
  provider, and unconfirmed settlement failures emit no `done` and store no partial replay.
- If the browser disconnects from a hosted stream, the Worker keeps reading
  the provider response in the background under the same fetch deadline,
  for up to 25 seconds after disconnection. The Worker settles terminal usage
  as soon as it arrives. If usage is still unknown at the deadline, the
  Worker books the full reservation.

### Reviewer comments

#### POST /v1/reviewer-comments

Send JSON with an `Origin` in the Worker's public `ALLOWED_ORIGINS` list.
A matching preflight returns 204. Accepted origins receive CORS headers on
success and errors. Other origins receive 403 without CORS headers.

| Field | Value |
| --- | --- |
| `step` | Required step identifier from the generated tour. |
| `text` | Required comment, up to 1,000 UTF-16 code units, with at least one non-whitespace character. |
| `name` | Optional string, up to 80 UTF-16 code units. Whitespace is trimmed and a blank name is stored as absent. |
| `token` | Required fresh, single-use Turnstile response, up to 2,048 characters. The verified action must be `reviewer_comment` and the verified hostname must match the requesting origin. |
| `submissionId` | A page-generated UUID v4. Reuse it with the same step, text, and name after an ambiguous send. Older clients may omit it. |

The JSON body is limited to 16 KiB. A new post or a matching retry returns
`201 {"ok":true}`. Every attempt requires a valid Cloudflare connecting IP.
The store uses a namespaced HMAC of the IPv4 address or IPv6 /64 prefix for
both visitor limits. Incoming requests consume a short-window attempt slot
before Siteverify with a ceiling per visitor and one shared across the public
origins. Accepted comments consume a daily slot in the same SQLite transaction
that stores the comment. A matching retry with a fresh token returns success
without consuming another daily slot or creating another row.

| HTTP | Code | Condition |
| --- | --- | --- |
| 400 | `validation_error` | Invalid JSON or fields, unknown step, blank text, or submission ID reused for different content. |
| 403 | `origin_forbidden` | Missing or disallowed origin. |
| 403 | `turnstile_failed` | Missing or invalid edge IP, or missing, invalid, expired, or rejected human check. |
| 413 | `comment_too_long` | Comment exceeds 1,000 code units. |
| 413 | `name_too_long` | Name exceeds 80 code units. |
| 413 | `request_too_large` | Request exceeds the body size limit. |
| 429 | `attempt_limited` | The visitor or site short-window attempt ceiling was reached. |
| 429 | `rate_limited` | The visitor or site UTC-day ceiling was reached. |
| 503 | `comment_unavailable` | Intake configuration or storage is unavailable. |

Errors use `{"error":{"code":"…","message":"…"}}`. A rejected preflight has
an empty body. The configurable positive integer limits are
`REVIEWER_COMMENTS_ATTEMPT_WINDOW_SECONDS` (120 by default, up to 3,600),
`REVIEWER_COMMENTS_ATTEMPTS_PER_VISITOR` (40 per window),
`REVIEWER_COMMENTS_ATTEMPTS_PER_SITE` (600 per window),
`REVIEWER_COMMENTS_PER_VISITOR_DAY` (60), and
`REVIEWER_COMMENTS_PER_SITE_DAY` (300). Attempt counters expire at the window
boundary and daily visitor counters expire at midnight UTC.

#### GET /edit/reviewer-comments

Edit-scope sign-ins receive a private, non-cacheable HTML page with 50 comments
per page, newest first by creation time and ID. Use the page's Newer and Older
links to navigate. Comments are escaped, and comments beginning with `[test]`
receive a Test label. Other requests receive the editing site's standard
missing-page response. Comments are kept for one year (365 days).

### Live DEV streaming verification

`test/live-stream-smoke.mjs` verifies one real DEV turn without printing reply
text or credentials. Run it separately for `anthropic`, `openai`, and `google`.
For each provider it requires normalized SSE (`x-sonsteng-stream: 1`), one or
more `delta` events, exactly one `done`, canonical token usage, nonempty output,
and a structurally identical settled JSON replay from the same `turn_id`. It
also requires a delta to arrive in an earlier body read than `done`, so a fully
buffered SSE transcript does not count as live streaming. Provider errors,
early EOF, malformed frames, redirects, or credential reflection fail closed.
The command-line harness accepts only the approved DEV Worker origin shown
below; non-DEV and localhost origins are available only to the unit-test API.

Load a protected environment file (mode 0600) before invoking the harness:

```bash
cd app/worker
set -a
. ~/.secrets/sonsteng-stream-smoke.env
set +a
WORKER_URL=https://sonsteng-chat.damienriehl.workers.dev PROVIDER=anthropic node test/live-stream-smoke.mjs
```

The protected environment may set `API_KEY` or the selected provider's
`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, or `GOOGLE_API_KEY`; it may also set the
optional `DEMO_BYPASS_TOKEN`. Set only one applicable API-key variable. The
bypass is sent through the documented `GET /v1/session?bypass=…` contract and
is never included in harness output.

Alternatively, set `CREDENTIALS_FILE` to a regular mode-0600 JSON file, or set
`CREDENTIALS_STDIN=1` and supply the same JSON object on standard input from a
secret manager:

```json
{ "api_key": "<provider key>", "demo_bypass_token": "<optional bypass>" }
```

Do not put credentials directly in command arguments. The harness emits only a
bounded JSON receipt (provider, event/output counts, normalized usage, and
replay result); it never emits response text, session tokens, or secret values.

### Explicit assessment signer UAT preparation

`test/assessment-live-uat.mjs` prepares the one disposable formative audit used
by Packet A2. Merely importing the module or running its tests performs no
network request and creates no audit. A live audit is created only by explicitly
invoking the command. From `app/worker/`, run:

```bash
PROVIDER=google CREDENTIALS_FILE=/absolute/path/to/assessment-uat.json node test/assessment-live-uat.mjs
```

The credential file must be a regular mode-0600 JSON file in the same format as
the streaming harness, and both values are required:

```json
{ "api_key": "<provider key>", "demo_bypass_token": "<DEV bypass>" }
```

Protected standard input is also supported: set `CREDENTIALS_STDIN=1` and pipe
the same JSON object from the secret manager. This command deliberately rejects
direct API-key environment variables and never accepts credentials or memo text
in command arguments. `PROVIDER` selects `anthropic`, `openai`, or `google`; it
is not secret. The fixed evidence is fictional, non-identifying, and covers the
seven canonical memo headings. Operator-supplied evidence cannot enter the
request.

Before sending credentials, the preparer requires the exact DEV Worker target
and an approved public request origin. It uses bounded timeouts, manual redirect
handling, CORS-origin confirmation, bounded JSON bodies, and exact credential
reflection checks across response headers and bodies. The response must remain
formative-only and contain each canonical heading exactly once with its own
integer 1–7 score. Missing or duplicate headings, malformed JSON, non-formative
results, unsafe audit IDs, redirects, timeouts, HTTP failures, wrong origins, or
credential reflection fail with a bounded message that never includes the
response body.

Success prints exactly one JSON object containing only the non-secret audit ID
and its fixed Access-protected review URL:

```json
{"assessment_audit_id":"memo-assessment-…","assessment_url":"https://edit.legalpracticum.org/edit/assessments/memo-assessment-…"}
```

The preparer does not authenticate to Cloudflare Access, open the protected
page, submit an attributed override, or record human sign-off. Those remain the
supervised `damienadmin` acts documented in Packet A2.

---

## BYOK — bring your own key (provider-agnostic)

`POST /v1/chat`, `/v1/debrief`, `/v1/critique`, and `/v1/memo-assessment` MAY include:

```json
{ "byok": { "provider": "anthropic", "api_key": "sk-…", "model": "claude-haiku-4-5" } }
```

- `provider` ∈ `"anthropic"` | `"openai"` | `"google"`.
- `model` (optional) must be in that provider's **allowlist**; omitted → the
  provider's default. Defaults & allowlists are deploy config (`wrangler.jsonc`
  vars), currently:

  | provider  | default            | allowlist                                              |
  |-----------|--------------------|--------------------------------------------------------|
  | anthropic | `claude-haiku-4-5` | `claude-haiku-4-5`, `claude-haiku-4-5-20251001`, `claude-sonnet-4-5` |
  | openai    | `gpt-6-luna`       | `gpt-6-luna`, `gpt-4o-mini`, `gpt-4o`                  |
  | google    | `gemini-2.5-flash` | `gemini-2.5-flash`                                     |

- **When `byok` is present:** the Worker calls that provider with the user's
  key and **skips the hosted spend counter entirely** (their money). Everything
  else still applies: session validity, turn caps + `turn_id` dedupe, input-size
  caps, server-side persona injection, and the ≥6-turn debrief guard.
- **The key is never stored and never logged.** It exists only for the lifetime
  of the request (forwarded in the provider's auth **header** — never in a URL);
  no log line, metric, or error body contains it (enforced by a unit test that
  scans every logging call site).
- A provider 4xx on a BYOK call (bad key, unavailable model) returns a plain
  `validation_error` naming the provider + HTTP status — never in-character.
- **When `byok` is absent:** only sessions minted with the signed tour claim
  can use hosted AI, and only when the Worker secret is installed. Other keyless
  requests return `503`:

```json
{ "error": { "code": "no_hosted_key", "message": "This deployment has no hosted demo key. Add your own API key to interview the client." } }
```

- Prompt caching (Segment-A prefix + history breakpoint) applies **only** on the
  anthropic path; OpenAI/Gemini requests send the same server-built prompt
  without cache directives (any provider-side automatic caching is surfaced in
  the normalized `usage`).
- Evaluator calls (`/v1/debrief`, `/v1/critique`) request native JSON output
  where the provider supports it: OpenAI `response_format: json_object`, Gemini
  `responseMimeType: application/json`; Anthropic relies on the prompt contract.
  All providers' outputs are still schema-validated before reaching the client.

---

## GET /v1/demo-status

Send a request with an `Origin` in the public `ALLOWED_ORIGINS` list. Missing
or unmatched origins receive 403 without CORS headers.

The optional `step` query selects `interview` or `feedback` and defaults to
`feedback`. The 200 JSON body has exactly two boolean fields.

- `hosted` is true when the selected step has a priced model and hosted
  credentials, valid caps, and Turnstile verification are configured.
- `limit_reached` is true when the global daily mint ceiling is exhausted
  or the public or combined allowance cannot cover the tour admission
  reserve for the selected step's model. The calculation includes relevant
  holds and charges. When hosted mode is unavailable, this field is false.

Every status response uses `Cache-Control: no-store`. Status reads leave the
ledger unchanged. Each live request still has to fit its own reservation
when it is made.

## GET /v1/session

Mint a signed, stateless session token.

**Query:** `?bypass=<token>` (optional). A valid professor bypass selects the
`"demo"` pool. Ordinary sessions with the bypass skip the bot and mint gates.

**Query:** `?tour=1` (optional). A tour mint always requires successful Turnstile
verification and counts toward both the per-IP and global mint ceilings. The
optional `step` query selects the model validated before minting and defaults
to `feedback`. The tour claim authorizes hosted calls through the end of its signed UTC mint day.
If the verified tour cannot start because the hosted limit is reached, minting
returns `429 cap_exceeded` with the next midnight UTC in `error.reset_at`.

**Query:** `?cf_ts=<turnstile-token>`. The Worker verifies the challenge with
Turnstile before minting. A missing or failed challenge returns
`403 turnstile_failed`. If verification is disabled or its secret is missing,
a tour mint returns `503 turnstile_failed`. Setting
`TURNSTILE_ENABLED="false"` skips verification for ordinary sessions.

**200:**
```json
{ "session_token": "<hmac-signed>", "sid": "<uuid>", "pool": "public", "max_turns": 20 }
```
- `pool`: `"public"` | `"demo"` (signed into the token; the client cannot upgrade
  itself to the demo reserve).
- Mint is throttled: global `MAX_SESSIONS_PER_DAY` (DO `mints` table) **and** a
  per-IP issuance ceiling (~20/day, HMAC-of-IP counter). Over either →
  `429 rate_limited` (bypass is exempt from the per-IP ceiling).

The token payload is `{sid, d, p, tour?}` signed HMAC-SHA256. The **turn count is never
in the token** — the authoritative counter lives in the BudgetCounter DO keyed by
`sid`. Signed token = identity; DO = enforcement. This is the NAT-safe primary
limit: caps key off `sid`, so students behind one classroom NAT each get their
own budget.

---

## POST /v1/chat

One interview turn (user message + client reply).

**Request (whitelisted fields only):**
```json
{
  "session_token": "<token>",
  "matter_id": "m03",
  "persona_id": "m03.per.petimeyer",
  "turn_id": "<client idempotency key>",
  "messages": [ { "role": "user", "content": "..." }, { "role": "assistant", "content": "..." } ]
}
```
- `messages`: `role` ∈ `user|assistant`, `content` a string. Server caps: per
  message ≤4000 chars, ≤60 messages, ≤24000 total chars (else `validation_error`).
- `turn_id` deduplicates retries of the most recent turn. Ordinary sessions
  return the stored result after that turn settles. Tour sessions return
  `409 tour_turn_pending` while the turn is in progress. A settled duplicate
  returns `409 tour_reply_unavailable` with a text-free `receipt` containing
  completion, turn, remaining turns, state, and usage. Duplicates do not bill
  again.

**200:**
```json
{
  "reply": "…",
  "turn": 7,
  "remaining": 13,
  "state": "active",
  "usage": { "input_tokens": 92, "output_tokens": 143, "cache_read_input_tokens": 5148 }
}
```
- `state`: `"active"` (turn < 15) · `"warning"` (turn ≥ 15) · `"ended"` (turn ≥ 20,
  server-confirmed). The client drives the cap banner/lockout only from server
  `state` — never client-side prediction. `cache_read_input_tokens > 0` from turn 2.

**Errors:** `cap_exceeded` (429), `turn_limit` (429), `upstream_unavailable`
(503; retry-once then in-character "bad phone connection", **no turn burned**),
`session_invalid` (401), `validation_error` (400), `no_hosted_key` (503; no
`byok` supplied and hosted AI is unavailable to the session).

---

## POST /v1/debrief

Two-axis debrief scorecard for a completed interview.

**Request:**
```json
{ "session_token": "<token>", "matter_id": "m03", "persona_id": "m03.per.petimeyer",
  "transcript": [ { "role": "user", "content": "…" }, { "role": "assistant", "content": "…" } ] }
```

**Debrief-oracle guard:** the `sid` must have **≥6 committed turns for this
persona** (DO check) — else `session_invalid` (403). Missed items are named by
**topic label only** (never the fact text of un-elicited concealed/rapport-gated
facts). The out-of-band `fact_map` supplies the labels.

**200:** `{ "scorecard": <debrief scorecard JSON> }` — validates against
`data/schemas/debrief.scorecard.schema.json`; a malformed model response →
`validation_error` (502), never raw text.

---

## POST /v1/critique

Rubric-based first-pass critique of a pasted deliverable.

**Request:**
```json
{ "session_token": "<token>", "matter_id": "m03", "deliverable_text": "…memo text…" }
```
- Server-side size cap **~18,000 chars** → `413 validation_error` above it.
- The matter's rubric is loaded server-side (bundled), never sent by the client.

**200:**
```json
{
  "scorecard": { "…": "critique scorecard JSON…" },
  "criteria_labels": { "m03.rub.c01": "Case theory and liability analysis", "m03.rub.c03.s01": "Rapport and opening" }
}
```
- `scorecard` validates against `data/schemas/critique.scorecard.schema.json`.
- `criteria_labels` (backward-compatible addition): `{criterion_id: name}` for
  every criterion **and** subcriterion in the matter's bundled rubric, so the UI
  can render real criterion names instead of "Criterion NN". Ids match the
  scorecard's `criteria[].criterion_id` values.

---

## POST /v1/memo-assessment

Formative-only panel assessment of the seven memo headings. A request includes
`session_token`, `deliverable_text`, and either the ordinary `byok` record or a
`byok_panel` of supported provider records. The server always supplies the
canonical assessment instrument.

A true multi-provider panel is explicit and closed:

```json
{
  "session_token": "<session>",
  "deliverable_text": "<memo>",
  "byok_panel": [
    { "provider": "anthropic", "api_key": "<key>" },
    { "provider": "openai", "api_key": "<key>" },
    { "provider": "google", "api_key": "<key>" }
  ]
}
```

- `byok_panel` contains exactly three explicit credentials: one each for
  Anthropic, OpenAI, and Google. Duplicate providers fail.
- `byok_panel` and the ordinary single `byok` record are mutually exclusive.
- A tour session uses one hosted Sonnet grader and returns `reduced_assurance`.
  It accepts neither `byok` nor `byok_panel`. The response omits
  `assessment_audit_id`, and the Worker does not write an audit record.
  Send a version 4 UUID as `request_id` and reuse it for retries of that memo,
  including across a renewed session. The Worker stores the ID and outcome
  state. A duplicate returns a text-free `receipt.state` with
  `409 tour_feedback_pending` while in progress or
  `409 tour_feedback_unavailable` after completion or failure.
- An ordinary session with a single BYOK credential still runs one grader and
  records an audit. An explicit panel retains its multi-provider behavior.
- Hosted and BYOK requests share an atomic per-session/day request cap. The
  default is 20; exhaustion returns `429 rate_limited` before provider work.

The request MAY include a locally supplied threshold envelope:

```json
{
  "assessment_config": {
    "schema_version": "memo-assessment-threshold-config/v1",
    "school": {
      "id": "school:midstate-local-2026",
      "competence_score": 4,
      "redo_eligible_below": 6
    },
    "instructor": {
      "id": "instructor:john-local-2026",
      "competence_score": 5,
      "redo_eligible_below": 7
    }
  }
}
```

- The envelope and each supplied record are closed to unknown fields.
- Record IDs are stable local claim IDs. Both thresholds are integers 1–7 and
  `competence_score` cannot exceed `redo_eligible_below`.
- Resolution is deterministic: instructor > school > canonical default. A
  present invalid envelope returns `400 validation_error`; it never falls back.
- A selected school or instructor record is explicitly labelled locally
  supplied and unverified. It is not evidence of institutional authorization.

**200:**

```json
{
  "assessment": {
    "threshold_configuration": {
      "schema_version": "memo-assessment-threshold-resolution/v1",
      "source": "instructor",
      "source_id": "instructor:john-local-2026",
      "competence_score": 5,
      "redo_eligible_below": 7,
      "resolution": "instructor>school>default",
      "locally_supplied": true,
      "authority_status": "claimed_locally_supplied",
      "verified_institutional_authority": false,
      "version": "1.1.0",
      "content_hash": "sha256:…"
    }
  },
  "assessment_audit_id": "memo-assessment-…"
}
```

The complete resolved configuration is returned with the result. For ordinary
sessions, audit provenance stores the same configuration. Under canonical defaults, score 4 is
competent and score 5 remains redo-eligible.

---

## Error envelope (every non-200)

Always JSON, always with CORS headers (for allowlisted origins):
```json
{ "error": { "code": "cap_exceeded", "message": "…", "in_character": "…optional…" } }
```
- `code` ∈ `cap_exceeded` | `turn_limit` | `rate_limited` | `validation_error` |
  `upstream_unavailable` | `origin_forbidden` | `session_invalid` |
  `no_hosted_key` | `turnstile_failed` | `model_refusal` | `tour_session_expired`.
- `cap_exceeded` (429) includes `error.reset_at`, the next midnight UTC as an
  ISO 8601 timestamp, for example `2026-12-18T00:00:00.000Z`.
- `model_refusal` (422) carries a plain message. A streamed interview already
  returning HTTP 200 sends the code and message in an SSE `error` frame.
  A completed interview with no visible reply uses the same code. The Worker
  returns the interview turn and settles the paid attempt.
- `tour_session_expired` (401) says “This demo tour session has expired. Verify
  again to continue.” Mint another tour through the bot check before making a
  hosted request. A caller's own key can still use the ordinary interview flow.
- `turnstile_failed` (`GET /v1/session` only): the bot-gate could not verify the
  request. Missing or invalid tokens return `403`. Unavailable verification
  returns `503`, including tour mints while the bot check is disabled.
- `in_character` is supplied for `cap_exceeded` / `turn_limit` /
  `upstream_unavailable` (the UI renders the in-character line, e.g. the
  bad-phone-connection message, instead of a raw error).

---

## Config (wrangler.jsonc `vars`) + secrets

`vars`: `ALLOWED_ORIGINS`,
`MAX_TURNS` (20), `MAX_SESSIONS_PER_DAY` (200),
`MAX_ASSESSMENTS_PER_SESSION_DAY` (20), plus the per-provider model
config `MODEL_DEFAULT_ANTHROPIC` / `MODEL_DEFAULT_OPENAI` /
`MODEL_DEFAULT_GOOGLE` and allowlists `MODEL_ALLOW_ANTHROPIC` /
`MODEL_ALLOW_OPENAI` / `MODEL_ALLOW_GOOGLE` (comma-separated; see the BYOK
section table). **Turnstile (WP6):** `TURNSTILE_ENABLED` (`"true"` default;
`"false"` skips the bot check for ordinary sessions and disables tour minting) and `TURNSTILE_SITEKEY` (public;
mirrored in the chat page's `<meta name="turnstile-sitekey">`, which is what the
client actually reads).

Hosted configuration uses `HOSTED_INTERVIEW_MODEL` and `HOSTED_DEBRIEF_MODEL`
(`claude-haiku-5-5`), and `HOSTED_FEEDBACK_MODEL` (`claude-sonnet-5-5`) for
seven-point feedback and the legacy critique. `PUBLIC_BUDGET_CENTS` (500) and
`DEMO_RESERVE_CENTS` (300) are nonnegative integer cent amounts. Zero disables
the corresponding pool. Missing or malformed caps and unpriced models return
`503 upstream_unavailable` before contacting the provider. Both pools share a
hard combined allowance of 500 cents per UTC day. Before each hosted POST the
Worker uses serialized UTF-8 bytes plus 1,024 as the reservation's prompt
allowance and always reserves at the higher Haiku 5.5 rate. Settlement uses
reported usage and the higher Haiku rate only above 100,000 reported prompt
tokens. Unknown usage retains the full reservation. A confirmed rejection
releases it.

Unresolved holds count against the next day at midnight. The Worker settles a
response observed complete on its reservation day against that day and releases
any carry. A boundary call without a confirmed completion day remains charged
conservatively. The spend counter sweeps 15-minute holds on alarm and admission,
booking the full amount on each UTC day the hold covered and freeing the chat
replay slot. A late finalizer with confirmed usage and a completion day replaces
those charges with actual usage on the completion day. Each POST, including a
retry, has its own 60-second fetch deadline
and hold. Admission must leave enough time for the full fetch deadline.

Secrets (set with `wrangler secret put`, never in source): `SESSION_SIGNING_KEY`,
`DEMO_BYPASS_TOKEN`, `TURNSTILE_SECRET` (the Turnstile verification secret — the
gate rejects with `turnstile_failed` when enabled but unset), and **optionally**
`ANTHROPIC_API_KEY` (gated on Damien; while unset the hosted demo pool is dormant
and keyless requests get `no_hosted_key`).

## Privacy / logging

Tour transcripts live in the browser frame. The tour replay slot carries only
a completion marker and token usage. Ordinary sessions keep the latest reply
in the replay slot. The Worker logs metadata such as salted IP hashes, token
counts, timestamps and event names. Conversations transit the model provider.

---

# Editor API — `/edit/*` (Sonsteng Editor Experience)

A self-contained surface for the Worker-injected edit mode, the instructor view,
and the suggestion review/apply loop. It shares NOTHING with the chat path: its
own auth (opaque bookmark tokens → signed cookie), its own CORS allowlist (the
worker's edit origin ONLY), its own CSRF guard, and strict per-response security
headers. All state lives in the **EditorStore** Durable Object (SQLite, migration
tag **v2**, appended — v1/BudgetCounter is never altered).

## The map is the universal allowlist (P0 invariant)

Every client-influenced reference — the `/edit/<path>` proxy path, every
`source_ref`, every `json_path` — is validated **server-side** against the
generator-emitted `editor-map.generated.json` (public pages) or
`instructor-bundle.generated.json` (instructor docs), at **suggest AND apply
time**. Unknown → uniform `404` / `validation_error`, no upstream fetch, no file
path, no JSON write. Both bundles are copied into the Worker at build time
(`scripts/bundle-editor-data.mjs`, wired as wrangler's `build.command`) and are
**server-only** (the instructor bundle carries answer keys — never shipped to the
static site or the persona bundle).

## Auth, scopes, cookie (Decision 2)

- **Opaque bookmark token → scope record** `{ edit:{granted,ver}, instructor:{granted,ver}, admin:{granted,ver} }`.
  Tokens are deploy **secrets** (`EDIT_TOKEN_<SLOT>`, e.g. `EDIT_TOKEN_JOHN`,
  `EDIT_TOKEN_ROGER`, `EDIT_TOKEN_ADMIN`); the var `EDIT_TOKEN_SCOPES` (JSON) maps
  each slot to its granted scopes + per-scope versions:
  `{"john":{"edit":1,"instructor":1},"roger":{"edit":1,"instructor":1},"admin":{"admin":1}}`.
  Comparison is constant-time (digest-then-XOR, no short-circuit). **admin is
  reachable ONLY via the admin token** — never from an edit/instructor token.
- **Attribution labels:** the server-resolved identity is `slot:<name>`
  (`slot:john`, `slot:roger`). The admin review surface stamps a short human label
  onto each row via `attributionLabel()` (`editor-auth.js`): `john → "JOS"`,
  `roger → "RSH"`, unknown slots → the upper-cased slot name (never mis-attributed).
- **`?t=<opaque>` one-time exchange:** resolves the token, sets an HttpOnly
  cookie, then **302** to the clean URL (the `?t` is stripped so it never lands
  in logs/history). Cookie: `edit_scope=<hmac-signed slot+stamp>; HttpOnly;
  Secure; SameSite=Strict; Path=/edit` (Path=/edit so it reaches BOTH the pages
  and `/edit/v1/*`). **The raw token is never in the cookie** — only the slot name
  + a version stamp, HMAC-signed with `SESSION_SIGNING_KEY`.
- **Independent rotation:** scopes resolve per-request from `EDIT_TOKEN_SCOPES`;
  bumping a scope's version changes the slot stamp and invalidates every
  already-issued cookie for that slot (John re-clicks his magic link).

## CSRF + headers (every `/edit` response)

- **Mutations** (`POST suggest|decide|claim|finalize|reconcile`) require the
  custom header **`X-Edit-Request: 1`** AND a same-origin/absent `Origin` AND a
  `Sec-Fetch-Site` of `same-origin` when present. (A cross-site POST cannot set
  the custom header without a preflight our CORS never grants a foreign origin.)
- **CORS allowlist = the worker's edit origin ONLY** (`EDIT_ORIGIN`); credentials
  allowed; any other Origin gets no ACAO.
- Every response carries: `Content-Security-Policy: default-src 'none'; script-src
  'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; font-src
  'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'`,
  `Cache-Control: private, no-store`, `Vary: Cookie`, `Referrer-Policy:
  no-referrer`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`.

## Proxy-injector — `GET /edit/<path>` (edit scope)

Resolves `<path>` against the page allowlist (unknown → uniform 404, no upstream).
Fetches `EDIT_UPSTREAM + page` as a **clean subrequest** (no cookie/authorization
forwarded, no `?t`, `redirect: "manual"`, `cf:{cacheEverything:false,cacheTtl:0}`;
upstream Set-Cookie/CSP/cache headers dropped). Injects at serve time: a
server-constant `<base href>` into `/edit` space, the worker-served
`editor.css`/`editor.js` (`<script src>`, never inline), this page's block map,
and John's pending items for the page — the last two as **escaped JSON islands**
(`<script type="application/json" id="editor-map-data">` /`id="edits-data"`;
`<`,`>`,`&`,`U+2028`,`U+2029` escaped so a `</script>`/XSS payload is inert).
Same-origin `<a href>`s are rewritten into `/edit` space (HTMLRewriter).

## Instructor view — `GET /edit/instructor/<matter>/<doc>` (instructor scope)

`<matter>` = `mNN`; `<doc>` ∈ `facts | instructor_notes | answer_key` (aliases:
`notes`, `answer-key`, `key`). Serves the pre-rendered HTML from the instructor
bundle (already carries `data-ebsrc` anchors), same injection + headers as the
proxy. **Uniform 404 for BOTH a missing doc AND insufficient scope** (no oracle).

## Assessment signer review (Access-authenticated `damienadmin`)

Every successful ordinary `POST /v1/memo-assessment` writes a reconstructable audit record
before returning. The response includes `assessment_audit_id`; persistence keeps
the submitted evidence, derived 1–7 section result, provider/config/instrument
provenance, summative blockers, and a declared retention period (30 days by
default, bounded to 1–365 by the store). Provider keys and the learner session
token exist only in the write's request-lifetime `credential_values` redaction
list and never in stored evidence, provenance, results, responses, or logs.

Assessment reads and overrides are deliberately narrower than general editor or
admin authority. Only the existing human `damienadmin` context, authenticated on
the Access hostname and currently holding both `admin` and `instructor`, is
mapped at the endpoint to the store's literal `assessment-review` capability.
Cookie, bearer, service, admin-token, John, and Roger contexts do not receive
that capability. Under-scoped and unknown-id probes return the same uniform 404.

- `GET /edit/assessments/<assessment_audit_id>` renders the section results,
  provider/config/instrument provenance, raw evidence, and attributed override
  history together. It states at the point of reading that 4 is competent and 5
  remains redo-eligible under the default below-6 rule. The view never performs
  a letter translation.
- `GET /edit/v1/assessment?id=<assessment_audit_id>` returns the same protected
  audit record as JSON.
- `POST /edit/v1/assessment-override` is CSRF-guarded and accepts
  `{id, assessment_id, heading_id, score, note}`. The heading must be one of the
  canonical seven, score must be an integer 1–7, and the reason is required.
  `author` is ignored; the endpoint stamps the current server-resolved identity
  and the store stamps server time. Overrides are append-only and idempotent by
  `id`.

## `POST /edit/v1/suggest` (edit OR instructor scope)

CSRF-guarded. Body (whitelisted):

```json
{ "id": "<client uuid>", "source_ref": "data/…#locator", "json_path": "…?",
  "new_text": "plain-text intent", "comment": "…?", "original_hash": "…?" }
```

- `id`: client uuid (idempotency — a replay returns the stored row, never a second
  insert). `[A-Za-z0-9_-]{8,64}`.
- `source_ref` MUST resolve in the caller's scope map (else `validation_error`).
  `json_scalar` blocks: `json_path` must equal the map's `json_path` (no forgery).
- **`editor` and `original_text` are resolved SERVER-side** (from the auth slot +
  the map) — never read from the client. `original_hash`, `kind`, `page`,
  `json_path`, `context`, `map_version` are taken from the map.
- If the client sends `original_hash` and it disagrees with the map → `409
  stale_page` ("reload"). Size cap `EDIT_MAX_BYTES` (16 KB) → graceful `413`.
- Ceilings: per-editor pending (`EDIT_MAX_PENDING_PER_EDITOR`, 200), daily
  (`EDIT_MAX_DAILY_PER_EDITOR`, 500), global pending, all → `429`.
- **200:** `{ "ok": true, "id": "…", "status": "pending", "replay": false }`.

## `GET /edit/v1/pending?page=` (edit/instructor scope)

This editor's own items (non-superseded), for inline closure. `{ ok, items: [...] }`.

## `GET /edit/v1/review` (admin) · `GET /edit/review` (admin, HTML)

All outstanding suggestions (`pending|drift|needs_human|accepted_blocked|accepted|
in_flight`) grouped by `source_ref` — the cumulative "all-pending" digest. The
HTML page renders word-level diffs **text-node-only** (never `innerHTML`) from an
escaped island, with per-item / per-group / bulk Accept-Decline, a drift
re-anchor action, and a decline-note field.

## `POST /edit/v1/decide` (admin)

CSRF-guarded. `{ "action": "accept|decline|reanchor", "id": "…" | "group_id": "…",
"note": "…?" }`. **decide is the SOLE writer of `accepted`.** Group accept = one
atomic txn (pass `group_id`); a **lone-member-of-group accept is rejected**
(`409 group_accept_required`). `reanchor` moves `drift → pending` (forces
re-review — never straight to accepted).

## `GET /edit/v1/digest` (admin)

`{ ok, digest: { by_status, pending_by_source, generated_at } }`. Admin-only.

## Apply-engine RPCs — `POST /edit/v1/{claim,finalize,reconcile}` (admin/service)

The `tools/apply_suggestions.py` loop drives these (admin token = service scope).
- `claim` `{ batch_id, base_sha?, ids? }` → `{ ..., prod_base }` and `accepted → in_flight` for **whole
  groups only** (never partially), stamps a **lease** + `apply_batch_id`, opens
  the `apply_batches` journal at phase `claimed`. `prod_base` is the candidate
  SHA of the latest completed production release, selected by the Worker; it is
  `null` before a production frontier exists and is never inferred from DEV
  `base_sha`. In that bootstrap state normal apply omits review revisions and
  the Publisher remains fail-closed pending the explicit trusted backfill.
- `finalize` `{ batch_id, phase, applied?, accepted_blocked?, needs_human?,
  drift?, commit_sha?, generator_id?, review_revisions? }` → journals the phase and resolves the
  batch's `in_flight` rows. The terminal `done` call records the exact canonical
  commit and content identity of the authoritative generator entrypoints plus
  their complete transitive local-Python dependency closure. The normal apply
  client attaches deterministic per-source atomic review evidence in the same
  transaction, so successfully applied DEV copy is immediately available to
  the Publisher without a migration backfill.
- `reconcile` → startup crash recovery: expired-lease batches pre-`merged` roll
  `in_flight → accepted` (re-queue) + phase `rolled_back`; post-`merged` complete
  `in_flight → applied`. Orphan `in_flight` (expired lease, no live batch) → back
  to `accepted`. No limbo. (Also run automatically in the DO constructor.)

## Status machine

`pending → superseded⛔` (same editor re-edits `source_ref`) · `pending →
declined⛔ / accepted` (decide, the sole `accepted` writer) · `pending/accepted →
drift` · `accepted → in_flight` (claim) · `in_flight → applied⛔ | accepted_blocked
| drift | needs_human | accepted` · `accepted_blocked → accepted / declined⛔` ·
`drift → pending` (re-anchor) · `needs_human → applied⛔ / accepted / declined⛔`.
Terminal (⛔): `superseded`, `declined`, `applied`.

`applied` is terminal only for the DEV apply lifecycle. It means canonical + DEV
application, surfaced as **Available on DEV — waiting for Publisher** until it is
included in a verified production release. Production state is a separate
immutable ledger; approval and `DIRECT_APPLY` never authorize PROD.

## Production release API (`/edit/v1/prod/releases/*`)

These routes exist only with `EDIT_ENVIRONMENT=production` and are same-origin
CSRF guarded. `GET /frontier` and `POST /prepare`, `/claim`, `/renew`, and `/transition` require the trusted
release service channel: a bearer credential with the dedicated `release_service`
scope and a separate `EDIT_TOKEN_RELEASE` secret. An admin or DEV apply-daemon
bearer is insufficient. The
service may freeze evidence and execute an already-authorized release, but it
cannot authorize one.

`POST /renew` extends an unexpired execution lease only for its current fencing
token. The executor heartbeats around every bounded provider operation; a lost
renewal, expired lease, or stale token blocks later provider work and ledger
transitions so a failover cannot overlap the original executor.
Before a provider call, that lease covers the adapter's complete worst-case
command sequence plus margin. Production leases are capped at 15 minutes, so
heartbeat loss cannot create overlapping mutation while failover remains bounded.

`GET /frontier` returns the text-free complete contiguous DEV apply frontier for the isolated
candidate builder. `POST /prepare` binds that frontier through a
target batch to base/candidate SHA, generator ID, evidence/manifest hashes,
exact batch/group/suggestion membership, target, and service actor. It is
idempotent only for the identical binding. The browser has no service credential
and its preparation control remains disabled; see
`docs/prod-release-operations.md`.

`POST /authorize` requires a current human Access identity with independent
`publisher` scope. Approver, admin-only, bearer, cookie, and AI/service paths
fail closed. It authorizes only the already-prepared immutable binding.

### Granular Publisher review and legacy backfill

`GET /edit/v1/publisher/review` requires an authenticated human Publisher and
returns `{ ok:true, review:{ revisions, counts, blocked_reason? } }`. Each
revision includes immutable source evidence, classified operations, an
actor-owned draft when present, and any submitted review. `403` means the
Publisher scope is absent.

`POST /edit/v1/publisher/review/draft` requires the same Access identity plus
CSRF proof. Its JSON body binds `review_revision_id`, `source_revision`,
`prod_base`, and the complete draft `decisions`. Success returns
`{ ok:true, draft }`; invalid or stale evidence returns `400`, an ownership or
scope failure returns `403`, and an already-submitted revision returns `409`.

`POST /edit/v1/publisher/review/submit` requires the same human Publisher and
CSRF proof. Its body contains one idempotency key and a `sources` array whose
entries bind every submitted revision and decision. The first atomic submit
returns `201` with one shared immutable review receipt; an exact replay returns
`200`. Changed replay, stale evidence, partial groups, or incomplete source
bindings return `409`; malformed input returns `400`. A service bearer cannot
read, draft, or submit Publisher judgments.

The review source is the cumulative value from the **verified PROD base** to the
current DEV value for one durable `source_ref`. Sequential DEV suggestions are
immutable attribution evidence; they are not overlapping review decisions.
Review display text is a normalized, Unicode-aware prose projection used only
to calculate and render redlines. Immutable source-patch evidence (source value,
hashes, source revision, source location, topology operation/arguments, and
surrounding anchors) remains authoritative for applying a reviewed change.

An **operation** is the smallest independently reviewable edit and binds a
deterministic `operation_id`, durable `source_ref`, contributing suggestion and
group IDs, original and proposed values/hashes, verified PROD base, DEV source
revision, base range, replacement text, and context anchors. Adjacent delete and
insert spans forming one replacement share one operation. A structural group or
move pair is indivisible and receives one operation ID and one decision.

A Publisher **draft decision** is actor-bound, mutable, revision-bound, and has
exactly one value: `accepted`, `rejected`, or `questioned`; `questioned` requires
text. A draft has no release authority. **Submit review** atomically freezes an
immutable decision for each answered operation; absence is `unanswered`, never
accepted. Any relevant PROD-base or DEV-source advance makes affected drafts,
submitted decisions, and unexecuted previews `stale` and ineligible.

A **review receipt** hash-binds its reviewer and timestamp, verified PROD base
manifest, DEV frontier, immutable operation payloads, group identities, and the
complete submitted decision/note set. An **accepted-only manifest** starts from
that verified PROD base and names only submitted-accepted operation IDs plus the
review receipt. Rejected, questioned, unanswered, stale, ambiguous, or partially
grouped operations are held. The candidate is projected from source-patch
evidence and regenerated; filtering legacy suggestion rows or contiguous DEV
commits is not selective publication and must fail closed.

The first production-capable granular lane is prose-only. An operation whose
`op` is `insert_after`, `delete`, `split`, `merge`, or `move` remains visible on
DEV but is classified `held` with reason `structural_prod_deferred`; prose in
the same structural group or an affected source is held as
`depends_on_structural_prod_deferred`. These cards are counted and filterable as
**Held / Not publishable**, not unanswered or rejected, and expose no decision
or authorization control. Markdown prose, human-readable `json_scalar` text,
punctuation, and prose move pairs without a structural `op` remain eligible.
The Worker projection/preparation and Python materializer/manifest validator
enforce this boundary independently.

Applied rows that predate operation evidence remain unreviewable until an explicit
backfill. `POST /edit/v1/publisher/review/backfill` is restricted to the trusted
bearer/admin migration channel; human Access sessions cannot call it. One named
transaction binds a verified PROD base and per-source cumulative revision
snapshots to applied suggestion IDs, per-suggestion batch/commit evidence, and
the complete ordered apply-batch base-to-commit chain ending at the revision.
The store matches every chain entry to a completed batch and requires the
snapshot to include every applied suggestion for that source in those batches. Exact
replay is idempotent and audited; changed replay, pending rows, and mismatched
source/commit/base evidence fail atomically. Backfill creates operations only—no
drafts, decisions, reviews, release membership, or implicit acceptance.

`GET /edit/v1/publisher/review/backfill-evidence` uses the same bearer-admin-only
migration channel and returns the applied suggestion text and completed batch
evidence consumed by `tools/build_prod_review_backfill.py`. Human Access sessions
cannot call it. The generator fails closed on incomplete or ambiguous chains and
its `--check` mode requires byte-identical deterministic output before submission.

If legacy applied rows include demonstrably reverted UAT edits, the ordinary
contiguous backfill must not be used because it would resurrect copy that is no
longer canonical. `tools/build_legacy_review_reconciliation.py` instead verifies
each exclusion against its exact Git apply commit and either an exact restored
file snapshot or restored original text. It independently verifies each still-
effective edit against the exact PROD source value, current canonical value, and
the target-locator transition introduced by its apply commit. Each effective
revision carries per-suggestion batch/base/commit evidence; the store binds that
evidence to its completed apply batch before recording the revision.
`POST /edit/v1/publisher/review/reconcile-legacy` accepts that
deterministic payload only from the bearer-admin migration channel and, in one
transaction, records append-only exclusion evidence plus review revisions for
still-effective edits. The classification must cover every applied suggestion
exactly once. The endpoint reads at most 1 MiB of actual request bytes. An exact
same-ID replay is idempotent; any other migration identity is permanently closed
after the first receipt. That receipt also closes the earlier contiguous-backfill
endpoint, and excluded suggestion IDs are rejected there defensively. It creates no decisions or release authority; effective
operations remain unreviewed until a human Publisher submits a review.

### Worker-verified no-op application coverage

`production_noop_applications` is append-only attribution: `suggestion_id` (primary
key), `batch_id`, `commit_sha`, `normalized_hash`, `match`, `actor`, `source`,
`created_at`. `match` is `exact`, `normalized`, or `rendered`; the schema migration defaults
pre-existing rows to `exact`.
It creates no operation, decision, or release member. On `finalize` with
`phase: "done"`, each applied ID without revision or legacy coverage is checked
inside the same transaction as the status changes and revision writes. Only an
applied row bound to that done batch with a nonempty commit SHA and verified as a
no-op receives a receipt (`source: "finalize"`, `actor: "service:apply"`). Replays
preserve the original receipt; conflicting no-op batch/commit/hash/match evidence is
rejected with `idempotency_conflict` and rolls back the batch update. Invalid
revision evidence rolls back the entire
transaction; uncovered real changes retain their existing fail-closed behavior.

Exact and normalized predicates accept only `prose` and `json_scalar` rows with string-valued
stored `original_text` and `new_text`. Finalize is always exact-only, regardless
of `review_revisions`: stored strings must be exactly equal and the receipt
records `match: "exact"`. Array presence, including `review_revisions: []`, is
not Worker-verifiable evidence that no source bytes changed. An admin/service
caller can supply an empty array for a whitespace-only real change.

Supplied revisions are recorded before considering receipts, so a suggestion
covered by a revision in the same call receives no no-op receipt. Python's gate
accepts a fresh source block by normalized hash and places its fresh text in the
Patch. Review generation compares those fresh bytes with `new_text`, not the
stored original. If fresh equals new, no operations or revision are emitted,
even when the stored original differs in quotes, whitespace, or Unicode
normalization. Such normalization-only no-ops fail closed and remain
unreconciled until an operator confirms `git show --stat <commit_sha>` changed
no source file, then explicitly uses reconcile-noop with `match: "normalized"`.
Normalized matching is available only through that explicit opt-in.

The third mode, `match: "rendered"`, also requires explicit reconcile-noop opt-in.
The Worker requires kind `prose` or `json_scalar`, a string stored `new_text`,
and at least one public bundled `EDITOR_MAP` block for the stored `source_ref`.
It synchronously computes SHA-256 of `normalize(new_text)` (the same value as
`normHash`) and requires every matching block's `original_hash` to equal it.
Missing entries or multiple entries with different hashes fail closed. This
covers raw Markdown originals whose plain submitted text equals the current
rendering, including preserved italic formatting. No client flag, hash, or text
can establish this match. Finalize remains exact-only. Operators must confirm
that the done batch changed no source file before using this mode.

Real content changes, structural operations, and page overrides remain
ineligible. The receipt hash stays SHA-256 of `normalize(original_text)`, computed
synchronously to keep the transaction atomic. Client-supplied flags or text
cannot establish coverage.

`POST /edit/v1/publisher/review/reconcile-noop` requires the same admin bearer
and `X-Edit-Request: 1` CSRF check as legacy reconciliation. It reads at most
1 MiB of actual body bytes (413 on overflow). It is independent of the permanently
closed legacy migration seam.

- `{ "dry_run": true }` (IDs omitted) returns 200 with
  `{ok:true,dry_run:true,suggestions:[{id,noop_verified,normalized_match,rendered_match,...}]}` for at most
  100 uncovered applied suggestions, ordered by ID, and writes nothing. Verification
  describes only the text/kind/map predicates: `noop_verified` is exact,
  `normalized_match` is normalized, and `rendered_match` checks bundled rendering. Each entry also includes text-free diagnostics:
  - `kind`, `op` (the structural kind, otherwise `null`), `source_ref`, `group_id`
    (or `null`), `apply_batch_id`, `batch_phase`, and `batch_commit_sha`. Missing
    batch evidence is `null`. Every string field, including `id`, is limited to
    256 UTF-8 bytes; oversized metadata is suppressed as `null`, never truncated
    into a different identifier.
  - `original_type` and `new_type`: `"null"` for null, otherwise JavaScript `typeof`
    (normally `"string"`). `original_length` and `new_length` are UTF-8 byte lengths
    for strings, otherwise `null`.
  - `common_prefix_bytes` and `common_suffix_bytes`: independent shared byte counts
    for the two UTF-8 strings, or `null` if either value is not a string. Counts
    may overlap (both equal the full byte length for identical strings), and a
    shared byte boundary may fall within a multibyte character. Empty strings
    have zero shared bytes. No original/new text or text fragments are returned.

  A write still requires valid completed batch evidence. A full 100-row response
  may be incomplete; reconciling eligible entries allows later uncovered IDs to
  appear on subsequent dry runs.
- `{ "suggestion_ids": ["id"] }` accepts 1–100 unique, nonblank string IDs, each
  at most 256 UTF-8 bytes. Every ID must be applied, have no revision/legacy
  coverage, belong to a done batch with a nonempty commit SHA, and pass the Worker
  predicate. Optional `match: "normalized"` selects normalized equality;
  `match: "rendered"` selects the bundled-rendering hash predicate above. Omission
  defaults to `"exact"`. Other match values are `validation_error`. For historical
  normalized or rendered remediation, operators first run dry-run and confirm with
  `git show --stat <commit_sha>` that the batch changed no source file. All IDs
  are validated before any insert, in one transaction.
- Success returns 201 with `{ok:true,replay:false,inserted,suggestion_ids}`;
  fully covered same-match replays return 200 with `replay:true,inserted:0`.
  Existing no-op receipts must still match batch, commit, normalized hash, and
  `match` (a different match yields `idempotency_conflict`, even when the requested
  predicate would fail). A normalized or rendered receipt replays only with its recorded `match`;
  mixed existing/new requests insert only the new rows. Actor comes from auth;
  receipt source is `reconcile-noop`.
- Failures return bounded reasons: `validation_error`, `suggestion_not_applied`,
  `already_covered`, `batch_not_done`, or `not_noop` (400), and
  `idempotency_conflict` (409). Auth/CSRF failures return 403. Responses never
  include suggestion text.

The audit reports `counts.noop_applications`,
`counts.noop_applications_normalized` (receipts with `match: "normalized"`), and
`counts.noop_applications_rendered` (receipts with `match: "rendered"`). It
includes a receipt in the
`unreconciled_applied_suggestions` coverage CTE only while its apply batch is
`done` at the receipt's commit SHA. Its zero-expected
`invariants.noop_receipts_without_done_batch` counts receipts whose batch is
missing, is not `done`, or has a different (including null) commit SHA. Any
nonzero count is a rollout stop. Phase transitions remain allowed for crash
recovery: moving a batch away from `done` retains its immutable receipt but
withdraws coverage, making the applied suggestion unreconciled unless another
coverage source exists. Restoring `done` at the same commit restores coverage.
The zero-expected
`invariants.noop_application_coverage_overlap` counts each no-op receipt also
covered by a review revision or legacy exclusion once. Any overlap is a rollout
stop, even if the uncovered count is zero.

`GET /edit/v1/prod/releases/audit` is a text-free, read-only rollout audit. It
is available only when `PROD_RELEASE_LEDGER=true` and only to a bearer holding
`release_service`; Access/Publisher sessions and other bearer scopes receive
`403 forbidden`. Its versioned `audit` object contains row counts, immutable
review-migration receipts, release-state counts, bounded active-release
identities, and zero-expected relationship-invariant counts. It returns no
authored text, decision notes, credentials, or provider output. Any nonzero
invariant count is a rollout stop. Migration IDs and production bases are
limited to 256 UTF-8 bytes at both the HTTP and store boundaries; defensive
audit projection omits and flags any oversized legacy value. Any nonzero
invariant count, including `unreconciled_applied_suggestions`, is a rollout stop.
The response is
bounded to the newest 100 migration receipts and 20 active releases and reports
truncation explicitly. A disabled ledger returns `404`.

`POST /claim` returns only authorized releases plus a fencing token.
`POST /transition` journals bounded identifiers/hashes and rejects stale fences
or illegal/incomplete phases. `GET /status?id=…` exposes machine-readable state
to Publisher or service scope. Completion occurs only after Pages and the
Worker/editor-map provenance match the frozen candidate.

## EditorStore config (wrangler.jsonc)

`vars`: `EDIT_UPSTREAM` (the static origin the proxy fetches, with trailing
slash), `EDIT_ORIGIN` (the worker's edit origin = the sole /edit CORS allowlist),
`EDIT_TOKEN_SCOPES` (slot→scopes JSON), `EDIT_MAX_PENDING_PER_EDITOR` (200),
`EDIT_MAX_DAILY_PER_EDITOR` (500), `EDIT_MAX_BYTES` (16384).
**Environment-scoped (WP1):** `EDIT_UPSTREAM`/`EDIT_ORIGIN` differ per env — the
top-level/default (and `env.dev`) point at DEV (`sonsteng-dev…/platform/`,
worker `sonsteng-chat`); `env.production` points at the PROD CF Pages origin
(`legalpracticum.org/platform/`, separate worker `sonsteng-chat-production`).
A bare `wrangler deploy` still targets DEV. PROD enable = `docs/prod-enable.md`
(held). `vars`/`durable_objects` are non-inheritable, so each env re-declares them.
Secrets (never in source, **per-environment**): `EDIT_TOKEN_JOHN`,
`EDIT_TOKEN_ROGER`, `EDIT_TOKEN_ADMIN` (opaque bookmark tokens), plus the shared
`SESSION_SIGNING_KEY` (signs the edit cookie).

## Privacy / logging / retention

- Suggestions are the only new server state (DO SQLite; terminal at
  `applied/declined/superseded`; `EditorStore.purge(days)` deletes terminal rows
  after a retention window). Drafts are client-side only.
- The opaque token, the cookie value, and every secret are **never logged**
  (enforced by the editor source-scan test, parity with the BYOK key-never-logged
  guarantee). A "don't paste confidential client info" warning belongs at the
  input (client-side).

---

## Build artifact

`personas/personas.generated.json` is produced by
`tools/build_worker_personas.py` from `data/matters/*/personas/*.json` +
`facts.md` (+ the m00 fixture). It holds Segment A (verbatim), the
debrief/critique templates, injection-only persona fields, the out-of-band
`fact_map` (topic labels), and matter rubrics. **Server-only** — never shipped as
a public/static asset (it contains concealed facts). Re-run it after matter
content changes.
