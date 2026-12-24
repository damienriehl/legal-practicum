# Release record for demo tour PR3 (2026-12-17)

## Summary

PR #143 adds reviewer comments to all 14 tour steps. PR #144 fixes the comment form’s human-check loader. PR #145 adds the shared hosted spend cap, restricts use of the hosted key to verified tour sessions, and adds Try mode. These changes cover U10–U12. The Worker that serves the public API is live. Production Pages still serves PR2 at `7f354048`. [Two-persona demo plan](../../plans/2026-12-16-0735-feat-two-persona-demo-plan.md)

## Commits

- **PR #143.** Reviewer comments. Merged as `e885d7ce` from head `a8f9dff5`.
- **PR #144.** Comment-form bot-check fix. Merged as `8c318eae` from head `e23e9b6b`.
- **PR #145.** Spend cap, key safety, and Try mode. Merged as `45feffd2` from head `7f37ce26`.
- **PR #146.** DEV-walk fixes for Try. Merged as `06ce8ee4` from head `d2d90f6d`. The full preflight on that head exited 0 with 28 passed, 0 failed, 0 skipped: Python tests 3,249 passed and 2 skipped, tour browser check 61 of 61, interview and critique matrix 31 of 31, layout 428 of 428, editor client 139 of 139, accessibility 0 FAIL. The first run on `608594e5` failed bundle parity because the copy change left the generated persona bundle stale; `d2d90f6d` regenerates it. DEV and the Worker were redeployed from `06ce8ee4` (Worker version `c34ff6ca-6419-4635-afc9-95a8b76b023e`). The DEV re-walk passed by 2026-12-24. See Walk 4.

## Gates

The release session recorded exit 0 and 28 passed, 0 failed, and 0 skipped on each of the three merged heads with `TMPDIR=/tmp bash tools/preflight.sh`. The branch scans found no leaks with `gitleaks`.

| Gate inside preflight | PR #143 · `a8f9dff5` | PR #145 · `7f37ce26` |
| --- | --- | --- |
| Python tests | 3,243 passed, 2 skipped | 3,249 passed, 2 skipped |
| Tour browser check | 36 of 36 passed | 58 of 58 passed |
| Interview and critique matrix | — | 31 of 31 passed |
| Layout | — | 428 of 428 passed |
| Editor client | 139 of 139 passed | 139 of 139 passed |
| Accessibility | 0 FAIL | 0 FAIL |

The table gives the detailed counts available for those two heads. PR #144 has the overall preflight result above.

## Reviews

Codex ran adversarial reviews. Every blocking finding got a test that failed before the fix. The last Try fix commit, the bot-check fix, and the DEV-walk fix had no separate re-review.

- **Comments, two rounds.** The first round found 10 issues. It led to limits before bot verification, a check tied to the comment form and its origin, bounded inbox pages and retention, and recovery that keeps a stalled draft. The second round led to larger limits for a class sharing an address and grouping IPv6 visitors by prefix. Two follow-ups remain. Attempt traffic shares the editor store, and the retry identifier is independent of any draft secret.
- **Spend counter, four rounds.** The rounds returned 16, 4, 4, and 3 findings. The fixes keep late or incomplete usage from reopening the cap, reserve across midnight when the billing day is uncertain, and carry the full reservation when a disconnected stream yields no reliable usage. The Worker now checks for a verified tour session before using the hosted key. It suppresses provider diagnostics and rejects hosted redirects. The code reserves against serialized bytes at the model’s highest rate. The live tokenizer and provider billing still need verification.
- **Try mode, two rounds.** The rounds returned 13 and 6 findings. The fixes keep visitor text out of stored replay receipts, keep status reads read-only, and put deadlines on the human check and memo submission. They preserve a draft across errors, give a lost interview answer or feedback result a recovery path, and prevent a retry from charging for the same request twice. Status checks availability by step and account for the session mint limit. The final fix restores the standalone interview’s earlier behavior.

## Privacy and claims

- **Comments.** The form accepts optional names and up to 1,000 characters. The edit-scope inbox displays comments as text, pages through 50 at a time, and keeps them for one year.
- **Try data.** The non-AI steps keep edits in the browser. Tour feedback writes no assessment audit record. The interview keeps replay metadata for recovery without storing the visitor’s text.
- **Hosted status.** No AI key is stored. `GET /v1/demo-status` answers `{"hosted":false,"limit_reached":false}`. The interview and feedback steps hide Try.
- **Pricing.** The code uses a cached reference dated 2026-11-03. Confirm prices on the provider’s live pricing page before storing the key. [Key enablement](../../prod-enable.md#enable-hosted-ai-for-the-demo-tour)

## Walkthroughs

Walks 1–3 used headed Chromium at 1280×800 and 390×844. Walk 4 used headless Chromium at the same sizes. All four used the deployed site and services.

- **Walk 1, comment form.** The first check always failed after eight seconds. The script called the provider’s ready hook on an asynchronously injected script. PR #144 fixed the loader. The browser gate’s stub now throws the same error as the provider.
- **Walk 2, comment form.** The loader produced no script error. The light-theme challenge appeared in about two seconds, and Retry stayed hidden while a challenge was open. The automated browser could not pass the interactive check. No comment completed the trip from the DEV form to the editor inbox. A person must send one DEV comment prefixed `[test]` and read it on the editing site’s Reviewer comments page before production release.
- **Walk 3, whole tour with Try.** All 14 steps landed at the top at both sizes. Try appeared on exactly 10 steps and stayed hidden on interview, feedback, rewrite, and class standing. Interview and feedback made one status read each and minted no session. Try, reload, browser Back, and “Back to the tour” worked on hours-record, grade-submission, and oral-exercise. At 390 px, 14 Watch and 10 Try states had no sideways scroll. The console logged one error, a 404 for `/favicon.ico`.

- **Walk 4, re-walk after PR #146 (recorded 2026-12-24).** All four fixes below passed at both sizes, with no page errors. With the human check deliberately blocked, the comment form kept the draft, showed Retry, disabled Send, and had no sideways scroll. The comments endpoint answered preflight with 204 for the DEV and production origins and 403 for an unrelated origin. It refused posts without a check token (403 `turnstile_failed`) and blank text (400). This walk did not test passing the human check, saving a comment, or its arrival in the editor inbox. No screenshots were kept.

Walk 3 found four defects. PR #146 fixes them:

- The case-file Try link “Watch a sample consultation” opened the full consultation page in the frame and showed “Add your key.”
- The Try line promised working controls on the draft-memo step, which offers links.
- The Watch sample banner showed a stray “Back to the tour” link.
- The address kept `?try=1` when live AI was unavailable.

### Screenshots

There are 36 JPEGs. The desktop Watch set covers all 14 steps. The browser-gate captures show states exercised against a stub. Long captures are cropped where the top of the page shows the state.

#### DEV Watch states

- Student start-week step at 1280 px. [dev-desktop-watch-student-start-week.jpg](dev-desktop-watch-student-start-week.jpg)
- Student matter selection at 1280 px. [dev-desktop-watch-student-pick-matter.jpg](dev-desktop-watch-student-pick-matter.jpg)
- Student case-file overview at 1280 px. [dev-desktop-watch-student-case-file.jpg](dev-desktop-watch-student-case-file.jpg)
- Student sample interview before playback at 1280 px. [dev-desktop-watch-student-interview.jpg](dev-desktop-watch-student-interview.jpg)
- Student draft-memo links at 1280 px. [dev-desktop-watch-student-draft-memo.jpg](dev-desktop-watch-student-draft-memo.jpg)
- Student sample feedback at 1280 px. [dev-desktop-watch-student-feedback.jpg](dev-desktop-watch-student-feedback.jpg)
- Student returned rewrite at 1280 px. [dev-desktop-watch-student-rewrite.jpg](dev-desktop-watch-student-rewrite.jpg)
- Student sample hours record at 1280 px. [dev-desktop-watch-student-hours-record.jpg](dev-desktop-watch-student-hours-record.jpg)
- Faculty course planner at 1280 px. [dev-desktop-watch-faculty-plan-course.jpg](dev-desktop-watch-faculty-plan-course.jpg)
- Faculty class setup at 1280 px. [dev-desktop-watch-faculty-class-setup.jpg](dev-desktop-watch-faculty-class-setup.jpg)
- Faculty grading step at 1280 px. [dev-desktop-watch-faculty-grade-submission.jpg](dev-desktop-watch-faculty-grade-submission.jpg)
- Faculty rewrite cycle at 1280 px. [dev-desktop-watch-faculty-rewrite-cycle.jpg](dev-desktop-watch-faculty-rewrite-cycle.jpg)
- Faculty class standing at 1280 px. [dev-desktop-watch-faculty-class-standing.jpg](dev-desktop-watch-faculty-class-standing.jpg)
- Faculty oral scoring at 1280 px. [dev-desktop-watch-faculty-oral-exercise.jpg](dev-desktop-watch-faculty-oral-exercise.jpg)
- Student case-file overview at 390 px. [dev-phone-watch-student-case-file.jpg](dev-phone-watch-student-case-file.jpg)
- Student sample interview before playback at 390 px. [dev-phone-watch-student-interview.jpg](dev-phone-watch-student-interview.jpg)
- Faculty class standing at 390 px. [dev-phone-watch-faculty-class-standing.jpg](dev-phone-watch-faculty-class-standing.jpg)
- Faculty oral scoring at 390 px. [dev-phone-watch-faculty-oral-exercise.jpg](dev-phone-watch-faculty-oral-exercise.jpg)

#### DEV Try states

- Hours record with a changed entry at 1280 px. [dev-desktop-try-hours-changed.jpg](dev-desktop-try-hours-changed.jpg)
- Grading step with a changed score at 390 px. [dev-phone-try-grade-changed.jpg](dev-phone-try-grade-changed.jpg)
- Oral exercise with a changed score at 390 px. [dev-phone-try-oral-score-changed.jpg](dev-phone-try-oral-score-changed.jpg)
- Defect found at 1280 px. The case-file sample link opened the full consultation page and showed “Add your key” inside the frame. [dev-desktop-sample-consultation-defect.jpg](dev-desktop-sample-consultation-defect.jpg)

#### DEV comment form and human check

- Comment form at 1280 px before opening the human check. [dev-desktop-comment-form.jpg](dev-desktop-comment-form.jpg)
- Comment form waiting for the human check at 1280 px. [dev-desktop-comment-checking.jpg](dev-desktop-comment-checking.jpg)
- Light-theme interactive challenge at 1280 px. [dev-desktop-comment-challenge.jpg](dev-desktop-comment-challenge.jpg)
- Failed human check with Retry available at 390 px. [dev-phone-comment-failed.jpg](dev-phone-comment-failed.jpg)
- Interactive challenge after Retry at 390 px. [dev-phone-comment-retry-challenge.jpg](dev-phone-comment-retry-challenge.jpg)

#### Browser gate with stubbed service

- Interview showing the daily limit and recorded example link at 1280 px using the gate’s stubbed service. [gate-desktop-interview-limit.jpg](gate-desktop-interview-limit.jpg)
- Interview showing the daily limit and recorded example link at 390 px using the gate’s stubbed service. [gate-phone-interview-limit.jpg](gate-phone-interview-limit.jpg)
- Interview showing the human-check timeout at 1280 px using the gate’s stubbed service. [gate-desktop-interview-timeout.jpg](gate-desktop-interview-timeout.jpg)
- Interview showing the human-check timeout at 390 px using the gate’s stubbed service. [gate-phone-interview-timeout.jpg](gate-phone-interview-timeout.jpg)
- Feedback showing seven scored headings at 1280 px using the gate’s stubbed service. [gate-desktop-feedback-seven-results.jpg](gate-desktop-feedback-seven-results.jpg)
- Feedback showing seven scored headings at 390 px using the gate’s stubbed service. [gate-phone-feedback-seven-results.jpg](gate-phone-feedback-seven-results.jpg)

#### DEV-walk fix branch captures

- Draft memo in Try with the updated line about links and controls at 1280 px. [fix-desktop-draft-memo-try.jpg](fix-desktop-draft-memo-try.jpg)
- Draft-memo links within the Try frame at 390 px. [fix-phone-draft-memo-links.jpg](fix-phone-draft-memo-links.jpg)
- Watch interview sample banner with the stray tour link removed at 1280 px. [fix-desktop-interview-watch.jpg](fix-desktop-interview-watch.jpg)

## Production deploy

- **DEV Pages.** The release session redeployed DEV after each merge on 2026-12-17.
- **Shared Worker.** The release session deployed version `c52d4697-6992-49de-8b4d-63ba48febda1` after #143 and `c5296ece-6b25-444c-a235-78873a4fedbd` after #145. The public site calls this Worker. Its spend counter, tour-only hosted path, comments endpoint, and status endpoint are live for production.
- **Production Pages.** The site still serves PR2 build `7f354048`. Its tour has neither the comment form nor Try. The production release waits on the human comment check on DEV.

> **To be completed by the release session**
>
> - DEV test comment and editor inbox confirmation — pending. Walk 4 covered everything short of the human check.
> - Production release date, source commit, previous and new Worker and Pages deployment IDs, and provenance checks — pending.
> - Production walk results and screenshots at both sizes — pending.

[Pre-user production deploy](../../pre-user-prod-deploy.md)

## Strings

### Comment form and tour end cards

- **Form.** “Leave a comment,” “Comment,” “Name (optional),” “characters remaining,” “Send,” “Retry human check,” and “Send another.”
- **Progress and confirmation.** “Checking you're human” and “Sending…” mark progress. The interactive prompt reads “Complete the check above to send.” The confirmation reads “Thank you. Your comment was sent.”
- **Validation and limits.** “Enter a comment.” “Use 1,000 characters or fewer.” “Use 80 characters or fewer for your name.” “The daily comment limit has been reached.” “Too many attempts. Try again in a few minutes.”
- **Recovery and fallback.** “The human check failed. Try again.” “This is taking too long. Your comment is still here. Try again.” “Could not send your comment. Check your connection and try again.” “Could not send your comment. Try again.” “Sending a comment needs JavaScript.”
- **Privacy.** “The project team reads comments. Your name is optional.”
- **Tour end cards.** Both paths use “Leave a comment on this step.” The Faculty card drops “A comment form is planned for this tour.”

### Editing site

- **Reviewer comments.** “Reviewer comments” in Help and on the inbox, with “Back to the editor,” “No name,” “Test,” “Newer,” and “Older.” The page says “No comments yet.” when empty and “Comments are kept for one year.”

### Try controls, stories, and fallback

- **Controls.** “Try this step,” “Back to the tour,” “Watch the recorded example,” and “Check again.”
- **Limit.** “Today's live demo limit has been reached. It resets at {time}.” The time is local to the visitor.
- **Story.** “Ask Halvard your own questions. A live AI model plays the client.” “Edit the memo or paste your own, then get live feedback.” “The controls now work on this sample. Nothing is saved.”
- **PR #146.** “The links and controls now work on this sample. Nothing is saved.” replaces the local Try line. Watch drops “Back to the tour” from the recorded sample banner.

### Interview and feedback

- **Human check.** “A quick check comes first, then you can ask your question.” “A quick check comes first, then you can get feedback.” “The check timed out. Try again.”
- **Interview recovery.** “The live interview is temporarily unavailable. Try again shortly.” “Your interview session is no longer valid. Press Send to reconnect.” “The rest of this answer was lost in transit.” “Still working on that question.” “This interview’s debrief has expired. Copy or download your transcript before starting a fresh interview.” “Start a fresh interview.”
- **Feedback.** “Your memo,” “Get feedback,” and “Feedback on your memo.” “Reading your memo. This takes about a minute.” “This is taking longer than usual. Still working.” “Your memo couldn’t be read. Your text is still here. Try again.” “That memo was already read. Change it to get new feedback.” The result uses the seven existing headings, scores such as “3 / 7,” and evidence and rationale.

### Worker responses

- **Comments.** “Invalid comment request.” “Choose a tour step.” “The comment request is too large.”
- **Hosted AI.** “The demo's daily limit has been reached.” “Live demo AI is temporarily unavailable.” “The interview must end with a user message.” “Tour feedback uses the demo AI service.” “The AI could not respond to this request. Try rephrasing it.” “The interview stream was interrupted.”
- **Try status and recovery.** “That answer was already sent.” “This memo is still being read.” “This memo was already submitted.” “A demo feedback request ID is required.” “Unknown demo step.”

## Acceptance examples covered by PR3

- **AE2.** Automated checks cover the daily limit and the Watch fallback. The live spend proof is pending.
- **AE5.** Automated checks cover comment intake and the edit-scope inbox. The human DEV check is pending.
- **AE7.** The DEV walk exercised 10 Try steps and confirmed the four hidden controls. The private-window live interview and feedback walk is pending.
- **AE8.** Automated checks cover the tour-only hosted path and key safety. The live tour is keyless. [Acceptance examples](../../plans/2026-12-16-0735-feat-two-persona-demo-plan.md#acceptance-examples)

## Open follow-ups

- **Live checks after the key arrives.** Run the spend proof with a lowered cap, confirm real cache reads, check provider billing after a canceled stream, compare provider token counts to the reserved byte bound, and walk the live interview and feedback in a private window. Record the results. [Verification Contract](../../plans/2026-12-16-0735-feat-two-persona-demo-plan.md#verification-contract)
- **Comments.** Move attempt accounting out of the editor store’s object. Bind the comment retry identifier to a draft secret.
- **Spend and replay.** Use provisional admissions to handle a double cleanup failure. Bound retention for closed-day totals. The single replay slot forgets earlier turn IDs.
- **Tour.** Each Try load fetches the frame twice. Exit wraps to its own row. An empty band sits under the interview sample before playback. `/favicon.ico` returns 404.
- **Coverage.** DEV walks used Chromium only. No screen-reader run took place.
- **Earlier releases.** PR1 and PR2 follow-ups remain open. [PR1 follow-ups](../2026-12-16-demo-pr1/README.md#open-follow-ups) · [PR2 follow-ups](../2026-12-16-demo-pr2/README.md#open-follow-ups)

## Owner actions

- Send the one DEV test comment with the `[test]` prefix and verify it in Reviewer comments.
- Confirm live provider prices and create the dedicated API key only after reading the enablement procedure. [Key enablement](../../prod-enable.md#enable-hosted-ai-for-the-demo-tour)
- Reply to the course lead’s read-only link request.
- Ask the course lead whether “lower than a four” was intended as the rewrite threshold. The plan follows the Fall 2025 handbook and uses a score below 6.
