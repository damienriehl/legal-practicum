# API contracts

[Chat, assessment, and editor Worker contracts](../app/worker/API-CONTRACTS.md)

## Reviewer comments

### POST /v1/reviewer-comments

Send JSON from an origin in the Worker's public `ALLOWED_ORIGINS` list. The
current list contains `https://legalpracticum.org` and
`https://sonsteng-dev.damienriehl.com`. The route requires an `Origin` header.
A matching preflight returns 204. Accepted origins receive the Worker's CORS
headers on both success and errors. Other origins receive 403 without CORS
headers.

| Field | Value |
| --- | --- |
| `step` | Required step identifier from the tour page. The generated editor map carries the step list used by the Worker. |
| `text` | Required comment, up to 1,000 UTF-16 code units. Whitespace-only input is invalid. |
| `name` | Optional string, up to 80 UTF-16 code units. The store trims the name and treats a blank name as absent. |
| `token` | Required fresh, single-use Turnstile response, up to 2,048 characters. |

The body accepts these four fields and has a 16 KiB limit. A successful post
returns `201 {"ok":true}`. Errors return
`{"error":{"code":"…","message":"…"}}`. Rejected preflights return an empty
403 response.

| HTTP | Code | Condition |
| --- | --- | --- |
| 400 | `validation_error` | Invalid JSON or fields, unknown step, or blank text. |
| 403 | `origin_forbidden` | Missing or disallowed origin. |
| 403 | `turnstile_failed` | Missing, invalid, expired or rejected human check. |
| 413 | `comment_too_long` | Comment exceeds 1,000 code units. |
| 413 | `name_too_long` | Name exceeds 80 code units. |
| 413 | `request_too_large` | Request exceeds the body size limit. |
| 429 | `rate_limited` | The visitor or site daily ceiling was reached. |
| 503 | `comment_unavailable` | Intake configuration or storage is unavailable. |

`REVIEWER_COMMENTS_PER_VISITOR_DAY` defaults to 10 and
`REVIEWER_COMMENTS_PER_SITE_DAY` defaults to 300. Both are positive integers.
The existing EditorStore checks the UTC-day ceilings and records each comment
in one SQLite transaction shared by the two public origins. It uses a
namespace-specific HMAC of the existing request IP identity for visitor
counts. The comment row contains the step, text, optional name, creation time
and a flag set when the submitted text starts with `[test]`.

### GET /edit/reviewer-comments

Edit-scope sign-ins receive a private, non-cacheable HTML page showing comments
as escaped text in reverse chronological order. Other requests for the page
receive the editing site's standard missing-page response.
