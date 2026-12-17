# API contracts

[Chat, assessment, and editor Worker contracts](../app/worker/API-CONTRACTS.md)

## Reviewer comments

The [reviewer comments contract](../app/worker/API-CONTRACTS.md#reviewer-comments)
covers the public `POST /v1/reviewer-comments` intake and the edit-scope
`GET /edit/reviewer-comments` reading page.

Comments are kept for one year (365 days). Daily visitor counts expire at
midnight UTC.
