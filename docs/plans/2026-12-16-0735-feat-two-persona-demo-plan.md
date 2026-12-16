---
title: Two-Persona Demo for the January Review - Plan
type: feat
date: 2026-12-16
topic: two-persona-demo
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
---

# Two-Persona Demo for the January Review - Plan

## Goal Capsule

- **Objective:** A reviewer who follows one link to legalpracticum.org can see, in about ten minutes and without signing in, what a semester of the practicum looks like from a student's chair and from a teacher's, and can leave comments.
- **Deadline:** Live in production by Monday, January 4, 2027. John plans to send the practicum to reviewers the week of January 11.
- **Product authority:** Damien's answers on 2026-12-16. Sources: John's emails of Dec 2, 5, 6, 11, 12, 14, and 15; Abby's replies of Dec 9–11; the Dec 9 call with John and Abby; John's Fall 2025 General Practicum handbook.
- **Scope note:** This plan covers the demo only. The design refresh, outreach letters, and the other areas under "How This Work Fits Together" are not active scope.
- **Open blockers:** None block planning. Live mode (R9–R11) waits on Damien creating an Anthropic API key.

---

## Product Contract

### Summary

Add a "Try the demo" entry to the home page that opens a guided tour with a Student path and a Faculty path.
Each step pairs a short narration with a real site screen that plays a recorded example, and a reviewer can switch any step to the live screen.
The Faculty path adds four real pages the site lacks today, and reviewers can comment at every step without editing.

### Problem Frame

John wants the practicum in front of about 40 Minnesota leaders in mid-January: the Mitchell Hamline dean and board, bar association presidents, county attorneys, past teachers, and past students. On Dec 12 he asked for a link that lets five or six trusted readers look and comment without editing.

But the site does not show what using the practicum feels like. On the Dec 9 call John said that everyone he shows it to answers, "Well, I don't get it." On Dec 15 he could not find how a student submits a paper for feedback. The public site has no sign-in, and its interview and feedback pages only run when the visitor enters their own AI key. Production holds no hosted key.

The faculty side has the larger gap. John's Dec 2 notes describe how a teacher plans a course, grades on the seven-point scale, runs rewrites, and shows each student their standing. The site states the scale on the home page and nowhere shows a teacher doing that work. The one scoring screen that exists sits behind the editor sign-in.

Reviewers will arrive cold, many on a phone, and will not create accounts or keys.

### Key Decisions

- **One demo serves the review link, the student feedback path, and the faculty material.** (session-settled: user-directed — chosen over planning those three as separate pieces: all three exist to show January reviewers how the practicum works) Governs R1–R4.
- **The demo simulates; it keeps no accounts and saves no work.** Each school that adopts the practicum runs its own copy with real sign-ins. The public site stays a demonstration. Governs R5.
- **Recorded by default, live on request.** (session-settled: user-directed — chosen over recordings only and over an all-live demo with a larger budget: every reviewer sees the same good example at no cost, and the curious can still type) Governs R6–R9.
- **The story panel sits beside real site screens.** (session-settled: user-directed — chosen over a separate hub page of screenshots and over demo-only simulated screens: reviewers see the actual product, and the faculty pages get built once) Governs R6, R7, R16.
- **Live mode runs on Damien's Anthropic account with Claude Sonnet, capped at $5 a day.** (session-settled: user-directed — chosen over asking reviewers for their own key) Governs R9–R11.
- **The Faculty path covers planning, grading, the rewrite cycle with class standing, and judging an oral exercise.** (session-settled: user-directed — all four chosen over a shorter path) Governs R16–R20.
- **Rewrites follow the Fall 2025 handbook's threshold.** (session-settled: user-directed — chosen over "below 4" from John's Dec 2 email: the handbook and the live site's scale already agree) Governs R17.
- **Reviewer comments land in the editor review queue, with no email alerts.** (session-settled: user-approved — chosen over emailing each comment: Damien, John, and Abby already read that queue) Governs R21.
- **The design refresh waits.** (session-settled: user-directed — Damien deferred Abby's fonts, colors, and theme panel) The demo uses the site's current look.

<!-- ce-section: work-relationships -->
### How This Work Fits Together

This plan covers the two-persona demo. The breakdown below is the current understanding, not a committed roadmap.

- **Design refresh.** Abby's fonts, colors, and icons, and the theme panel promised in the Dec 9 email. Can proceed independently of the demo. Prior plan: `docs/plans/2026-11-24-1130-feat-editor-theme-editing-plan.md`.
- **Outreach.** John's letters to the dean, board, faculty, and alumni, and the January online meeting. Depends on the demo, because the letters' "You may access practicum by…" line needs the demo link. Sends go out in Damien's voice and need his approval.
- **Credits.** John's Nov 26 list names people the site omits and spells one editor's name differently. Still to decide with John. Can proceed independently.
- **Exercise catalog.** John's eight tested exercises, the business-practicum exercise files, and the sample syllabus. Shares the demo's faculty planning page, which can link them once they exist. Still to decide how they map to the 20 matters.
- **Larger ideas from the Dec 9 call.** An editorial board, a phone app that walks users through short steps, and self-guided delivery. Still to decide whether any becomes work.

### Actors

- A1. **Reviewer.** A dean, board member, bar leader, county attorney, past teacher, or past student whom John invites. Arrives from a link, often on a phone, with no account and about ten minutes.
- A2. **Author-editor.** John and Abby, who edit the tour's words on the editing site and read reviewer comments.
- A3. **Owner.** Damien, who supplies the AI key, approves changes, and reads reviewer comments.

### Requirements

**Entry**

- R1. The home page of legalpracticum.org shows a "Try the demo" entry in the first screen and in the top navigation.
- R2. The entry offers two choices, Student and Faculty, each with a one-line description and its length in steps and minutes.
- R3. A reviewer reaches the first step of either path in one click and never meets a sign-in, an account form, or a request for an AI key.
- R4. A reviewer can switch between the Student and Faculty paths, or leave the demo, from any step.

**Tour behavior**

- R5. The demo saves nothing a reviewer types after they leave, and says so at the entry.
- R6. Each step shows a story panel beside a real site screen loaded with the sample case. The panel states where the step falls in the semester, what the person is doing, and why it matters.
- R7. In Watch mode, the default, the screen plays a recorded example inside the real page. The page labels it "Sample · recorded."
- R8. Each step that has a working screen offers "Try this step," which opens the same screen live with the sample case loaded, and "Back to the tour," which returns to that step.
- R9. In Try mode, the interview and the written-work feedback run on live AI that the site pays for.
- R10. All AI spending the site pays for stays at or under $5 a day in total.
- R11. When the daily amount runs out, Try mode says plainly that the demo's daily limit is reached, offers the recorded example, and does not ask for a key.
- R12. Every step has its own link, so John can point a reader at one step.
- R13. The tour works on a phone: the story panel stacks above the screen, and nothing requires sideways scrolling.

**Student path**

- R14. The Student path follows one matter, State of Meridian v. Halvard, through eight steps: start the week, pick the matter, read the case file, interview the client, draft the memo, get feedback on the seven-point scale, rewrite and resubmit, and log hours and see the practice record.
- R15. The feedback step shows written feedback under each assessment heading with a score from 1 to 7, and the rewrite step shows the changed memo and its new score.

**Faculty path**

- R16. The Faculty path runs six steps on the same matter: plan the course, set up the class, grade a submission, run the rewrite cycle, show class standing, and judge an oral exercise. Each is a real page with sample data that a school's own copy could use.
- R17. The grading and rewrite steps apply the seven-point scale as the site states it. A student may rewrite any criterion scored below 6 within one week, and a rewrite scores 6 at most.
- R18. The class-standing step shows the sample student their own results by name and the rest of the class without names.
- R19. The course-planning and class-setup steps cover the points in John's Dec 2 notes: choosing a subject and a matter that covers it, a short exercise or one client across the semester, budget and teaching assistants, class time, two-person firms whose partners act as each other's witnesses, collaboration, and that plagiarism policy belongs to the lead faculty.
- R20. The oral-exercise step scores a sample performance on the practicum's oral assessment form, the way a volunteer judge does.

**Comments**

- R21. A reviewer can leave a comment on any step without signing in and cannot edit any page. Each comment records the step and an optional name, and reaches the editor review queue.
- R22. Comment intake resists automated spam.

**Truthfulness and privacy**

- R23. All sample student work, scores, and class results are invented, and each screen that shows them says so once.
- R24. Answer keys and instructor notes never appear on the public site.
- R25. The demo claims nothing the system does not do. It makes no claim of plagiarism detection or of dates that update themselves.
- R26. No real student's, judge's, or staff member's name, grade, or contact detail from John's forwarded course materials reaches the public site or the public repository.

**Copy**

- R27. John and Abby can edit the tour's narration on the editing site like other page copy.
- R28. Every page the tour visits is free of garbled copy, including the adopter page's "government ‘ LAW FIRMS" and "A private copy that your host keeps privileged material."

### Key Flows

- F1. **Reviewer watches the Student path**
  - **Trigger:** A1 opens the link in John's letter.
  - **Steps:** A1 sees "Try the demo" on the home page and picks Student. Each step plays its recorded example. A1 moves forward and back and finishes at the practice record, where the tour offers the Faculty path.
  - **Outcome:** A1 has seen a student read a file, interview a client, draft, get scored feedback, and rewrite.
  - **Covers R1–R7, R12–R15.**
- F2. **Reviewer tries a step live**
  - **Trigger:** At the interview step, A1 picks "Try this step."
  - **Steps:** The real interview room opens with the Halvard matter loaded. A1 types a question and the client answers. A1 picks "Back to the tour" and lands on the interview step.
  - **Outcome:** A1 has used the live product without a key or an account.
  - **Covers R8–R11.**
- F3. **Reviewer walks the Faculty path and comments**
  - **Trigger:** A1 picks Faculty at the entry or at the end of the Student path.
  - **Steps:** A1 plans a course, sets up two-person firms, scores a sample memo beside the AI's draft feedback, sees the rewrite come back, views class standing, and scores an oral exercise. At the grading step A1 leaves a comment.
  - **Outcome:** A1 has seen a teacher's work across a semester. The comment sits in the editor review queue for A2 and A3.
  - **Covers R16–R22.**

```mermaid
flowchart TB
  H[Home page: Try the demo] --> P{Student or Faculty}
  P --> W[Step in Watch mode: story panel + recorded example]
  W -->|Next or Back| W
  W -->|Try this step| T[Same screen, live]
  T -->|Back to the tour| W
  T -->|Daily limit reached| W
  W -->|Comment| Q[Editor review queue]
  W -->|Switch path| P
```

### Acceptance Examples

- AE1. **Covers R3.** A reviewer in a private browser window on a phone goes from the home page to the end of both paths in Watch mode and never sees a sign-in, a key request, or an error.
- AE2. **Covers R10, R11.** Given the site has spent its $5 for the day, when a reviewer picks "Try this step" on the interview, the page says the demo's daily limit is reached and offers the recorded interview. It shows no key form.
- AE3. **Covers R17.** The sample memo scores 3 on one criterion. The rewrite step shows the one-week window and the rewritten memo scored 6. A criterion that scored 6 on the first pass offers no rewrite.
- AE4. **Covers R18.** The class-standing screen shows one named student, the sample student, and every other row without a name.
- AE5. **Covers R21.** A reviewer leaves "Could a judge score this on a phone?" on the oral-exercise step. The editor review queue shows the comment, the step, and the reviewer's name if given. No page text changes.
- AE6. **Covers R24, R25.** A search of the built public site finds no answer key, no instructor note, and no sentence claiming plagiarism detection.
- AE7. **Covers R8.** A step without a working live screen shows no "Try this step" control.

### Scope Boundaries

- **Accounts and saved work:** Out of scope. No sign-ins, student records, or stored submissions.
- **Plagiarism screening and self-updating dates:** Deferred. John asked about both on Dec 14, and neither exists.
- **A separate handbook:** Out of scope. John wrote on Dec 12, "We do not need a further handbook." His handbook points live in the Faculty path instead.
- **Sample syllabus:** Deferred until John sends the version without presenters' names and dates.
- **Notifications:** Reviewer comments send no email or push alerts.
- **Design changes:** The demo uses the current look.
- **Letters and invitations:** This plan drafts and sends nothing to reviewers.
- **Non-Anthropic live AI:** The demo's live mode uses one provider. The existing bring-your-own-key option stays as it is outside the demo.

### Dependencies / Assumptions

- **API key:** Live mode needs an Anthropic API key that Damien creates and stores as a production secret. Until then, Watch mode works and "Try this step" stays hidden on the AI steps.
- **Billing check:** No Anthropic Console sign-in or admin key exists on the home box, so no one has checked whether Damien's subscription includes API credit. Damien confirms in the Console.
- **Oral assessment forms:** John forwarded the arbitration and court-trial forms on Dec 14. Planning reads them before designing the oral-exercise step.
- **Seven-point scale:** The site's published scale wording stays as it is.

### Outstanding Questions

**Resolve Before Planning**

- None.

**Deferred to Planning**

- **Model per step:** Damien asked for Claude Sonnet. Claude Sonnet 5.5 costs $2 per million input tokens and $10 per million output tokens; Claude Haiku 5.5 costs $0.10 and $0.50. Should the interview run on Haiku and the feedback on Sonnet, so $5 covers more reviewers?
- **Oral exercise:** Does the oral step use Halvard's court trial or the Meridian arbitration matter? One matter throughout is simpler for the reviewer.
- **Step order:** Does a reviewer who starts on the Faculty path need a two-line recap of the student's work first?
- **Recorded feedback:** Only the Halvard interview has a recorded example today. Planning decides how the recorded feedback, rewrite, and oral examples get written and reviewed.
- **Comment limits:** What length and rate limits keep the review queue readable?

- **Rewrite threshold (for John):** John's Dec 2 email says a student may rewrite a score "lower than a four." The Fall 2025 handbook and the site say below 6. The demo follows the handbook, and the build does not wait on his answer.
- **Trusted-reader link (for Damien):** John's Dec 12 request for a read-only link has no reply yet. The public site is already read-only.

### Sources / Research

- **Recorded interview:** `site/platform/chat/sample-m05.json`, played by `site/platform/chat/chat.js` when the address carries `?sample=1`. This is the pattern for Watch mode.
- **Feedback page:** `site/platform/chat/critique.html` and `site/platform/chat/critique.js`. It has no recorded example.
- **Key drawer:** `site/platform/chat/byok.js` states that no hosted demo key exists.
- **Spending caps:** `app/worker/src/index.js` already splits a daily amount into a public pool ($7 default) and a demo reserve ($3 default), set in `app/worker/wrangler.jsonc`. The default model there is `claude-haiku-4-5`. Production secret names on 2026-12-16 include no `ANTHROPIC_API_KEY`.
- **Existing scoring screen:** `app/editor/assessment-review.js` and `app/worker/src/editor-review.js` record a 1–7 override with a written reason, behind the editor sign-in. `app/worker/src/editor-instructor.js` serves the instructor bundle, which holds the answer keys that R24 keeps private.
- **Existing student pages:** `site/platform/matters/`, `site/platform/record/`, `site/platform/hours/`, `site/platform/templates/`.
- **Existing faculty-facing pages:** `site/platform/getting-started/`, `site/cost-per-credit.html`, `site/platform/adopt/`.
- **Home-page comments panel:** `site/index.html` collects section reactions and copies them to the clipboard. It sends nothing to a server.
- **Scale wording:** `data/copy/front.json`, keys `practicum.scale_one` through `practicum.scale_seven`.
- **Personas:** `docs/plans/2026-09-02-1108-test-persona-uat-program-plan.md` defines the prospective reader, student, and instructor personas this demo serves.
- **Model rules:** Claude Sonnet 5.5 rejects some request settings that the current Haiku 4.5 calls may send. Planning checks Anthropic's migration notes before changing the model.
- **Layout sketches:** A private canvas shows the home-page entry and three walkthrough shapes: https://claude.ai/artifact/UQJifjnsyUV7E3iGuXNKq1. Only Damien can open it. The requirements above govern any disagreement.
- **Course materials:** John's Dec 14 forwards hold the Fall 2025 handbook and syllabus, the spring 2025 exercise files, and the oral assessment forms. They stay in Damien's mail and out of the repository (R26).
