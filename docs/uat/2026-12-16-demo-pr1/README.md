# Release record: demo tour frame and Student path (2026-12-16)

## Summary

PR #137 and its follow-up, PR #138, put the “Try the demo” tour on the public site with a home page card. The eight-step Student path follows *State of Meridian v. Halvard*. The six-step Faculty path labels its screens as placeholders until the next release. Production runs commit `cda8ae399df1df9b245a32e8a26ec8de1712a193`.

## Commits

- **PR #137.** Merged as `92d9a095` from branch head `8e4c2f25`.
- **PR #138.** Merged as `cda8ae39` from branch head `e182f137`.

## Gates

| Gate | Command | Result |
| --- | --- | --- |
| PR #137 preflight (`8e4c2f25`) | `TMPDIR=/tmp bash tools/preflight.sh` | Exit 0. 28 passed, 0 failed, 0 skipped. |
| PR #137 Python tests | `python3 -m pytest tools/tests/ -q` | 3,182 passed, 2 skipped. |
| PR #137 tour browser check | `node tools/verify_demo_tour.js` | 24 of 24 passed. |
| PR #137 accessibility audit | `node tools/a11y_audit.js` | 0 FAIL across 109 page and mode cases and 60 frame audits. |
| PR #138 preflight (`e182f137`) | `TMPDIR=/tmp bash tools/preflight.sh` | Exit 0. 28 passed, 0 failed, 0 skipped. The run used the identical working tree before the commit. |
| PR #138 Python tests | `python3 -m pytest tools/tests/ -q` | 3,186 passed, 2 skipped. |
| PR #138 Worker tests | `node --test test/*.test.js` from `app/worker/` | 1,510 passed. |
| PR #138 tour browser check | `node tools/verify_demo_tour.js` | 27 of 27 passed. The pre-fix build passed 8 of 27. |
| Secret scan of both branches | `gitleaks git --log-opts="origin/main..HEAD"` for each branch, with the home box's publish-gate rules | Found no leaks. |
| Name denylist | `python3 -m pytest tools/tests/test_demo_sample_data.py -q` with `SONSTENG_DEMO_NAME_DENYLIST` set to a private 94-name list from the course materials | 23 passed, 0 skipped. No listed name appears in the sample data, tour copy, feedback page, or sample script. The only site-wide matches are the four publicly credited authors and editors in the footer byline. |
| Leak guard | `python3 -m pytest tools/tests/test_demo_sample_data.py -q` | The real dataset passes. Each canary fails the build. The canaries cover the answer key, instructor notes, concealed and rapport-gated persona facts, and short instructor sentences. |

## Reviews

- **PR #137.** An independent Codex review of the diff returned “Not ready” with eleven findings. The team fixed ten before merge and deferred the JavaScript-off frame issue listed below.
- **PR #138.** A second Codex review of the first two commits returned “Ready with fixes” with one P1 and three P2 findings. The team fixed all four before merge.
- **Review scope.** Each review ran as a single Codex job under the repo owner's worker policy. The team did not run the full multi-agent CE review.

## Sample memo check

The team read the sample memo, rewrite, and feedback beside the Halvard answer key. The first draft stated two grading discriminators from the key and modeled one of its listed errors. The shipped excerpt models craft through open questions with record cites. It includes no weighing or strategy. The owner confirmed that choice on 2026-12-16.

## Walkthroughs

Each walk used headed Chromium with a fresh context at 390×844 and 1280×800. Testers clicked through from the home page.

- **First DEV walk (`92d9a095`).** All 14 steps loaded their frames. At phone size, 13 of 14 steps landed past the story panel. The hours-and-record step landed at its second frame at both sizes. Tour links appeared only at the top, and the Comments button covered the home card's last line on the phone. The operator held production. The two `dev1-before-*.jpg` screenshots show the phone arrival and home card overlap. [First DEV notes](dev1-walkthrough-notes.md)
- **Second DEV walk (`cda8ae39`).** All 14 steps arrived at the top at both sizes. The hours-and-record step landed at its story panel, each step offered links below its frames, and the Comments button cleared the home card text. The walk confirmed all four fixes. [Second DEV notes](dev2-walkthrough-notes.md)
- **Production walk (`cda8ae39`).** All 14 steps arrived at the top at both sizes. The home page and every tour step returned the release header for `cda8ae39`. The walk recorded zero page errors and zero HTTP responses with status 400 or higher. The read-only run blocked analytics POSTs, and the embedded screens also logged the content policy errors below. [Production notes](prod-walkthrough-notes.md)

### Screenshots

- **First DEV, phone.** `dev1-before-390-home.jpg`, `dev1-before-390-student-1-arrival.jpg`.
- **Second DEV, phone.** `dev2-390-home.jpg`, `dev2-390-student-1-start-week-arrival.jpg`, `dev2-390-student-3-case-file-bottom-nav.jpg`, `dev2-390-student-4-interview-after-play.jpg`, `dev2-390-student-5-draft-memo-arrival.jpg`, `dev2-390-student-6-feedback-arrival.jpg`, `dev2-390-student-8-hours-record-arrival.jpg`, `dev2-390-student-end-card.jpg`, and `dev2-390-faculty-1-plan-course-arrival.jpg`.
- **Second DEV, desktop.** `dev2-1280-home.jpg`, `dev2-1280-keyboard-arrival-heading-focus.jpg`, `dev2-1280-student-1-start-week-arrival.jpg`, `dev2-1280-student-4-interview-after-play.jpg`, `dev2-1280-student-7-rewrite-arrival.jpg`, and `dev2-1280-student-8-hours-record-arrival.jpg`.
- **Production, phone.** `prod-390-home.jpg`, `prod-390-student-1-start-week-arrival.jpg`, `prod-390-student-6-feedback-arrival.jpg`, `prod-390-student-end-card.jpg`, and `prod-390-faculty-3-grade-submission-arrival.jpg`.
- **Production, desktop.** `prod-1280-home.jpg`, `prod-1280-student-4-interview-after-play.jpg`, and `prod-1280-student-8-hours-record-arrival.jpg`.

## Production deploy

- **Previous pair.** Release `106f094` ran Worker version `1880e3da-b464-4c1d-bb22-883d8a7c0b67` and Pages deployment `2f7030f5-35f8-434e-9cba-c4d8feb05539`.
- **New pair.** Production runs Worker version `19c03e50-15b9-40fb-af63-0c34b55ce166` and Pages deployment `79a9fea8`. [Pages deployment](https://79a9fea8.sonsteng.pages.dev)
- **Provenance.** The Worker returned 204 with the release commit. Pages returned 200 with the same commit on `/`, `/platform/`, and `/platform/demo/student/interview/`.
- **DEV parity.** With the build stamp masked, DEV and production matched on `/`, `/platform/`, `/platform/demo/`, a Student step, a Faculty step, the feedback page, and `/platform/adopt/`. DEV ran Worker version `6f677047-b84c-45da-9c59-1ca8296f7e07` after the follow-up.

## Acceptance examples covered by this release

The implementation plan defines these examples. [Two-persona demo plan](../../plans/2026-12-16-0735-feat-two-persona-demo-plan.md#acceptance-examples)

- **AE1.** Testers walked both paths from the home page to the end in Watch mode on DEV and production at both sizes. They encountered no sign-in, key request, or tour error.
- **AE3.** The feedback and rewrite steps show the issues score moving from 3 to 6 out of 7 after a one-week rewrite window. The criterion that started at 6 offers no rewrite.
- **AE6.** The public build passes the leak guard. The canaries show that the guard rejects protected material. The release makes no plagiarism-detection claim.
- **AE7.** No step shows a “Try this step” control yet.
- **AE9.** An automated check confirms that an existing practice record stays byte-identical after a sample visit. The shipped sample shows read-only entries.
- **Later releases.** AE2 covers the daily limit fallback, AE4 covers class standing, AE5 covers reviewer comments, and AE8 covers key safety for live mode.

## Also done in this session

- **Apply queue.** The daemon had refused every run since 2026-12-14 as “diverged.” A session had left six unpushed handoff commits in the daemon checkout. The operator scanned and pushed those commits under the daemon lock. The daemon then resumed applying the queue. The operator reported eight queued suggestions. Git labels the resulting batch commit `6f4f7284` as six suggestions. The cause remains open.
- **Editor test race.** `app/editor/verify-editor.js` polled during a reload and failed about one run in five. PR #138 fixed the test race. The editor kept the draft during the reload.
- **Pre-existing failures.** PR #137 cleared four tests that already failed on `main`. They covered the Day Zero converter, the cover byline character, and the semantic baseline.

## Open follow-ups

- **Interview playback.** Playback scrolls the outer page with the transcript and ends with no tour link on screen.
- **Hours-and-record heading.** At 1280 px, the long heading pushes the top links to the fold.
- **Draft memo introduction.** The frame still describes the hidden handout templates.
- **Frame chrome.** With JavaScript off, a framed screen can regain its chrome after an in-frame anchor click.
- **Blank hours entry.** The ordinary hours page autosaves a blank entry and quarantines it as malformed on reload.
- **Home favicon.** `/favicon.ico` returns 404 on the home page.
- **Analytics beacon.** The embedded screens' content policy blocks the host's analytics beacon script and logs console errors on production.
- **Browser coverage.** Testers verified arrival behavior in Chromium only.
- **Daemon checkout.** The cause of the divergence remains open. A session committed handoffs inside the daemon checkout.
- **Future releases.** PR2 covers the Faculty path. PR3 covers comments and live AI. Both await implementation.
