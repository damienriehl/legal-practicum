---
title: "fix: Update the editor credit in the byline"
type: fix
date: 2026-12-21
execution: code
---

# Update the editor credit in the byline

## Outcome

Every page, license notice, and README credit ends "Abby Breit, Executive Editor; and Elise Carlson, Editor". DEV and production serve the same line.

## Units

1. **Byline.** Edit the copy sources and hand-authored pages, then regenerate `site/` and the persona bundle. Advance the pinned strings and semantic digests. Test: `tools/tests/test_identity_rights_contract.py`, `tools/tests/test_platform_semantic_contract.py`, `tools/verify_brochure_firms.js`.
2. **Ship.** Run the full preflight on the pushed commit, open a PR, and merge it.
3. **Deploy.** Deploy DEV, then production through `docs/pre-user-prod-deploy.md`. Record the rollback pair first and append the deploy record.
4. **Verify.** Fetch the live pages and inspect a browser screenshot.

## Decisions

| # | Decision | Why | Roll back |
|---|---|---|---|
| D1 | Change "Editors" to "Editor". | One editor remains. | Edit `identity.byline` in `data/copy/home.json` and both bylines in `data/copy/front.json`; rebuild. |
| D2 | Change sources and regenerate output; never patch generated pages. | The next build would undo a patch. | Revert the PR's merge commit, rebuild, and redeploy. |
| D3 | Refresh three semantic digests and two pins. | A per-page comparison with `main` found only byline drift. | Reverts with D2. |
| D4 | Leave published Git history alone. | Rewriting a public default branch breaks clones and links. Earlier commits keep the earlier byline. | None needed. |
| D5 | Keep the reason for the change out of public records. | It concerns a contributor, and readers do not need it. | None needed. |
| D6 | Use the pre-user production lane. | It is the documented procedure; `deploy/deploy-prod.sh` stays disabled. | Restore the previous Worker version and Pages deployment named in `docs/uat/pre-user-prod-deploys.md`. |
| D7 | Release a byline-only hotfix to production, built on `7f354048`. | `main` also holds demo-tour pages whose release waits for a human test comment. | Restore Pages deployment `ee72879e-8c84-4bbf-b77c-52189399118c`. |
| D8 | Redeploy the shared `sonsteng-chat` Worker from `main`; leave the production Worker alone. | The shared Worker's editor map quoted the earlier byline. The production Worker has no byline text. | `npx wrangler@4 versions deploy 9a39f59b-e8d4-44a8-a3ef-7f9ac6d3ccc1@100 --yes` from `app/worker/`. |

## Outcome record

Shipped 2026-12-21 through PR #150. `docs/uat/pre-user-prod-deploys.md` holds the deploy record. The next full production release from `main` already includes this byline, so the hotfix branch needs no merge.
