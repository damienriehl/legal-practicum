# API contracts

[Chat, assessment, and editor Worker contracts](../app/worker/API-CONTRACTS.md)

## Reviewer comments

The [reviewer comments contract](../app/worker/API-CONTRACTS.md#reviewer-comments)
covers the public `POST /v1/reviewer-comments` intake and the edit-scope
`GET /edit/reviewer-comments` reading page.

Each IPv4 address or IPv6 /64 prefix can make up to 40 attempts per 120-second
window and submit up to 60 comments per UTC day by default. The site-wide
defaults are 600 attempts per window and 300 comments per UTC day.

Comments are kept for one year (365 days). Daily visitor counts expire at midnight UTC.

## Live demo status

The public [live demo status contract](../app/worker/API-CONTRACTS.md#get-v1demo-status)
returns exactly two booleans, `hosted` and `limit_reached`, to an allowlisted
public origin. Responses are sent without caching. The tour mints its live
sessions through the bot check and uses the `reset_at` field on a limit response
to show the reset time in the visitor's time zone.
