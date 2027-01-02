---
title: Share the Legal Practicum demo with outside reviewers
status: in-progress
---
# Goal
Answer whether John can send the demo to a few people today. If yes, draft (do not send) a short email to him and the collaborators with simple forwarding steps. Keep Claude usage minimal: the weekly allotment is nearly spent.

# State
- The demo is shareable today at https://legalpracticum.org/#demo. A Gmail draft with forwarding steps belongs to Damien. Do not change or send it.
- The walk-through pop-ups are built, tested, and live on DEV only: https://sonsteng-dev.damienriehl.com/#demo. Record: `docs/uat/2027-01-01-demo-popups/README.md`. Plan: `docs/plans/2027-01-01-1830-feat-demo-walkthrough-popups-plan.md`.
- The work sits on branch `session/1230-1756`, unmerged on purpose. Merging to `main` would let a later release carry it to production.
- The apply daemon redeploys DEV from `main` after its next applied edit, which removes the pop-ups from DEV. Redeploy with `deploy/deploy-dev.sh session/1230-1756` under the daemon lock, after merging any new `main` commits into the branch.

# Next steps
1. Damien tries the pop-ups on DEV and decides on production.
2. If yes: merge, refresh the shared Worker's editor map so the pop-up copy becomes editable, and release through `docs/prod-release-operations.md`.
3. Later: check why a collaborator's on-site image and color requests did not seem to go through.

# Resume
Resume with this file: `docs/handoffs/2026-12-30-distribute-demo.md`
