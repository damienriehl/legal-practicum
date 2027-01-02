# Pre-user production deploy record

Procedure: `docs/pre-user-prod-deploy.md`. Authority: Q1 in
`docs/decisions/2026-09-02-resume-and-uat-decision-sheet.md`. One block per deploy, newest last.

```
Date (UTC): 2026-09-02 16:10–16:20
Candidate SHA: edd940634fb930bbb0a30c74a50b9d9df8dec38d (main after PR #32)
Previous Worker version / Pages deployment: 2f49415a-db5f-4a31-9d16-fe5f5015a6bd / 12465c64-8c97-4420-87ae-3b222c9f6eef (source 6837ae9)
New Worker version / Pages deployment: c788b114-f643-479c-989b-a65a7f2119a5 / 3fe768ba (https://3fe768ba.sonsteng.pages.dev)
Worker provenance: 204 + sha
Pages provenance: 200 + sha on / and /platform/
DEV/production parity: SAME except build stamp (/, /platform/, /platform/matters/, /platform/skills/)
Operator: orchestrating agent under Damien's 2026-09-02 authority
```

```
Date (UTC): 2026-09-02 17:55–18:00
Candidate SHA: 0643a54924b3fdd082f74944d131753de0dc4c06 (main after PR #34)
Previous Worker version / Pages deployment: c788b114-f643-479c-989b-a65a7f2119a5 / 3fe768ba
New Worker version / Pages deployment: cb2e029d-5e75-4cfe-83f7-62687581ee98 / dbff9a7b (https://dbff9a7b.sonsteng.pages.dev)
Worker provenance: 204 + sha (after propagation)
Pages provenance: 200 + sha on / and /platform/
DEV/production parity: DEV redeployed from origin/main by deploy/deploy-dev.sh in the same window
Operator: orchestrating agent under Damien's 2026-09-02 authority
```

```
Date (UTC): 2026-09-02 20:20–20:24
Candidate SHA: 76064635d57260faec19637f297a017fb8d7f2b1 (main after PR #37; carries PR #35 and PR #36)
Previous Worker version / Pages deployment: cb2e029d-5e75-4cfe-83f7-62687581ee98 / dbff9a7b (0643a54)
New Worker version / Pages deployment: 5cc72a1c-0ad1-45e7-af86-b1c763885c86 / 32bb3b9e (https://32bb3b9e.sonsteng.pages.dev)
Worker provenance: 204 + sha
Pages provenance: 200 + sha on /, /platform/, /platform/matters/
DEV/production parity: SAME spine-build 3c6cab1f6a10220c; DEV redeployed from origin/main by deploy/deploy-dev.sh at 20:16
Operator: Damien (ran the orchestrator's runbook script after the agent's production upload was blocked by the session's permission classifier); preconditions verified by the orchestrating agent; full preflight 21/21 on the candidate
Note: wrangler warned that EDIT_ACCESS_* and PUBLIC_* vars are defined at the top level but not under env.production.vars (pre-existing; the editor is served by the default Worker deploy, not production)
```

```
Date (UTC): 2026-09-02 21:33–21:36
Candidate SHA: 49e24f4f301ea509017d2c4dfa3105adfb7e0b2b (main after PR #40; carries PR #38 aria-live counters, PR #39 pitch contrast Remedy A, PR #40 bot-gate sequencing)
Previous Worker version / Pages deployment: 5cc72a1c-0ad1-45e7-af86-b1c763885c86 / 32bb3b9e (7606463)
New Worker version / Pages deployment: 6932fea4-cf7f-48fe-9d94-679eda21eca2 / 37a2f2f0 (https://37a2f2f0.sonsteng.pages.dev)
Worker provenance: 204 + sha
Pages provenance: 200 + sha on /, /platform/, /platform/matters/
DEV/production parity: SAME spine-build 3c6cab1f6a10220c; DEV redeployed from origin/main by deploy/deploy-dev.sh at 21:22
Operator: orchestrating agent under Damien's 2026-09-02 authority (Wrangler permission granted inline at ~21:05Z); preconditions verified: clean worktree at origin/main, full preflight 21/21 on the candidate, production dry-run clean
```

```
Date (UTC): 2026-09-07 13:25–13:27
Candidate SHA: 8601b327e74dd915d1cc5e1008cd7f9791a42a41 (main after PR #55; carries the 2026-09-03 decision cycle: PR #45 revalidation tool, #46 preflight gate 22 + DEV clean URLs, #47 red-team harness and H1 classifier, #48 apply-daemon stale-deploy guard, #49 + #51 debrief truncation and Gemini thinking budget, #52 tests, #53 UAT record, #54 solutions)
Previous Worker version / Pages deployment: 6932fea4-cf7f-48fe-9d94-679eda21eca2 / 37a2f2f0 (49e24f4)
New Worker version / Pages deployment: 5410598b-dbcd-4ed0-88f4-e07cf86fcd05 / 256a9d6d (https://256a9d6d.sonsteng.pages.dev)
Worker provenance: 204 + sha
Pages provenance: 200 + sha on /, /platform/, /platform/matters/
DEV/production parity: SAME spine-build 3c6cab1f6a10220c; DEV Worker at 3fe1050 (2026-09-06) and DEV compose at 6c6ae09 (2026-09-06)
Operator: orchestrating agent under Damien's 2026-09-02 authority, on his inline 2026-09-07 answer to ask sonsteng-magnum-opus-2026-09-07-1315-prod-promotion (J1); preconditions verified: clean worktree at origin/main, full preflight 22/22 with 44/44 persona journeys on the candidate, production dry-run clean
```

```
Date (UTC): 2026-09-19 13:25–13:29
Candidate SHA: 0159c1115e28df58b0511ba5fbbadd4f1435b4d2 (main after PR #61)
Previous Worker version / Pages deployment: 5410598b-dbcd-4ed0-88f4-e07cf86fcd05 / 256a9d6d-f4b7-403a-b821-89c52594d90f (source 8601b327e74dd915d1cc5e1008cd7f9791a42a41)
New Worker version / Pages deployment: 9830359d-1081-45ee-a921-06b11a233bbc / c97f0e28 (https://c97f0e28.sonsteng.pages.dev)
Worker provenance: 204 + candidate SHA; seven smoke checks passed (provenance, normal CSS, inherited asset names returning 404, unauthenticated editor 404, session Turnstile gate 403)
Pages provenance: 200 + candidate SHA on /, /platform/, /platform/matters/, /platform/skills/
DEV/production parity: SAME except permitted spine-build metadata on all four checked pages; no DEV deployment performed
Operator: orchestrating agent under Damien's explicit 2026-09-19 authorization to push to production
Validation: full preflight 22/22; Python 2378 passed, 1 skipped, 21693 subtests; JavaScript 1209 passed; persona journeys 44/44; layout 284/284; interview/critique 28/28; accessibility 0 failures, 85 existing warnings
Release checks: merged tree identical to tested branch; clean isolated checkout at origin/main; fresh site, persona, instructor, editor-map and history artifacts; bundle parity and leak checks passed; production dry run passed; no schema or configuration changes
Review: production-fixes-20260919 complete, ready to merge; one test-comment correction applied before commit; earlier coverage review coverage-20260919 complete
Note: Python urllib's default client received a public-site 403; curl GETs returned 200 and verified all four pages and matching provenance. Wrangler's documented DEV-only variable warnings were unchanged.
```

```
Date (UTC): 2026-09-27 15:46:55–19:19:54 (Packet D Day Zero, packet-d-2026-09-27.w6)
Candidate SHA: daea1e165f1ab56d3eeac22de3bb08ceab572726 (one commit on c317eb345360127661485e6d96faa06bdddc6071)
Previous Worker version / Pages deployment: 9830359d-1081-45ee-a921-06b11a233bbc / c97f0e28-1524-48b7-abd7-c1429923a7ba (source 0159c1115e28df58b0511ba5fbbadd4f1435b4d2)
New Worker version / Pages deployment: 52f259e1-dc1f-4141-ae1d-7212c1d51b40 / 1e41693a-624a-4b7d-9363-c77baf04947d
Worker provenance: 204 + x-release-sha: daea1e1; new version at 100%
Pages provenance: 200 + x-release-sha: daea1e1; matched on attempt 2 of bounded 60 s retry
DEV/production parity: candidate SHA on production, DEV, and editor; DEV static spine 82e13f14…2aa5 matches candidate; DEV Worker ac329f1f-3512-4402-86fe-25ea8476a7ec returned 204 + daea1e1 (previous step-1a version c8dc8485-56de-42ae-80e6-466c65ed8962)
Operator: operator under Damien's supervised Packet D authority; Damien ran live CAS forward at 19:08:52 UTC; operator ran all other steps
Validation: Phase 1 six phases PASS; Phase 2 eight verify-only phases PASS, each with production_mutations: 0; U16b strict enforcement rc 0, 1236/1236 offset dates, 522 identifier files, 368 base values, 0 old-base occurrences, 0 ERROR, 7 WARN
Release checks: opening and closing queue proofs PASS, frontier {0, unblocked}; OQ-8 page keys 73/73 against both prior SHAs, personas 59 / fact_map 59 / rubrics 20 identical; OQ-10 generated Worker inputs agree, tree clean; CAS readbacks and all-surface proof daea1e1; exact prior pair restored and intended new pair reactivated, each with inspector readback
Note: ledger-backfill-20260925 recorded once before attempt 2 for 11 legacy DEV apply batches, all ancestors of 0159c11; not re-run; history reverts remain on hold. Step 8 static deployment retried after restrictive inherited modes caused DEV 403/404 from 19:13:45 to 19:16:30 UTC; retry with umask 022 passed before DEV Worker change; production unaffected. Apply, editorial, and digest timers active/enabled; prod-release inactive/disabled; first apply tick no-op. See docs/uat/editor-publisher-matrix.md for attempt history.
```

```
Date (UTC): 2026-10-05 02:31–02:46
Candidate SHA: ac3d9fbc0c13838db6e982112cbcc25b6e0ac183 (main after PR #101; includes #98 firm exercise, #99 persuasion pitch, #100 literal-link fix, #101 brochure and firms page)
Previous Worker version / Pages deployment: 52f259e1-dc1f-4141-ae1d-7212c1d51b40 / 1e41693a-624a-4b7d-9363-c77baf04947d (source daea1e165f1ab56d3eeac22de3bb08ceab572726)
New Worker version / Pages deployment: c2aac993-92b6-48fb-9903-0ecedbf9da1e / 444c4a5c (https://444c4a5c.sonsteng.pages.dev)
Worker provenance: 204 + candidate SHA (attempt 2 of bounded retry); /v1/session 403 Turnstile gate as expected
Pages provenance: 200 + candidate SHA on /, /platform/, /brochure, /firms, /platform/templates/, /platform/firm/, /cost-per-credit
DEV/production parity: SAME except spine-build metadata on /, /platform/, /brochure, /firms, /platform/templates/ (0 differing lines otherwise)
Operator: orchestrating agent under Damien's explicit 2026-10-04 instruction ("Please push to prod") and the 2026-09-02 pre-user authority
Validation: full preflight 25/25 on a clean isolated checkout at the candidate SHA after fresh site, persona, instructor, history and editor-data generation; production dry run clean with no Access-hostname route
Release checks: tracked tree clean at origin/main after restoring the build stamp; no schema or configuration changes; Publisher release daemon remains config-off and its timer disabled
```

```
Date (UTC): 2026-10-05 (second release of the day)
Candidate SHA: 82273eb4d4170019d493c5bb7e78a38f3ac8c9c2 (main after PR #103, local-first practice record, L32 phase 1)
Previous Worker version / Pages deployment: c2aac993-92b6-48fb-9903-0ecedbf9da1e / 444c4a5c-1566-42dd-a8c4-fe85f91072c7 (source ac3d9fbc0c13838db6e982112cbcc25b6e0ac183)
New Worker version / Pages deployment: e0a95636-6e23-42be-81d9-35eba693fe6a / a5d3f538 (https://a5d3f538.sonsteng.pages.dev)
Worker provenance: 204 + candidate SHA on attempt 1; /v1/session 403 Turnstile gate as expected
Pages provenance: 200 + candidate SHA on /, /platform/, /platform/record/, /platform/chat/critique, /brochure, /firms (matched on attempt 2)
DEV/production parity: SAME except spine-build metadata on /, /platform/, /platform/record/, /platform/chat/critique
Operator: orchestrating agent under Damien's 2026-10-05 answer "Ship to PROD" (Cockpit sonsteng-magnum-opus-2026-10-05-0346-l32-recognition, qid ship-phase1) and the 2026-09-02 pre-user authority
Validation: full preflight 26/26 on a clean isolated checkout at the candidate SHA after fresh generation; production dry run clean
Release checks: tracked tree clean at origin/main after restoring the build stamp; no schema or configuration changes; no new server-side student data (records stay in the browser); Publisher release daemon remains config-off and its timer disabled
```

Date (UTC): 2026-11-24
Candidate SHA: fb679798158ae66ba82f63360c04b3b9323f0c5d (PRs #118, #119, #121, #122 plus editor applies since 82273eb)
Previous Worker version / Pages deployment: e0a95636-6e23-42be-81d9-35eba693fe6a / a5d3f538-435c-4786-bec1-b85a6efef80a (82273eb)
New Worker version / Pages deployment: 6b8d158f-43ec-48e9-81ea-ee9adb865d04 / 5155068b
Worker provenance: 204 + fb679798158ae66ba82f63360c04b3b9323f0c5d
Pages provenance: 200 + fb679798158ae66ba82f63360c04b3b9323f0c5d
DEV/production parity: SAME except build stamp (home and Module I pages, spine-build meta stripped)
Operator: Claude (orchestrating agent) under Damien's standing deploy authorization (2026-09-20, 2026-09-30) and the 2026-09-02 pre-user lane

Date (UTC): 2026-11-24
Candidate SHA: bbafaeaf5f76b5906b4929e67198a527f566ec99 (PR #124: link the public source repository)
Previous Worker version / Pages deployment: 6b8d158f-43ec-48e9-81ea-ee9adb865d04 / 5155068b (fb67979)
New Worker version / Pages deployment: 885ae127-621d-4b33-99ea-77908fcf4209 / 0217e612
Worker provenance: 204 + bbafaeaf5f76b5906b4929e67198a527f566ec99
Pages provenance: 200 + bbafaeaf5f76b5906b4929e67198a527f566ec99
DEV/production parity: adopter page links the repository on both; no "public soon" text on production
Operator: Claude (orchestrating agent) under Damien's standing deploy authorization and the 2026-09-02 pre-user lane

Date (UTC): 2026-12-10
Candidate SHA: 106f094f67f96ccda22e69354a5f6f7220e2afa0 (PRs #126-#130, including the editable front page and ink editor banner, plus editor applies since bbafaea)
Previous Worker version / Pages deployment: 885ae127-621d-4b33-99ea-77908fcf4209 / 0217e612-eb19-4005-a1cb-71d0bc33a82e (bbafaea)
New Worker version / Pages deployment: 1880e3da-b464-4c1d-bb22-883d8a7c0b67 / 2f7030f5
Worker provenance: 204 + 106f094f67f96ccda22e69354a5f6f7220e2afa0 (activation needed an explicit `<version>@100` deploy; the first `versions deploy` left 885ae127 active)
Pages provenance: 200 + 106f094f67f96ccda22e69354a5f6f7220e2afa0 on /, /platform/, /platform/matters/
DEV/production parity: SAME on /, /platform/, /platform/adopt/ (spine-build meta masked); production / equals committed site/index.html
Operator: Claude (orchestrating agent) under Damien's standing deploy authorization and the 2026-09-02 pre-user lane
Validation: full preflight on a clean checkout at the candidate: every gate passed except "python unit tests", whose 5 failures pre-exist on 75a7dcc (stale semantic-contract baseline after editor applies, Day Zero expectations, curriculum formatting-only apply, home cover subheads); production dry run clean with no Access route

Date (UTC): 2026-12-16
Candidate SHA: cda8ae399df1df9b245a32e8a26ec8de1712a193 (PRs #137 and #138: the demo tour's frame and Student path, plus editor applies since 106f094)
Previous Worker version / Pages deployment: 1880e3da-b464-4c1d-bb22-883d8a7c0b67 / 2f7030f5-35f8-434e-9cba-c4d8feb05539 (106f094)
New Worker version / Pages deployment: 19c03e50-15b9-40fb-af63-0c34b55ce166 / 79a9fea8
Worker provenance: 204 + cda8ae399df1df9b245a32e8a26ec8de1712a193 (activated with an explicit `<version>@100` deploy)
Pages provenance: 200 + cda8ae399df1df9b245a32e8a26ec8de1712a193 on /, /platform/, /platform/demo/student/interview/
DEV/production parity: SAME on /, /platform/, /platform/demo/, a Student step, a Faculty step, the feedback page, and /platform/adopt/ (spine-build meta masked)
Operator: Claude (orchestrating agent) under Damien's standing deploy authorization and the 2026-09-02 pre-user lane
Validation: full preflight 28/28 on each PR's head; headed walkthroughs on DEV and production recorded in docs/uat/2026-12-16-demo-pr1/; production dry run clean with no Access route

Date (UTC): 2026-12-17
Candidate SHA: 7f354048e8126bdfb0740cad0f4606b27c48bf2e (PRs #140 and #141: the demo tour's Faculty path, five generated pages in place of placeholders)
Previous Worker version / Pages deployment: 19c03e50-15b9-40fb-af63-0c34b55ce166 / 79a9fea8-d2c1-4941-8f21-0b7d2e5c6aef (cda8ae3)
New Worker version / Pages deployment: f7e90558-fb58-488d-94c0-13cfaf5ff4c0 / ee72879e
Worker provenance: 204 + 7f354048e8126bdfb0740cad0f4606b27c48bf2e (activated at 100%); /v1/session 403 as expected
Pages provenance: 200 + 7f354048e8126bdfb0740cad0f4606b27c48bf2e on /, /platform/, a Faculty tour step, and the grading page
DEV/production parity: SAME except build stamp on seven pages (planner, oral, grading, a Faculty tour step, a Student tour step, /platform/, /)
Operator: Claude (agent session) for the owner, under the standing deploy authorization and the 2026-09-02 pre-user lane
Validation: full preflight 28/28 on each PR's head; headed walkthroughs on DEV (twice) and production recorded in docs/uat/2026-12-16-demo-pr2/; production walk found the release header on 146 of 146 page responses

Date (UTC): 2026-12-22
Candidate SHA: 0068fb14a6dda2a6b0727301c0b51a05d4612e4d (branch `release/2026-12-21-byline`: PR #150's byline applied to 7f354048, the build production served). This departs from the "HEAD equals origin/main" precondition on purpose: `main` also holds the demo tour's comment form and Try mode, whose site release waits for one human test comment on DEV.
Previous Worker version / Pages deployment: f7e90558-fb58-488d-94c0-13cfaf5ff4c0 / ee72879e-8c84-4bbf-b77c-52189399118c (7f35404)
New Worker version / Pages deployment: production Worker unchanged / 0ae93943-07ca-41fb-9da5-ee4efcf3ff2e
Shared Worker (`sonsteng-chat`): 9a39f59b-e8d4-44a8-a3ef-7f9ac6d3ccc1 -> 73e09243-a4c2-437c-91db-971cbe570fe8, built from `main` at 52f619bc to refresh the editor map; no Worker source changed
Worker provenance: 204 + 7f354048e8126bdfb0740cad0f4606b27c48bf2e (unchanged)
Pages provenance: 200 + 0068fb14a6dda2a6b0727301c0b51a05d4612e4d on seven pages; one served the previous build for a few minutes, then matched
DEV/production parity: not compared; DEV runs `main`, which holds unreleased demo work. All 104 production HTML pages return 200 without the earlier credit.
Operator: Claude (agent session) for the owner, under the standing deploy authorization and the 2026-09-02 pre-user lane
Validation: full preflight 28/28 on the candidate; 98 changed site files differ from 7f354048 only in the byline and build stamps

```
Date (UTC): 2027-01-02
Candidate SHA: eca5d0d48a054a8c304c0173796eb220cec2a3a7 (branch `release/2027-01-01-demo-popups`: the demo walk-through pop-ups applied to 0068fb14, the build production served). Departs from the "HEAD equals origin/main" precondition on purpose, as on 2026-12-22: `main` also holds the unreleased comment form and Try mode.
Previous Worker version / Pages deployment: f7e90558-fb58-488d-94c0-13cfaf5ff4c0 / 0ae93943-07ca-41fb-9da5-ee4efcf3ff2e (0068fb1)
New Worker version / Pages deployment: production Worker unchanged / 12da4552-b33a-41af-9926-abf60ad445f2
Shared Worker (`sonsteng-chat`): unchanged
Pages provenance: 200 + eca5d0d48a054a8c304c0173796eb220cec2a3a7 on seven pages
Release content: 219 of 225 live files match the commit byte for byte; the other six are matter pages where Cloudflare's email obfuscation rewrites one address. No comment form or Try markers on any live file.
DEV/production parity: not compared; DEV runs the pop-ups on top of `main`
Operator: Claude (agent session) for the owner, on his 2027-01-01 "Yes" to releasing the pop-ups
Validation: full preflight 27/28 on the candidate; the demo tour gate failed only its Browser Back check and passed 42/42 on a rerun of the same commit. Chromium reported `IgnoreEventAndEvict` (circumstantial) in 5 of 14 isolated runs of that check; the tested pages differ from the previous production build only in the build stamp, and `main` fails the same way. Signed-out production walk passed on both paths at 390 and 1280 px.
Lane note: the demo link went to outside reviewers on 2026-12-31. This procedure expires at the first real user, so the owner should settle whether reviewers count before the next release.
```
