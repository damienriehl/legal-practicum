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
