---
title: Share the Legal Practicum demo with outside reviewers
status: in-progress
---
# Goal
Answer whether John can send the demo to a few people today. If yes, draft (do not send) a short email to him and the collaborators with simple forwarding steps. Keep Claude usage minimal: the weekly allotment is nearly spent.

# State
- On 2027-01-01 Damien answered "Yes" to putting the walk-through pop-ups in production before the mid-January send. Scope is pop-ups only. The comment form and Try mode (live AI) on `main` stay unreleased.
- DEV has the pop-ups from branch `session/1230-1756`: https://sonsteng-dev.damienriehl.com/#demo. Record: `docs/uat/2027-01-01-demo-popups/README.md`. The apply daemon replaces DEV with `main` after its next applied edit.
- Production candidate: `96204e0c` on pushed branch `release/2027-01-01-demo-popups`, cut from `0068fb14`, the build production serves. Reviewed: pop-ups only, no comment or Try code, no Worker change, 0 of 100 pages with shifted editor positions, 80 other site files differ only in build stamps.
- Production is NOT deployed yet. Rollback pair: Pages `0ae93943-07ca-41fb-9da5-ee4efcf3ff2e` (source `0068fb14`), Worker `f7e90558-fb58-488d-94c0-13cfaf5ff4c0` (unchanged by this release).
- First preflight on the candidate: 19 passed, 9 failed. Logged causes: generated bundles missing from the fresh worktree, and browser profile collisions while host load was about 65. Accessibility, layout, and persona journeys passed. Tour stopped at 41/42 on the Browser Back cache check, which untouched `main` also failed under load.

# Next steps
1. In the release worktree, run the generators (`build_site.py --check`, `build_instructor_bundle.py`, the persona and editor bundles), then restore `site/platform/data/.build-stamp.json`.
2. Rerun `tools/preflight.sh` when host load is under 8. Deploy only if it is fully clean.
3. Site-only Pages release per `docs/pre-user-prod-deploy.md` steps 4 to 6, following the 2026-12-22 byline precedent. Do not deploy a Worker.
4. Walk both paths on production at 390 and 1280 px, signed out. Confirm no comment form or Try controls. Append the block to `docs/uat/pre-user-prod-deploys.md` and update the UAT record.
5. Tell Damien the release is live and give replacement wording for the line in his unsent Gmail draft that calls the pop-ups future work. Do not edit or send the draft.
6. Merging the pop-ups to `main` is now safe to plan, since production has approval. Later: check why a collaborator's on-site image and color requests did not seem to go through.

# Resume
Resume with this file: `docs/handoffs/2026-12-30-distribute-demo.md`
