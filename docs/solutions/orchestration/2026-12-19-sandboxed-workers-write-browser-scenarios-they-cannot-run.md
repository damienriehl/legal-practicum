---
title: "Sandboxed workers write browser scenarios they cannot run: budget a browser-capable pass for every round"
date: 2026-12-19
category: orchestration
module: tools/verify_demo_tour.js, tools/verify_chat_critique.js, tools/preflight.sh
problem_type: workflow_issue
component: build
applies_when:
  - "A worker without a browser writes or changes a browser scenario, or the page code a scenario exercises"
  - "A review-fix round touches app/demo/, app/chat/, or the tour pages built by tools/build_site.py"
symptoms:
  - "Host preflight failed on browser gates after every worker round, while the worker's own report listed all its gates green"
  - "About half the failures were defects in the new scenarios, not in the page"
root_cause: missing_workflow_step
resolution_type: workflow_improvement
severity: medium
tags: [codex-workers, browser-gates, preflight, orchestration, test-quality]
related: [docs/solutions/editor/2026-07-28-checks-that-cannot-fail.md, docs/solutions/orchestration/2026-10-05-fresh-worktree-generated-artifacts-and-legacy-generators.md]
---

# Sandboxed workers write browser scenarios they cannot run: budget a browser-capable pass for every round

## Context

Implementation workers in this repo run in a sandbox that cannot launch
Chromium or open sockets. They can write a browser scenario and syntax-check
it. They cannot watch it fail or pass. So a new scenario and the page code
it tests first meet on the host, inside the full preflight.

During the tour's comments and Try-mode work (PRs #143 through #146) this
happened on every round. The worker reported its offline gates green and
listed its browser scenarios as "written, not run." The host preflight then
failed on a browser gate. The pattern cost one extra 12-minute preflight and
one more dispatch per round, about six times in two days.

The failures split roughly in half:

- **The page was wrong.** A hidden live form sat in the Watch page's DOM. A
  disabled control was faded below the contrast floor. A no-script page
  showed a Try link that did nothing. A control measured under 44 px.
- **The scenario was wrong.** A selector also matched buttons the same
  scenario required to be visible. A call used an assertion helper the
  script does not define. A stub returned two headings where the scenario
  waited for seven. Two old assertions pinned behavior the plan had changed.

Neither kind is visible from the worker's report.

## Guidance

Treat "browser scenarios written, not run" as an open gate, and plan the
next step before the worker reports.

1. **Send the first run to a browser-capable agent, not to the preflight.**
   After a sandboxed worker changes page code or scenarios, dispatch a
   browser-capable pass whose job is: run `tools/verify_demo_tour.js` and
   `tools/verify_chat_critique.js` with `TMPDIR=/tmp`, and for each failure
   report actual against expected and say whether the page or the scenario
   is wrong. Run the full preflight after that pass is green. The Try-mode
   review fixes went this way and the new scenarios passed on their first
   real run; the rounds that went straight to preflight each needed a second
   one.
2. **Require a verdict on every failing scenario: page or scenario.** A
   fixer that may edit both will make the red go away either way. Ask for
   the actual and expected values and the reason, and read which assertions
   it rewrote. A rewritten assertion is fine when it pinned behavior the
   plan changed; say so in the pull request.
3. **Never let the fix be a weaker check.** Narrowing a selector that
   matched the wrong element is a repair. Deleting the assertion is not. Ask
   what the narrowed check still protects.
4. **Have the same pass capture screenshots, and look at them.** Green
   gates did not show a limit screen that still offered the question box,
   or a line of copy that promised controls on a links-only page. The
   screenshots did.
5. **Walk the deployed page unstubbed before release.** Every browser gate
   here runs against stubbed services. The one defect that reached DEV (a
   bot-check loader that failed for every visitor) passed all of them. See
   `docs/solutions/editor/2026-07-28-checks-that-cannot-fail.md`.

## Why This Matters

The worker's report is honest and still misleading: it lists what passed
offline, and the offline gates never load a page. An orchestrator that reads
"all gates green, browser pending" as nearly done will schedule a merge
where a debugging round belongs.

## When to Apply

Any round where a sandboxed worker touches a browser scenario or the pages
one exercises. Rounds limited to the Worker, to Python tooling, or to docs
do not need the extra pass; the offline suites cover them.

## Related

- `docs/solutions/orchestration/2026-10-05-fresh-worktree-generated-artifacts-and-legacy-generators.md`
  for the generators a fresh worktree needs before any gate means anything.
- `docs/uat/2026-12-17-demo-pr3/README.md` for the rounds this draws on.
