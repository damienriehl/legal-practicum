# Release record: demo tour Faculty path (2026-12-17 UTC)

## Summary

PR #140 and its follow-up, PR #141, replace the Faculty path's five placeholder screens with generated pages: a course planner, class setup, grading and rewrites, class standing, and oral scoring. The six-step Faculty path now shows real content on every step, and the home card no longer labels it a preview. The release covers units U7–U9 of the two-persona demo plan and its release unit, U13. Production runs commit `7f354048e8126bdfb0740cad0f4606b27c48bf2e`. [Two-persona demo plan](../../plans/2026-12-16-0735-feat-two-persona-demo-plan.md)

## Commits

- **PR #140.** The feature. Merged as `ff1deaac` from branch head `359dba56`.
- **PR #141.** The fixes from the first DEV walk. Merged as `7f354048` from branch head `1d275fb1`.
- **Merge method.** The operator merged both from the apply daemon's checkout under the daemon's lock.

## Gates

| Gate | Command | Result |
| --- | --- | --- |
| PR #140 preflight (`359dba56`) | `TMPDIR=/tmp bash tools/preflight.sh` | Exit 0. 28 passed, 0 failed, 0 skipped. |
| PR #140 tour browser check | Inside preflight | 32 of 32 passed. |
| PR #140 layout check | Inside preflight | 428 of 428 passed. |
| PR #140 accessibility audit | Inside preflight | 0 FAIL. |
| PR #140 Python tests | `python3 -m pytest tools/tests/ -q` with the private name denylist set | 3,235 passed, 1 skipped. |
| PR #140 Worker tests | Worker test suite | 1,510 passed. |
| PR #140 Node tests | Node test suite | 68 passed. |
| PR #140 secret scan | `gitleaks` over the branch's commits | Found no leaks. |
| PR #141 preflight (`1d275fb1`) | `TMPDIR=/tmp bash tools/preflight.sh` | Exit 0. 28 passed, 0 failed, 0 skipped. |
| PR #141 tour browser check | Inside preflight | 33 of 33 passed. |
| PR #141 layout check | Inside preflight | 428 of 428 passed. |
| PR #141 accessibility audit | Inside preflight | 0 FAIL. |
| PR #141 Python tests | `python3 -m pytest tools/tests/ -q` | 3,237 passed, 2 skipped. |
| PR #141 Worker tests | Worker test suite | 1,510 passed. |
| PR #141 secret scan | `gitleaks` over the branch's commits | Found no leaks. |
| PR #141 name denylist | The denylist test with the private 94-name list set | Passed. |

## Reviews

- **PR #140.** One Codex review job read the first feature commit and returned “Not ready” with ten findings: six P2 and four P3. Commit `359dba56` fixed all ten, plus two leftovers.
- **Unreviewed commits.** No separate review ran on the fix commit of PR #140 or on PR #141. The gates above and the second DEV walk cover them.
- **Review scope.** The team did not run the multi-agent review, per the owner's worker policy.

## Privacy and claims

- **Names.** No name from the private 94-name list appears in the Faculty copy or in the main content of the five pages. The only student named is the sample student, Tavren Quillfen.
- **Leak sweep.** The sweep now covers element attributes and the three Faculty scripts. Canaries prove that it fails on protected material.
- **Claims.** The pages claim no plagiarism detection, no stored grades, and no dates that update themselves.

## Decisions

- **Locked controls.** Faculty controls stay locked inside tour frames until “Try this step” ships. The standalone pages keep live controls.
- **Subject list.** A new file, `data/taxonomy/subjects.json`, lists the planner's subjects. “Administrative law” is the subject with no matter yet.
- **Dataset prose.** The sample memo, feedback, and critique come from the dataset and are not editor targets. The Student feedback page follows the same rule.
- **Semantic baseline.** The team re-pinned the baseline twice: first for the five Faculty pages, then for the planner, class setup, and grading pages after the fixes.

## Walkthroughs

Each walk used headed Chromium with a fresh context at 390×844 and 1280×800. Testers clicked through from the home page.

- **First DEV walk (build `bf003b43…`).** All 14 steps arrived at the top at both sizes, and all six Faculty frames showed real pages with locked controls. The walk found fifteen defects. The three largest: the rewrite view reopened a rewrite on returned work, the framed page's title outranked the step title, and the oral page wasted most of its frame at 1280 px. The operator held production. [First DEV notes](dev-walkthrough-notes.md)
- **Second DEV walk (build `72fbfa8d…`).** The walk re-tested the ten defects that PR #141 addressed. Nine passed outright. The oral page passed in the tour and improved standalone. All 14 steps again arrived at the top at both sizes. The walk also played the sample interview and found two chips cut off in the review at phone size. [Second DEV notes](dev2-walkthrough-notes.md)
- **Production walk (`7f354048`).** All 14 steps arrived at the top at both sizes with the heading in view. Every page response carried the release header: 146 of 146. The rewrite-cycle step showed the returned view with “This rewrite score is final.” Class standing showed one named row and eleven unnamed rows. The oral step showed seven sections, “40 out of 49,” grade B, and the full critique. The walk recorded zero page errors and zero responses with status 400 or higher. It logged five content policy errors per viewport from the analytics beacon in five Student frames. The chip defect reproduced to the pixel, and the walk traced it to code that predates this release. [Production notes](prod-walkthrough-notes.md)

### Screenshots

- **First DEV (26, prefix `dev-`).** Home, the six Faculty steps, the Faculty end card, and Student step 8 at both sizes. Standalone captures of the rewrite cap refusal and the oral “Incomplete” state at both sizes, keyboard focus on a grading score at 1280, and three Large Type captures at 390.
- **Second DEV (24, prefix `dev2-`).** The six Faculty steps and the Faculty end card at both sizes. Student step 2 and Student step 4 after playback at 390. Standalone captures of the rewrite cap refusal and class setup at both sizes, the oral page at 1280, and two Large Type captures at 390.
- **Production (15, prefix `prod-`).** `prod-390-home.jpg`, `prod-1280-home.jpg`, the six Faculty steps at arrival at both sizes (`prod-390-faculty-1-arrival.jpg` through `prod-1280-faculty-6-arrival.jpg`), and `prod-390-student-4-after-playback-review.jpg`.

## Production deploy

- **Date.** 2026-12-17 UTC. Production served the release header by 03:20 UTC, when the production walk began.
- **Previous pair.** Release `cda8ae3` ran Worker version `19c03e50-15b9-40fb-af63-0c34b55ce166` and Pages deployment `79a9fea8-d2c1-4941-8f21-0b7d2e5c6aef`.
- **New pair.** Production runs Worker version `f7e90558-fb58-488d-94c0-13cfaf5ff4c0`, activated at 100%, and Pages deployment `ee72879e`.
- **Worker provenance.** The Worker returned 204 with the release commit. `/v1/session` returned 403, as expected.
- **Pages provenance.** Pages returned 200 with the release commit on `/`, `/platform/`, a Faculty tour step, and the grading page.
- **DEV parity.** With the build stamp masked, DEV and production matched on seven pages: the planner, the oral page, the grading page, a Faculty tour step, a Student tour step, `/platform/`, and `/`.
- **DEV Worker.** DEV (`sonsteng-chat`) ran version `4b7c7a5a-a8e9-47f0-aaa1-450db6663164` for the first walk and `342e0f05-4e56-4f03-b243-1e1811b7eebc` for the second.
- **Operator.** Claude (agent session) deployed for the owner.

## Strings

Source: `git diff fca33659 7f354048 -- data/copy/`. The diff touches three files.

### Removed

- **Home card (`front.json`).** “Preview · These screens are placeholders.”
- **Tour frame (`demo.json`).** “This screen is still in development. Use the tour links to continue.”

### New (`faculty.json`, 147 lines, summarized by page)

- **Course planner.** An introduction, the “Subject” label, nine subject names (among them “Administrative law”), “Matters for this subject,” “No matter yet.,” the “Exercise length” label with its two options (“Short exercise” and “One client across the semester”), “Sample deliverables” with four deliverable names, and a “Budget and teaching assistants” card with its link, “See the cost per credit.”
- **Class setup.** An introduction and four cards: “Class time,” “Two-person law firms,” “Collaboration,” and “Plagiarism policy.” The “Organized class time” control offers “Attendance required” and “Attendance optional.” Each option shows its own sentence: “Students attend the organized class time.” or “Students may skip the organized class time and work from the exercises.”
- **Grading and rewrites.** Column headings (“Original memo excerpt,” “Draft feedback,” “Returned rewrite,” “Feedback on the rewrite”), the “Score” label with points 1 through 7, the statuses “Competent” and “Not yet competent,” and the rewrite lines: “Rewrite is open. The student may submit a rewrite within one week.,” “Rewrite closed.,” “This rewrite score is final.,” “Score not changed.,” and “A rewrite can score at most {rewrite_cap}.” Two small labels: “Evidence” and “Feedback.”
- **Class standing.** The privacy sentence (“Each student sees only this view, with their own name and the rest of the class without names.”), “Class results,” the column labels “Student” and “Points out of {maximum},” and the row labels “Your result” and “Classmate.”
- **Oral scoring.** “Sample performance” with its summary paragraph, “Trial assessment,” the “Score” label with “Unscored,” “Point total” with “{points} out of {maximum},” “Incomplete. Score all sections to see the total.,” “Letter grade” with A, B, C, D, and F, “Written feedback,” a three-line “Oral scoring scale,” and seven section headings with their criteria: Opening statement, Direct examination, Cross examination, Redirect or rebuttal, Evidentiary objections, Closing argument, and Courtroom delivery.

### Changed between PR #140 and PR #141

These strings changed on DEV only. Production never showed the first wording.

- **Planner stipend sentence.** “Even a small stipend matters. Paid teaching faculty more readily meet the standard the lead faculty sets.” became “Even a small stipend matters. Paid teaching assistants more readily meet the standard the lead faculty sets.”
- **Rewrite view rule, removed.** “The student has one week to rewrite a heading scored below {redo_eligible_below}.”
- **Added by PR #141.** The two attendance sentences, “This rewrite score is final.,” and “Score not changed.”

## Acceptance examples covered by this release

The implementation plan defines these examples. [Two-persona demo plan](../../plans/2026-12-16-0735-feat-two-persona-demo-plan.md#acceptance-examples)

- **AE1.** Testers walked both paths from the home page to the end in Watch mode on DEV and production at both sizes. They met no sign-in, key request, or page error.
- **AE3.** The Faculty grading step shows the heading scored 3 with an open one-week rewrite and the heading scored 6 with the rewrite closed. The rewrite-cycle step shows the returned work scored 6 and final.
- **AE4.** The class-standing step shows one named student, the sample student, and eleven rows without names, on DEV and production.
- **AE6.** The extended leak sweep passes on the public build, and the canaries show that it rejects protected material. No Faculty page claims plagiarism detection.
- **AE7.** No step shows a “Try this step” control yet. Faculty controls stay locked in the frames.
- **Later releases.** AE2 covers the daily limit fallback, AE5 covers reviewer comments, and AE8 covers key safety for live mode.

## Open follow-ups

From the second DEV walk and the production walk:

- **Interview review chips.** At phone width, two chips in the interview review run past the screen's right edge and lose their last words. The defect appears in the tour and on the ordinary sample interview page, and it predates this release.
- **Asset release header.** Unchanged stylesheets and scripts still report an older commit in `x-release-sha`. Their bytes match the release. Provenance checks must sample pages.
- **Home favicon.** `/favicon.ico` now answers 200 with the HTML home page and no icon.
- **Analytics beacon.** The content policy of five Student frames blocks the host's analytics beacon script and logs console errors on production.
- **Oral page standalone.** At 1280 px, the cards stop 275 px short of the right edge the other Faculty pages use.
- **Sticky masthead.** On the standalone pages, text shows through the masthead as it scrolls. The phone shows it worst.
- **Large Type.** The setting resets on every Faculty page and tour step.
- **Long Faculty steps.** On the phone, the oral step runs 6.2 screens and the rewrite-cycle step 5.2.
- **Framed cover title.** On Student step 1, the framed cover title renders larger than the step title.
- **Refusal notice.** The “Score not changed.” notice stays until that same card's score next changes.
- **Three-line heading.** At 1280 px, “Strengths and weaknesses of both sides” wraps to three lines in the grading cards, and the grade-submission step leaves empty space under the memo card.
- **Focus outline.** The step title shows its focus outline on every arrival, including mouse and touch.
- **Very long Student steps.** Start-week, pick-matter, and case-file remain very long on the phone.
- **Copy for an author's eye.** “Replay finished” reads as a command; “Skip to debrief” stays after the debrief appears; “4 is a good accomplishment with some major and minor deficiencies.”; “Cross examination” against “cross-examination”; “Tavren Quillfen (Your result)” on a Faculty-path page; “Draft feedback” names no author.

Known limits of this release:

- **Frame focus ring.** The frame's focus ring needs JavaScript.
- **Browser coverage.** Testers verified in Chromium only.
- **Screen readers.** No screen-reader run took place. The refusal notice and its hidden announcement line were measured, not heard.
- **Faculty end card.** The card still says “A comment form is planned for this tour.” The comment form comes with the next PR.

Carried from the first release record and still open:

- **Interview playback.** Playback scrolls the outer page with the transcript and ends with no tour link on screen.
- **Draft memo introduction.** The second DEV walk did not re-read the frame's description of the hidden handout templates.
- **Frame chrome.** With JavaScript off, a framed screen can regain its chrome after an in-frame anchor click.
- **Blank hours entry.** The ordinary hours page autosaves a blank entry and quarantines it as malformed on reload.
- **Daemon checkout.** The cause of the apply daemon's earlier divergence remains open.
- **Future releases.** PR3 covers comments and live AI and awaits implementation.

Record written 2026-12-17 03:31 UTC.
