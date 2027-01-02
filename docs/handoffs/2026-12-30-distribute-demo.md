---
title: Share the Legal Practicum demo with outside reviewers
status: in-progress
---
# Goal
Answer whether John can send the demo to a few people today. If yes, draft (do not send) a short email to him and the collaborators with simple forwarding steps. Keep Claude usage minimal: the weekly allotment is nearly spent.

# State
- The demo is shareable today at https://legalpracticum.org/#demo. A Gmail draft with forwarding steps belongs to Damien. Do not change or send it.
- On 2027-01-01 a coordinating session relayed Damien's yes to planning and building walk-through pop-ups on the demo, on DEV only. Status: planning. Nothing is built or deployed yet.
- Out of scope: a production release, live AI, and any email.

# Goal for the pop-ups
First-time reviewers should know where they are, what to click next, and that this is only a demo, before the wider mid-January send.

# Next steps
1. Write the plan in `docs/plans/`. Extend the existing tour in `app/demo/` and `data/copy/demo.json`; `tools/build_site.py` generates the pages.
2. Codex implements on branch `session/1230-1756` and runs the suites (one full suite at a time).
3. Review, then deploy to DEV with the repo's DEV lane. Verify in a real browser at phone and desktop sizes.
4. Production waits for Damien's separate yes.
5. Later: check why a collaborator's on-site image and color requests did not seem to go through.

# Resume
Resume with this file: `docs/handoffs/2026-12-30-distribute-demo.md`
