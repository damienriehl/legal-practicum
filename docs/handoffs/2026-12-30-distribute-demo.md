---
title: Share the Legal Practicum demo with outside reviewers
status: in-progress
---
# Goal
Answer whether John can send the demo to a few people today. If yes, draft (do not send) a short email to him and the collaborators with simple forwarding steps. Keep Claude usage minimal: the weekly allotment is nearly spent.

# State
- The walk-through pop-ups are LIVE in production since 2027-01-02 UTC: https://legalpracticum.org/#demo. Commit `eca5d0d4` on `release/2027-01-01-demo-popups`, Pages `12da4552-b33a-41af-9926-abf60ad445f2`. Record: `docs/uat/pre-user-prod-deploys.md` and `docs/uat/2027-01-01-demo-popups/README.md`.
- Roll back to Pages `0ae93943-07ca-41fb-9da5-ee4efcf3ff2e` (`0068fb14`). The production Worker did not change.
- The demo email was sent on 2026-12-30, and the demo went to outside reviewers on 2026-12-31.
- `main` does not have the pop-ups. A release from `main` today would remove them from production and add the comment form and Try mode. DEV has them from `session/1230-1756` until the apply daemon next redeploys `main`.

# Next steps
1. Merge the pop-ups into `main` from `session/1230-1756`, with the two test fixes from `eca5d0d4` (answer the welcome first; importable tour fixture) and production's corrected copy where `main`'s screens match.
2. Refresh the shared Worker's editor map so editors can change the pop-up copy.
3. Settle whether outside reviewers end the pre-user deploy procedure.
4. Check why a collaborator's on-site image and color requests did not seem to go through.
5. Make the tour's Browser Back check tolerate Chromium's own circumstantial evictions without hiding page-caused ones.

# Resume
Resume with this file: `docs/handoffs/2026-12-30-distribute-demo.md`
