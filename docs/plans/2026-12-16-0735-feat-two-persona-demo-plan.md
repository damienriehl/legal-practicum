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
- **Means:** Generated tour pages frame the site's existing screens and play recorded examples in them (KTD1, KTD3).
- **Target date:** Monday, January 4, 2027, ahead of John's planned send the week of January 11. Damien set quality ahead of the date on 2026-12-16: nothing ships until it passes the Verification Contract.
- **Product authority:** Damien's answers on 2026-12-16. Sources: John's emails of Dec 2, 5, 6, 11, 12, 14, and 15; Abby's replies of Dec 9–11; the Dec 9 call with John and Abby; John's Fall 2025 General Practicum handbook.
- **Scope note:** This plan covers the demo only. The design refresh, outreach letters, and the other areas under "How This Work Fits Together" are not active scope.
- **Execution profile:** Three pull requests, in order: PR1 tour frame and Student path, PR2 Faculty path, PR3 comments and live AI. Each merges from the apply daemon's checkout under its lock (`docs/direct-apply-daemon.md`), deploys to DEV, then goes to production through the lane in `docs/prod-release-operations.md`.
- **Stop conditions:** Stop and report if a preflight gate still fails after three fix attempts, if the daemon refuses a merge as diverged, if any check finds answer-key or instructor text in built output, or if a test finds the API key in a response, page, or log.
- **Who finishes:** The implementing agent builds, merges, deploys, and runs the walkthroughs under Damien's standing authorization. Damien creates the API key and stores it only after U11's Worker is deployed and verified (KTD9).
- **Open blockers:** None block any PR. U12's live checks and the Spend proof wait on the API key.

---

## Product Contract

### Summary

Add a "Try the demo" entry to the home page that opens a guided tour with a Student path and a Faculty path.
Each step pairs a short narration with a real site screen that plays a recorded example, and a reviewer can switch any step to the live screen.
The Faculty path adds five real pages the site lacks today, and reviewers can comment at every step without editing.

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
- **Live mode runs on Damien's Anthropic account, capped at $5 a day.** (session-settled: user-directed — chosen over asking reviewers for their own key) Governs R9–R11.
- **The API key stays hidden.** (session-settled: user-directed — Damien required that the key never be exposed through the public site) Governs R29.
- **The Faculty path covers planning, grading, the rewrite cycle with class standing, and judging an oral exercise.** (session-settled: user-directed — all four chosen over a shorter path) Governs R16–R20.
- **Rewrites follow the Fall 2025 handbook's threshold.** (session-settled: user-directed — chosen over "below 4" from John's Dec 2 email: the handbook and the live site's scale already agree) Governs R17.
- **Reviewer comments land on their own page on the editing site, with no email alerts.** (session-settled: user-approved — chosen over the editor review queue, which only the admin sign-in can open, and over emailing each comment) Governs R21.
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

- R5. The demo keeps nothing a reviewer types after they leave, except comments the reviewer chooses to send, and says so at the entry.
- R6. Each step shows a story panel beside a real site screen loaded with the sample case. The panel states where the step falls in the semester, what the person is doing, and why it matters.
- R7. In Watch mode, the default, the screen shows its sample state inside the real page: the recorded interview on the interview step, and labeled sample content on every other step. The interview's label reads "Sample · recorded."
- R8. Each step that has a working live screen offers "Try this step," which opens the same screen live with the sample case loaded, and "Back to the tour," which returns to that step.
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

- R21. A reviewer can leave a comment on any step without signing in and cannot edit any page. Each comment records the step and an optional name, and reaches a reviewer-comments page on the editing site that John, Abby, and Damien can open.
- R22. Comment intake resists automated spam.

**Truthfulness and privacy**

- R23. All sample student work, scores, and class results are invented, and each screen that shows them says so once.
- R24. Answer keys and instructor notes never appear on the public site.
- R25. The demo claims nothing the system does not do. It makes no claim of plagiarism detection or of dates that update themselves.
- R26. No real student's, judge's, or staff member's name, grade, or contact detail from John's forwarded course materials reaches the public site or the public repository.

**Copy**

- R27. John and Abby can edit the tour's narration on the editing site like other page copy.
- R28. Every page the tour visits is free of garbled copy, including the adopter page's "government ‘ LAW FIRMS" and "A private copy that your host keeps privileged material."

**Key safety**

- R29. Damien's API key never appears in a page, a response to a browser, a log line, or the repository.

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
  - **Steps:** A1 plans a course, sets up two-person firms, scores a sample memo beside sample draft feedback, sees the sample rewrite come back, views class standing, and scores an oral exercise. At the grading step A1 leaves a comment.
  - **Outcome:** A1 has seen a teacher's work across a semester. The comment sits on the reviewer-comments page for A2 and A3.
  - **Covers R16–R22.**

```mermaid
flowchart TB
  H[Home page: Try the demo] --> P{Student or Faculty}
  P --> W[Step in Watch mode: story panel + recorded example]
  W -->|Next or Back| W
  W -->|Try this step| T[Same screen, live]
  T -->|Back to the tour| W
  T -->|Daily limit reached| W
  W -->|Comment| Q[Reviewer-comments page]
  W -->|Switch path| P
```

### Acceptance Examples

- AE1. **Covers R3.** A reviewer in a private browser window on a phone goes from the home page to the end of both paths in Watch mode and never sees a sign-in, a key request, or an error.
- AE2. **Covers R10, R11.** Given the site has spent its $5 for the day, when a reviewer picks "Try this step" on the interview, the page says the demo's daily limit is reached and offers the recorded interview. It shows no key form.
- AE3. **Covers R17.** The sample memo scores 3 on one criterion. The rewrite step shows the one-week window and the rewritten memo scored 6. A criterion that scored 6 on the first pass offers no rewrite.
- AE4. **Covers R18.** The class-standing screen shows one named student, the sample student, and every other row without a name.
- AE5. **Covers R21.** A reviewer leaves "Could a judge score this on a phone?" on the oral-exercise step. The reviewer-comments page shows the comment, the step, and the reviewer's name if given. No page text changes.
- AE6. **Covers R24, R25.** A search of the built public site finds no answer key, no instructor note, and no sentence claiming plagiarism detection.
- AE7. **Covers R8.** A step without a working live screen shows no "Try this step" control.
- AE8. **Covers R29.** A search of every built page, every Worker response in the test suite, and the repository finds no string shaped like an Anthropic key.
- AE9. **Covers R5.** A reviewer adds an entry on the practice-record step, closes the tab, and reopens the tour. The entry is gone, and the reviewer's real practice record, if one exists in that browser, is unchanged.

### Scope Boundaries

- **Accounts and saved work:** Out of scope. No sign-ins, student records, or stored submissions.
- **Plagiarism screening and self-updating dates:** Deferred. John asked about both on Dec 14, and neither exists.
- **A separate handbook:** Out of scope. John wrote on Dec 12, "We do not need a further handbook." His handbook points live in the Faculty path instead.
- **Sample syllabus:** Deferred until John sends the version without presenters' names and dates.
- **Notifications:** Reviewer comments send no email or push alerts.
- **Design changes:** The demo uses the current look.
- **Letters and invitations:** This plan drafts and sends nothing to reviewers.
- **Non-Anthropic live AI:** The demo's live mode uses one provider. The existing bring-your-own-key option stays as it is outside the demo.

**Considered and not built**

- **Comment moderation tools.** The bot check, ceilings, and length limit bound abuse. Evidence that would change this: spam reaching the reviewer-comments page.
- **Replay autoplay and a "Watch again" control.** Playback stays reviewer-started, which the accessibility audit favors, and reloading the step replays it. Evidence that would change this: reviewers missing the Play control in walkthroughs.
- **A per-visitor share of the daily budget.** One visitor can spend the whole day's $5. The bot check, the turn limit, and the per-visitor session ceiling bound it, and other reviewers still get Watch mode. Evidence that would change this: the limit being reached on days John sends invitations.
- **Tour analytics.** Nobody asked how far reviewers get. Evidence that would change this: John asking which steps reviewers skip.

**Deferred to Follow-Up Work**

- **Schools' real grading.** The Faculty pages run on sample data. Wiring them to a school's stored submissions belongs to private-copy work.
- **Enforcing the rewrite cap in live assessments.** `app/worker/src/assessment-view.js` does not cap a rewrite at 6. The demo shows the rule; the live instrument needs its own change.

### Dependencies / Assumptions

- **API key:** Live mode needs an Anthropic API key that Damien creates and stores as a secret on the Worker the public site calls (KTD9). Until then, Watch mode works and "Try this step" stays hidden on the AI steps.
- **Billing check:** No Anthropic Console sign-in or admin key exists on the home box, so no one has checked whether Damien's subscription includes API credit. Damien confirms in the Console.
- **Oral assessment form:** John's Dec 14 form covers arbitration and court trial with seven sections, each scored 1 to 7, a point total, a letter grade, and a written critique. The sections are opening statement, direct examination, cross examination, redirect or rebuttal, evidentiary objections, closing argument, and courtroom delivery.
- **Seven-point scale:** The site's published scale wording stays as it is.

### Outstanding Questions

**Resolve Before Planning**

- None.

**Deferred to Planning**

- **Rewrite threshold (for John):** John's Dec 2 email says a student may rewrite a score "lower than a four." The Fall 2025 handbook and the site say below 6. The demo follows the handbook, and the build does not wait on his answer.
- **Trusted-reader link (for Damien):** John's Dec 12 request for a read-only link has no reply yet. The public site is already read-only.

### Sources / Research

- **Recorded interview:** `site/platform/chat/sample-m05.json`, played by `site/platform/chat/chat.js` when the address carries `?sample=1`. This is the pattern for Watch mode.
- **Feedback page:** `site/platform/chat/critique.html` and `site/platform/chat/critique.js`. It has no recorded example.
- **Key drawer:** `site/platform/chat/byok.js` states that no hosted demo key exists.
- **Spending caps:** `app/worker/src/index.js` already splits a daily amount into a public pool ($7 default) and a demo reserve ($3 default), set in `app/worker/wrangler.jsonc`. The default model there is `claude-haiku-4-5`. On 2026-12-16 neither Worker held an `ANTHROPIC_API_KEY` secret.
- **Existing scoring screen:** `app/editor/assessment-review.js` and `app/worker/src/editor-review.js` record a 1–7 override with a written reason, behind the editor sign-in. `app/worker/src/editor-instructor.js` serves the instructor bundle, which holds the answer keys that R24 keeps private.
- **Existing student pages:** `site/platform/matters/`, `site/platform/record/`, `site/platform/hours/`, `site/platform/templates/`.
- **Existing faculty-facing pages:** `site/platform/getting-started/`, `site/cost-per-credit.html`, `site/platform/adopt/`.
- **Home-page comments panel:** `site/index.html` collects section reactions and copies them to the clipboard. It sends nothing to a server.
- **Scale wording:** `data/copy/front.json`, keys `practicum.scale_one` through `practicum.scale_seven`.
- **Personas:** `docs/plans/2026-09-02-1108-test-persona-uat-program-plan.md` defines the prospective reader, student, and instructor personas this demo serves.
- **Layout sketches:** A private canvas shows the home-page entry and three walkthrough shapes: https://claude.ai/artifact/UQJifjnsyUV7E3iGuXNKq1. Only Damien can open it. The requirements above govern any disagreement.
- **Course materials:** John's Dec 14 forwards hold the Fall 2025 handbook and syllabus, the spring 2025 exercise files, and the oral assessment forms. They stay in Damien's mail and out of the repository (R26).

---

## Planning Contract

Product Contract preservation: clarified with no scope change: the Summary's page count, R7, R8, and F3 now match the step table. Changed: R5 now excepts comments a reviewer sends; R21 and its Key Decision now send comments to a reviewer-comments page, because research showed that only the admin sign-in can open the editor review queue; R29 and AE8 added for API key safety; AE9 added for R5; the deadline became a target. Damien confirmed each change on 2026-12-16.

### Key Technical Decisions

- KTD1. **The tour is a set of generated pages, one per step.** `tools/build_site.py` writes each step under `site/platform/demo/` from `data/copy/demo.json`. The step page holds the story panel, the step controls, and a same-origin frame that shows the real screen. Narration rendered this way is editable on the editing site, each step has its own address, and the narration reads without JavaScript. The editing site strips page scripts and edits only server-rendered text inside `<main>`, so narration injected by a script would break R27.
- KTD2. **Framed screens run in an embed mode.** A query flag hides the masthead, footer, and every "bring your own key" line, and forces memory-only storage. Outside the tour, each screen behaves as it does today.
- KTD3. **Watch mode reuses each screen's own renderer with a static sample file.** (session-settled: user-directed — chosen over building new simulations: the Halvard recorded interview already works) `app/chat/sample-m05.json` and the `?sample=1` path in `app/chat/chat.js` stay as they are, apart from tour-context wording. New sample modes follow that pattern on the screens that lack one. Governs R7, R14.
- KTD4. **One sample dataset feeds every sample screen.** `data/demo/halvard-sample.json` holds the invented student, the memo and its rewrite, heading scores, the class of twelve, and the oral scores. A schema validates it, and the build fails if it carries any text from the instructor bundle.
- KTD5. **Student feedback gets a new seven-point page.** The existing public feedback page scores in rubric points. The Worker's `/v1/memo-assessment` endpoint already returns 1–7 heading scores and has no public client. The new page renders that shape, with a sample mode for Watch. The competence and rewrite thresholds come from `thresholds` in `data/curriculum/assessment-instrument.json`, read at build time.
- KTD6. **Faculty pages are generated pages with their sample states rendered at build time.** A small script per page adds the interactions. Watch therefore works without JavaScript, and the pages' text is editable like any other page.
- KTD7. **Reviewer comments get their own store and endpoint.** The `suggestions` table requires a signed-in editor and a mapped page block, and the apply daemon reads it. Reviewer comments go to a separate table through a public endpoint that checks the site's bot test, a per-visitor daily ceiling, a global ceiling, and a 1,000-character limit. Holders of the edit scope read them on a new page of the editing site.
- KTD8. **The spend counter prices each model and reserves before it calls.** `app/worker/src/cost.js` prices every call at Claude Haiku 4.5 rates today, and two of the three gates check only what is already spent. The counter gets a price table keyed by model, every hosted call reserves its worst case before it runs, and one check holds the two pools' combined total to R10's cap. The day resets at midnight UTC.
- KTD9. **The key is a Worker secret, backed by a Console spend limit.** (session-settled: user-directed — chosen over any path that exposes the key through the public site) Damien creates a dedicated key in its own Anthropic workspace with a spend limit set in the Console, and stores it as the `ANTHROPIC_API_KEY` secret on `sonsteng-chat`, the Worker the public site calls. He stores it only after U11's Worker is deployed and verified, because the current code turns hosted calls on the moment the secret exists, on caps that total $10. Console limits run by calendar month, so the backstop is a monthly limit of about $155, not a daily one. No code path returns, logs, or echoes the key. Governs R29.
- KTD10. **Hosted calls choose a model by task.** (session-settled: user-approved — chosen over one model for everything: Haiku 5.5 costs a twentieth of Sonnet 5.5) The interview and its debrief run on `claude-haiku-5-5`. The seven-point feedback runs on `claude-sonnet-5-5`. The tour's feedback call runs as one Sonnet call, not the endpoint's multi-model panel. The visitor's own-key path keeps its current behavior. Governs R9, R10.
- KTD11. **The two AI steps ask the Worker whether Try is available.** A status endpoint returns two facts: whether a hosted key exists and whether today's limit is spent. Student steps 4 and 6 show, hide, or replace "Try this step" from that answer. Every other step the table marks Try: Yes always offers it. Governs R8, R11.
- KTD13. **Only tour sessions use the hosted key.** A session started from the tour carries a tour marker in its signed token. The Worker serves the hosted key to those sessions alone, and writes no assessment audit record for them. Every other visitor without a key gets today's `no_hosted_key` answer, so the screens outside the tour behave as they do now. Governs R5, R10.
- KTD14. **One Worker serves DEV and production.** Both sites call `sonsteng-chat`, which holds one spend counter and one comment store. A Worker deploy is live for production at once, so Worker tests gate every Worker deploy, and no step treats DEV as a rehearsal for Worker behavior.
- KTD12. **The work ships as three pull requests.** John's trusted readers can use the Student path before the Faculty pages are ready, and the Faculty path before comments and live AI are ready.

### High-Level Technical Design

```mermaid
flowchart TB
  Home[Home page entry] --> Step[Step page: story panel, controls, comment form]
  Step -->|frames| Screen[Real screen in embed mode]
  Screen -->|Watch| Sample[Static sample files]
  Screen -->|Try| Worker[Worker sonsteng-chat]
  Step -->|Try available?| Worker
  Step -->|send comment| Worker
  Worker -->|reserve, call, settle| Budget[Spend counter]
  Worker --> Anthropic[Anthropic API]
  Worker --> Store[Reviewer-comments store]
  Store --> EditPage[Reviewer-comments page on the editing site]
```

Each step has one screen, one Watch source, and at most one live path.

| Path · step | Screen | Watch shows | Try | Live AI |
|---|---|---|---|---|
| Student 1 · Start the week | Platform home (existing) | Static page | Yes | No |
| Student 2 · Pick the matter | Matter library (existing) | Static page | Yes | No |
| Student 3 · Read the case file | Halvard packet (existing) | Static page | Yes | No |
| Student 4 · Interview the client | Interview room (existing) | Recorded interview (existing) | Yes | Yes |
| Student 5 · Draft the memo | Deliverable templates (existing) | Sample memo | Yes | No |
| Student 6 · Get feedback | Seven-point feedback (new) | Sample scores and feedback | See Open Questions | Yes |
| Student 7 · Rewrite and resubmit | Seven-point feedback (new) | Rewrite beside the original, new score | No | No |
| Student 8 · Hours and record | Hours log and practice record (existing) | Sample entries | Yes | No |
| Faculty 1 · Plan the course | Course planner (new) | Sample course | Yes | No |
| Faculty 2 · Set up the class | Class setup (new) | Two-person firms, class time | Yes | No |
| Faculty 3 · Grade a submission | Grading (new) | Sample memo beside draft feedback | Yes | No |
| Faculty 4 · Run the rewrite cycle | Grading (new) | Returned rewrite, capped score | Yes | No |
| Faculty 5 · Show class standing | Class standing (new) | One named row, eleven unnamed | No | No |
| Faculty 6 · Judge an oral exercise | Oral scoring (new) | Completed sample form | Yes | No |

On a step marked "Try: Yes, Live AI: No," Watch shows the sample state with its controls disabled and a "Sample" label, and Try enables those controls on the same sample data. Nothing leaves the browser. Student 7 and Faculty 5 are read-only views, so they offer no Try.

Try moves through four states on the AI steps:

```mermaid
stateDiagram-v2
  [*] --> Hidden: no hosted key
  [*] --> Offered: key present, budget left
  [*] --> LimitReached: budget spent
  Offered --> Live: reviewer picks Try this step
  Live --> LimitReached: limit hit mid-conversation
  Live --> Offered: Back to the tour
  LimitReached --> Offered: midnight UTC reset
  [*] --> Hidden: status pending or failed
```

### Output Structure

```text
data/copy/demo.json              tour narration and labels (editable)
data/demo/halvard-sample.json    the one sample dataset
data/schemas/demo-sample.schema.json
app/demo/                        scripts and styles for the step pages and Faculty pages
app/chat/assessment.html         seven-point feedback page, with assessment.js
site/platform/demo/              generated: entry page, student/<step>/, faculty/<step>/
site/platform/faculty/           generated: planner, class-setup, grading, standing, oral
```

### Risks and Dependencies

- **Daemon conflicts.** The apply daemon commits to `data/copy/*.json` and regenerated `site/` files on `main` while these branches are open. Rebuild generated output after every merge from `main`, and never commit by hand in the daemon's checkout (`docs/solutions/worker/2026-10-23-apply-daemon-wedged-on-its-own-commit.md`).
- **Framing on a phone.** The interview room is laid out for a full viewport and pins its replay controls to the bottom. Inside a frame at 390 px this can produce nested scrolling. U2 owns the layout and its measurement.
- **Newer models change the request rules.** Claude Sonnet 5.5 and Claude Haiku 5.5 think by default, bill thinking as output, can return a `refusal` stop reason, and reject forced tool choice. The adapter in `app/worker/src/providers/anthropic.js` and every structured-output call site need review against Anthropic's migration notes before the model changes.
- **Automation hides bot-check dead ends.** A scripted run bypasses the bot check and once missed a stranded session in production (`docs/solutions/chat/turnstile-interactive-challenge-strands-chat-session.md`). U13 includes a human-style walk.
- **Leak nets match known text.** The instructor-leak checks match existing instructor text, a sentinel, and three filenames. Newly written sample feedback would pass unseen, so U1 adds a net for the sample dataset with a canary that proves the net can fail (`docs/solutions/editor/2026-07-28-checks-that-cannot-fail.md`).
- **Site and Worker deploy together.** The Worker bundles the generated editor map as its allowlist, so a site-only deploy leaves new blocks uneditable (`docs/solutions/editor/2026-07-28-generated-artifacts-are-not-tracked-state.md`).

### Open Questions

**Deferred to Implementation**

- **Size of the live-feedback adaptation.** `/v1/memo-assessment` runs a panel of models and stores each submission for 30 days. U12 adapts it for tour sessions per KTD10 and KTD13. If that adaptation proves large, the choice between finishing it and shipping Student step 6 Watch-only is Damien's, because R9 asks for live feedback.
- **Publishing a competent sample memo (for Damien and John).** The tour shows a Halvard memo rewritten to a 6, on a matter schools may grade. U1 writes it from public material only and shows two assessment headings' worth, not a full memo. Damien or John may prefer a full memo or a different matter.

---

## Implementation Units

| U-ID | Title | Key files | Depends on |
|---|---|---|---|
| U1 | Sample dataset and leak net | `data/demo/halvard-sample.json`, `tools/build_site.py` | — |
| U2 | Tour step pages and embed mode | `tools/build_site.py`, `data/copy/demo.json`, `app/demo/` | U1 |
| U3 | Home page entry | `tools/front-page.template.html`, `data/copy/front.json` | U2 |
| U4 | Watch mode on existing student screens | `app/chat/chat.js`, `app/record/`, `app/hours/` | U1, U2 |
| U5 | Seven-point feedback page | `app/chat/assessment.html`, `app/chat/assessment.js` | U1, U2 |
| U6 | Copy repair | `data/copy/adopt.json` | — |
| U7 | Course planner and class setup | `tools/build_site.py`, `data/copy/faculty.json` | U1, U2 |
| U8 | Grading and rewrite cycle | `tools/build_site.py`, `app/demo/` | U5, U7 |
| U9 | Class standing and oral scoring | `tools/build_site.py`, `app/demo/` | U7 |
| U10 | Reviewer comments | `app/worker/src/`, `app/demo/` | U2 |
| U11 | Spend counter, models, and key safety | `app/worker/src/cost.js`, `budget-core.js`, `byok.js` | — |
| U12 | Try mode | `app/demo/`, `app/chat/`, `app/worker/src/index.js` | U4, U5, U11 |
| U13 | Release and walkthrough | `docs/uat/` | each PR's units |

### PR1: Tour frame and Student path

Waits on: nothing.

Each PR group releases through U13's steps before the next group merges.

### U1. Sample dataset and leak net

- **Goal:** One validated, invented dataset exists for every sample screen, and the build cannot publish instructor text through it.
- **Requirements:** R23, R24, R26; KTD4.
- **Dependencies:** None.
- **Files:** `data/demo/halvard-sample.json`, `data/schemas/demo-sample.schema.json`, `tools/build_site.py`, `tools/validate_spine.py`, `tools/tests/test_demo_sample_data.py`.
- **Approach:**
  1. Write the sample student's memo, its rewrite, feedback per assessment heading, heading scores, a class of twelve, hours and record entries, and a completed oral form for the Halvard court trial.
  2. Invent every name. Use none from John's forwarded course materials.
  3. Write the memo, rewrite, and feedback from the public Halvard packet and the recorded interview only. Do not open `answer-key.md`, `instructor-notes.md`, or the concealed persona facts while writing. Show two assessment headings' worth of memo, not a full memo.
  4. Score one heading 3 on the first pass and 6 on the rewrite, and one heading 6 on the first pass.
  5. Extend `check_no_instructor_leaks` to compare the dataset and every page built from it against `data/matters/m05-dwi-meridian/exercise/answer-key.md`, `instructor-notes.md`, and the concealed persona facts.
- **Patterns to follow:** `check_no_instructor_leaks` in `tools/build_site.py`; the schema checks in `tools/validate_spine.py`; `tools/tests/test_no_committed_pii.py`.
- **Test scenarios:**
  - The dataset validates against its schema.
  - A dataset missing the rewrite fails validation with a message naming the field.
  - Covers AE6. A canary copy of the dataset holding one sentence from the answer key makes the leak check fail.
  - A canary holding a concealed persona fact makes the leak check fail.
  - Every name in the dataset is absent from a denylist kept outside the repository at a home-box path named by an environment variable. The test prints an explicit skip line when the variable is unset, and U13 runs it with the variable set.
- **Verification:** The build passes with the real dataset and fails with each canary.

### U2. Tour step pages and embed mode

- **Goal:** A reviewer can open either path, move step by step, switch paths, leave, and link to any step, on a phone or a laptop.
- **Requirements:** R2–R6, R12, R13, R27; KTD1, KTD2.
- **Dependencies:** U1.
- **Files:** `tools/build_site.py`, `data/copy/demo.json`, `app/demo/tour.js`, `app/demo/tour.css`, `tools/platform_browser_matrix.json`, `tools/persona_journeys.json`, `tools/verify_demo_tour.js`, `tools/tests/test_demo_tour.py`, `tools/tests/test_editable_coverage.py`, `tools/tests/test_editor_map_reachability.py`, `tools/preflight.sh`.
- **Approach:**
  1. Add `demo` to the copy load list and a builder that writes the entry page and one page per row of the step table.
  2. Render narration, step position, and controls from `data/copy/demo.json` as editable leaves with named JSON paths and no array indices.
  3. Each step page frames its screen with the embed flag. Back, Next, Switch path, and Exit are plain links, so they work without JavaScript.
  4. Add the embed mode to `page_shell` pages and to the app pages the tour frames.
  5. At 390 px the panel stacks above the frame, and the frame grows to its content height so only the page scrolls.
  6. On a step change, move focus to the step heading and announce the step position.
  7. The entry page states R5's promise.
  8. Back is absent on step 1 of each path. The last Student step's Next opens an end card offering the Faculty path and the home page. The last Faculty step's Next opens an end card offering the Student path, the comment form, and the home page. Switch path opens step 1 of the other path.
- **Patterns to follow:** `build_adopt` and `build_getting_started` in `tools/build_site.py`; `copy_chat_app` for shipping `app/demo/`; the block-count pins in `tools/tests/test_editable_coverage.py`.
- **Test scenarios:**
  - The build writes 15 pages under `site/platform/demo/`: the entry, 8 Student steps, and 6 Faculty steps.
  - Every step page's narration blocks appear in the editor map with a `data/copy/demo.json#…` source.
  - Covers AE1. In a private window at 390×844, a walk from the entry through all 14 steps in Watch mode meets no sign-in, no key form, and no error.
  - At 390 px no step page scrolls sideways, and the framed screen has no second vertical scrollbar.
  - Opening a Faculty step's address directly shows that step with its narration.
  - Next on Student step 8 shows the end card with a link to Faculty step 1, and step 1 of each path has no Back link.
  - On a non-AI step, the Watch state's controls are disabled and labeled "Sample," and Try enables them.
  - With JavaScript off, the narration and the Back and Next links still work.
  - A framed generated page shows no masthead, no footer, and no text containing "key".
  - Keyboard only: Tab reaches Back, Next, Switch path, and Exit in that order, and each shows a visible focus ring.
  - The accessibility audit reports no failures on any step page at baseline and large type.
- **Verification:** `tools/verify_demo_tour.js` passes in the browser gates, and the two block-count tests pass with the new pages pinned.

### U3. Home page entry

- **Goal:** The home page offers the demo in its first screen and its top navigation.
- **Requirements:** R1, R2; F1.
- **Dependencies:** U2.
- **Files:** `tools/front-page.template.html`, `data/copy/front.json`, `tools/front_copy.py`, `tools/verify_pitch.py`, `tools/tests/test_front_page_editor.py`.
- **Approach:** Add a navigation link and a hero card with Student and Faculty choices. The card's heading, two descriptions, and lengths are copy slots in `data/copy/front.json`. Add the demo addresses to the front page's allowed link list.
- **Patterns to follow:** The slot grammar and `_LINKS` list in `tools/front_copy.py`; PR #129's front-page tests.
- **Test scenarios:**
  - The built home page contains the navigation link and both choices, each linking to that path's first step.
  - At 390 px the card appears before the first section heading.
  - The card's text blocks are editable on the editing site.
  - `tools/verify_pitch.py` passes with the new section.
- **Verification:** A screenshot at 1280 px and at 390 px shows the entry in the first screen.

### U4. Watch mode on existing student screens

- **Goal:** Student steps 1–5 and 8 show their sample content inside the existing screens, with no request for a key and nothing kept.
- **Requirements:** R3, R5, R7, R14; KTD2, KTD3.
- **Dependencies:** U1, U2.
- **Files:** `app/chat/chat.js`, `app/chat/index.html`, `app/record/record.js`, `app/record/record-storage.js`, `app/record/index.html`, `app/hours/hours.js`, `app/hours/index.html`, `app/demo/sample-data.js`, `tools/build_site.py`, `tools/verify_chat_critique.js`, `app/record/verify-record.js`, `app/hours/verify-hours.js`, `tools/tests/test_platform_language_contract.py`, `tools/persona_journeys.json`.
- **Approach:**
  1. In embed mode, the recorded interview's banner reads "Sample · recorded," and its three "add your own key" lines give way to a pointer back to the tour. Outside the tour the banner keeps its current wording.
  2. Playback stays reviewer-started. The step's narration ends with a line telling the reviewer to press Play, and the pre-play screen shows the sample banner, a visible Play control, and one line on what will play.
  3. Give the practice record and the hours log a sample mode: memory-only storage, no storage chooser, sample entries loaded from a same-origin script, because both pages forbid network fetches.
  4. Sample mode never reads or writes the `sonsteng.practice-record.v1` or `sonsteng.weekly-hours.v1` keys.
  5. Generate `app/demo/sample-data.js` from U1's dataset at build time.
  6. Step 5 shows the sample memo on the templates page in embed mode.
- **Patterns to follow:** The `cfg.sample` guards in `app/chat/chat.js`; the three storage modes in `app/record/record-storage.js`.
- **Test scenarios:**
  - In embed mode the recorded interview shows "Sample · recorded" and no text containing "key".
  - Outside the tour the recorded interview still shows its current banner, and the existing language-contract test passes unchanged.
  - A recorded interview started in the tour mints no session.
  - Before Play, the interview step names the Play control in its narration and shows it on screen.
  - Covers AE9. A browser holding a real practice record opens the record step, adds an entry, and closes the tab. The stored record is byte-identical afterward.
  - The record step shows the sample entries and no storage chooser.
  - If the sample file fails to load, the step shows a one-line message and the tour's Next still works.
- **Verification:** The interview, record, and hours browser checks pass with the new cases.

### U5. Seven-point feedback page

- **Goal:** A student sees written feedback under each assessment heading with a score from 1 to 7, and sees a rewrite and its new score.
- **Requirements:** R15, R17; AE3; KTD5.
- **Dependencies:** U1, U2.
- **Files:** `app/chat/assessment.html`, `app/chat/assessment.js`, `tools/build_site.py`, `tools/verify_chat_critique.js`, `tools/tests/test_platform_language_contract.py`, `app/worker/test/assessment-thresholds.test.js`.
- **Approach:**
  1. Build a page that renders the heading cards for the response shape `/v1/memo-assessment` returns.
  2. In sample mode it renders U1's first-pass result. In rewrite view it shows the rewrite beside the original with its changes marked, and the new scores.
  3. A heading below the rewrite threshold shows the one-week window as a fixed sentence, with no countdown.
  4. Read the competence and rewrite thresholds from `thresholds` in `data/curriculum/assessment-instrument.json`, emitted into the page's data at build time.
  5. The page's content policy allows the bot-check widget, as the interview room's does, so U12 can start a session here.
  6. At 390 px the rewrite stacks under the original, each under its own heading.
- **Patterns to follow:** The card structure in `app/worker/src/assessment-view.js`; the page shell and policy of `app/chat/index.html`.
- **Test scenarios:**
  - The sample first pass shows every assessment heading with a score from 1 to 7 and feedback text.
  - Covers AE3. The heading scored 3 shows the rewrite option and the one-week sentence. The rewrite view shows that heading at 6.
  - Covers AE3. The heading scored 6 on the first pass shows no rewrite option.
  - A sample result with a rewrite score of 7 fails the build.
  - Changing a threshold in `data/curriculum/assessment-instrument.json` changes the page's behavior with no second edit.
  - At 390 px the original appears above the rewrite and the page does not scroll sideways.
  - With a screen reader, each card announces its heading, score, and whether a rewrite is open.
- **Verification:** Student steps 6 and 7 render in the tour at 390 px and 1280 px with no failures in the accessibility audit.

### U6. Copy repair

- **Goal:** No page the tour visits carries garbled copy.
- **Requirements:** R28.
- **Dependencies:** None.
- **Files:** `data/copy/adopt.json`, `tools/tests/test_page_copy_contract.py`.
- **Approach:** Repair `hero.eyebrow` and `privacy.body.p2` in `data/copy/adopt.json` with the lightest change that reads correctly, and read every page in the step table for other damage. These are John's and Abby's words, so list each changed string in the pull request.
- **Test scenarios:**
  - No copy value on a tour page contains a stray quotation mark between two capitalized words or a doubled space.
- **Verification:** The adopter page reads correctly in a screenshot, and the pull request lists the changed strings.

### PR2: Faculty path

Waits on: PR1, needed before this group can start, because its pages build on U1's dataset, U2's step pages, and U5's feedback cards.

PR2 is separate so that the Student path reaches John's trusted readers before the Faculty pages are ready.

### U7. Course planner and class setup

- **Goal:** A teacher can see how a course is planned and a class is set up.
- **Requirements:** R16, R19; KTD6.
- **Dependencies:** U1, U2.
- **Files:** `tools/build_site.py`, `data/copy/faculty.json`, `app/demo/faculty-plan.js`, `tools/platform_browser_matrix.json`, `tools/tests/test_faculty_pages.py`, `tools/tests/test_editable_coverage.py`, `tools/tests/test_editor_map_reachability.py`.
- **Approach:**
  1. The planner lists subjects and, for the chosen subject, the matters that cover it, read from `data/matters/` and `data/taxonomy/`.
  2. It offers a short exercise or one client across the semester, and links to `site/cost-per-credit.html` for budget.
  3. Class setup shows two-person firms, the rule that partners act as each other's witnesses, class time, collaboration, and the lead faculty's ownership of plagiarism policy.
  4. Budget and teaching-assistant guidance follows John's Dec 2 notes, in his words where they are clear.
  5. The build renders the sample course with "Criminal law and procedure" chosen, so the page is complete without JavaScript. The script adds a labeled subject menu and a two-option choice between a short exercise and one client across the semester, which changes the listed deliverables.
- **Patterns to follow:** `build_getting_started`; the matter-length options in `data/copy/matter-length-options.json`.
- **Test scenarios:**
  - Choosing "Criminal law and procedure" lists the Halvard matter.
  - A subject no matter covers shows a plain "no matter yet" line.
  - Switching from one client across the semester to a short exercise shortens the listed deliverables.
  - Covers AE6. Neither page contains a sentence claiming plagiarism detection.
  - With JavaScript off, both pages show the sample course and class.
  - Every paragraph on both pages is editable on the editing site.
- **Verification:** Faculty steps 1 and 2 render in the tour and pass the layout and accessibility gates.

### U8. Grading and rewrite cycle

- **Goal:** A teacher can score the sample memo beside draft feedback and see the rewrite come back.
- **Requirements:** R16, R17; AE3; KTD6.
- **Dependencies:** U5, U7.
- **Files:** `tools/build_site.py`, `data/copy/faculty.json`, `app/demo/faculty-grade.js`, `tools/tests/test_faculty_pages.py`, `tools/verify_demo_tour.js`.
- **Approach:**
  1. Show the sample memo beside the draft feedback, with U5's heading cards and a score control on each.
  2. A teacher's score changes the card's rewrite status in the page and is gone on reload, per R5.
  3. The rewrite view shows the returned rewrite and refuses a score above 6.
  4. Draft feedback comes from U1's dataset. This page never loads the instructor bundle.
  5. At 390 px the memo stacks above the feedback, each under its own heading, and every score control is at least 44 px tall.
- **Patterns to follow:** The override form in `app/editor/assessment-review.js`, for interaction only.
- **Test scenarios:**
  - Setting a heading to 5 shows the rewrite as open. Setting it to 6 shows it as closed.
  - In the rewrite view, choosing 7 is refused with a message stating the cap.
  - Reloading the page restores the sample scores.
  - At 390 px the memo appears above the feedback and the page does not scroll sideways.
  - Covers AE6. The built page contains no text from `answer-key.md` or `instructor-notes.md`.
  - Keyboard only: each score control is reachable and operable, and the status change is announced.
- **Verification:** Faculty steps 3 and 4 render in the tour and pass the browser gates.

### U9. Class standing and oral scoring

- **Goal:** A teacher can see class standing and score an oral exercise.
- **Requirements:** R16, R18, R20; AE4; KTD6.
- **Dependencies:** U7.
- **Files:** `tools/build_site.py`, `data/copy/faculty.json`, `app/demo/faculty-oral.js`, `tools/tests/test_faculty_pages.py`.
- **Approach:**
  1. Class standing shows the sample student's results by name and eleven rows without names. Narration explains that each student sees only this view.
  2. Oral scoring renders the seven sections of John's form for the Halvard court trial, each scored 1 to 7, with a point total, a letter grade, and a critique field.
  3. The Watch state shows a short written summary of the sample performance above a completed sample form. On wide screens the two sit side by side.
  4. In Try, the reviewer scores the form, the total updates, and nothing is kept.
- **Test scenarios:**
  - Covers AE4. The standing page shows exactly one named row.
  - The oral form shows seven sections, and the total equals the sum of the chosen scores.
  - An unscored section leaves the total marked incomplete.
  - At 390 px every score control is at least 44 px tall and the form does not scroll sideways.
- **Verification:** Faculty steps 5 and 6 render in the tour and pass the browser gates.

### PR3: Comments and live AI

Waits on: PR2, merge order only.

PR3 is separate so that both Watch paths reach reviewers before comments and live AI are ready.

A missing API key does not hold PR3. It releases with "Try this step" hidden on the AI steps once every gate except the Spend proof and U12's live walk passes. Those two run when the key arrives and are recorded in `docs/uat/`.

### U10. Reviewer comments

- **Goal:** A reviewer can send a comment from any step, and John, Abby, and Damien can read it.
- **Requirements:** R21, R22; AE5; KTD7.
- **Dependencies:** U2.
- **Files:** `app/worker/src/reviewer-comments.js`, `app/worker/src/index.js`, `app/worker/src/editor-store-core.js`, `app/worker/src/editor-store.js`, `app/worker/src/editor.js`, `app/worker/src/turnstile.js`, `app/worker/wrangler.jsonc`, `app/demo/tour.js`, `data/copy/demo.json`, `app/worker/test/reviewer-comments.test.js`, `tools/verify_demo_tour.js`, `docs/API-CONTRACTS.md`.
- **Approach:**
  1. Add a public endpoint that accepts a step identifier, comment text, and an optional name from the public site's origins.
  2. Require a passing bot-check token. Enforce a per-visitor daily ceiling, a global daily ceiling, and a 1,000-character limit, and accept only step identifiers the tour defines.
  3. Store comments in their own table. Add the store method and its hand-written forward in `editor-store.js` in the same commit.
  4. Add a page on the editing site, for holders of the edit scope, that lists comments newest first as text only.
  5. The form sits below the story panel on every step page and collapses on a phone until opened. Opening it runs the bot check and shows "Checking you're human" beside a disabled Send. An interactive challenge renders inline above Send. After success the form shows a confirmation line, clears the text, and offers "Send another." On failure it reports the failure and keeps the text.
  6. Add any new variable to all three blocks of `wrangler.jsonc`.
- **Patterns to follow:** `clientErrorEndpoint` in `app/worker/src/editor-endpoints.js`; `gateSessionMint` in `app/worker/src/turnstile.js`; the text-only rendering in `app/worker/src/editor-review.js`.
- **Test scenarios:**
  - Covers AE5. A comment with a name on a Faculty step appears on the reviewer-comments page with its step and name, and no page text changes.
  - An empty comment is refused in the form before any request.
  - A 1,001-character comment is refused by the Worker with a message the form shows.
  - A request with no bot-check token is refused.
  - A request from an origin outside the allowlist is refused with no cross-origin headers.
  - The request after a visitor's daily ceiling is refused with a plain message.
  - An unknown step identifier is refused.
  - A comment containing markup renders as text on the reviewer-comments page.
  - A visitor with only a public session cannot open the reviewer-comments page, and gets the same response as for a missing page.
  - John's edit-scope sign-in opens the page.
  - Offline: the form reports failure and keeps the typed text.
  - While the bot check runs, Send is disabled and the checking line shows. After a sent comment, the form shows the confirmation and an empty box.
- **Verification:** A comment sent from the tour appears on the reviewer-comments page within a few seconds. Mark the walkthrough's test comment as a test, since KTD14's single store holds real reviewers' comments too.

### U11. Spend counter, models, and key safety

- **Goal:** Hosted spending cannot pass the daily cap, each task uses its chosen model, and the key cannot leak.
- **Requirements:** R9, R10, R29; AE8; KTD8, KTD9, KTD10.
- **Dependencies:** None.
- **Files:** `app/worker/src/cost.js`, `app/worker/src/budget-core.js`, `app/worker/src/byok.js`, `app/worker/src/index.js`, `app/worker/src/providers/anthropic.js`, `app/worker/wrangler.jsonc`, `app/worker/test/cost.test.js`, `app/worker/test/budget-core.test.js`, `app/worker/test/byok.test.js`, `app/worker/test/key-safety.test.js`, `tools/tests/test_no_key_in_output.py`, `docs/prod-enable.md`.
- **Approach:**
  1. Key the price table by model, with rows for Claude Haiku 4.5, Claude Haiku 5.5, and Claude Sonnet 5.5. Haiku 5.5 has a higher price tier for prompts over 100,000 tokens. A call on an unpriced model is refused.
  2. Every hosted call reserves its worst-case cost before it runs and settles to actual cost after. A reservation that would pass the cap is refused.
  3. One check holds the two pools' combined spending to the cap. Read caps in cents, so a pool can be set to zero.
  4. The hosted path picks its model by task per KTD10.
  5. Review the adapter and every structured-output call site against Anthropic's notes for the two newer models: thinking is on by default and billed as output, a `refusal` stop reason is possible, and forced tool choice is rejected.
  6. Confirm that prompt caching still engages on the interview's system prompt, and assert a nonzero cached-read count in a test.
  7. Add a test that fails if any Worker response body, header, or log line contains the configured key or a string shaped like one, and a build test that scans `site/` and the repository for the same shape.
  8. Bind a tour marker into the session token at mint. Serve the hosted key only to sessions that carry it, per KTD13.
  9. Document in `docs/prod-enable.md`, in this order: deploy and verify this unit's Worker, create the dedicated key, set its monthly Console limit, store it as a secret. Record no value.
- **Execution note:** Start with failing tests for the three overshoot cases below, then change the counter.
- **Patterns to follow:** The reserve-and-settle path the chat endpoint already uses in `app/worker/src/budget-core.js`.
- **Test scenarios:**
  - A Sonnet 5.5 call of 1,000,000 input tokens and 100,000 output tokens is charged 300 cents.
  - A Haiku 5.5 call of 80,000 input tokens and 20,000 output tokens is charged 2 cents, rounded up from 1.8.
  - A Haiku 5.5 call whose prompt passes 100,000 tokens is priced at that model's higher tier.
  - A call on a model with no price row is refused before any upstream request.
  - With 495 cents spent, a call reserving 10 cents is refused.
  - Covers AE2. With 500 cents spent, the interview, the debrief, and the feedback endpoints each refuse with the limit error.
  - Two feedback calls arriving together with room for one: one runs and one is refused.
  - A failed upstream call releases its reservation.
  - Spending in the demo pool counts toward the same combined cap.
  - A cap set to zero disables hosted calls and does not fall back to a default.
  - At 00:00 UTC the counter starts a new day.
  - The interview's hosted request names `claude-haiku-5-5`, and the feedback request names `claude-sonnet-5-5`.
  - A visitor's own-key request still uses the visitor's chosen model and skips the counter.
  - With the key installed, a keyless interview, debrief, or feedback request from a session without the tour marker gets `no_hosted_key`.
  - A session token whose tour marker was altered after signing is rejected.
  - A response whose stop reason is `refusal` produces a plain message and is charged its actual usage.
  - Covers AE8. With a fake key configured, no response body, header, or log line in the suite contains it.
  - Covers AE8. No file under `site/` or tracked by git contains a string shaped like an Anthropic key.
- **Verification:** The Worker test suite passes, and the three overshoot tests fail on the code before this unit.

### U12. Try mode

- **Goal:** A reviewer can switch a step to the live screen and return, and always sees a clear state when live AI is unavailable.
- **Requirements:** R8, R9, R11; AE2, AE7; F2; KTD11.
- **Dependencies:** U4, U5, U11.
- **Files:** `app/worker/src/index.js`, `app/demo/tour.js`, `data/copy/demo.json`, `app/chat/chat.js`, `app/chat/assessment.js`, `app/chat/critique.js`, `tools/verify_demo_tour.js`, `tools/verify_chat_critique.js`, `app/worker/test/demo-status.test.js`.
- **Approach:**
  1. Add the status endpoint of KTD11. It returns two booleans and nothing about amounts or keys.
  2. Student steps 4 and 6 ask it on load and show, hide, or replace "Try this step" per the state diagram. The control stays hidden until the status answers, and a slow or failed status leaves it hidden with no message.
  3. Try opens the same screen in the frame without the sample flag and with the Halvard matter loaded. "Back to the tour" returns to the step in Watch mode, and browser Back does the same.
  4. Before the bot check appears, the page tells the reviewer a quick check comes first. Text typed during the check is kept.
  5. When the limit is reached mid-conversation, the reviewer's pending question stays visible, input closes, and the page offers the recorded example and "Back to the tour."
  6. In embed mode, every limit message gives the reset time, computed from midnight UTC and shown in the reviewer's local time, and mentions no key.
  7. Start the seven-point page's session through the bot check. Adapt the feedback call for tour sessions per KTD10 and KTD13: one Sonnet call inside the reservation, and no audit record.
  8. Enable Try on Student step 6 once a test shows that a tour feedback call leaves no copy of the reviewer's text in the audit store.
- **Patterns to follow:** The session mint and bot-check flow in `app/chat/chat.js`; the `cap_exceeded` handling there.
- **Test scenarios:**
  - Covers AE7. With no hosted key, the interview step shows no "Try this step" control.
  - Covers AE2. With the limit spent, picking Try on the interview shows the limit message and the recorded example, and no key form.
  - Covers AE2. The limit arriving on the third question keeps that question visible and offers "Back to the tour."
  - Covers F2. Try, one question, one answer, "Back to the tour": the reviewer lands on the interview step in Watch mode.
  - Browser Back from Try returns to the same step.
  - Text typed while the bot check runs is still in the box when the check passes.
  - The status response contains exactly two boolean fields.
  - A status response delayed five seconds, and one that fails, both leave "Try this step" hidden.
  - After a tour feedback call, the assessment audit store holds no new record.
  - A feedback call from a session without the tour marker still writes its audit record.
  - Outside the tour, the interview room's own-key drawer still opens as before.
  - A step with no live path never shows the control, whatever the status says.
- **Verification:** With the key installed, a private-window walk completes the interview and feedback steps in Try and returns to the tour. This check runs when the key arrives and does not hold PR3's release.

### U13. Release and walkthrough

- **Goal:** Each pull request reaches production only after the full gates and a real walkthrough, and the record shows the evidence.
- **Requirements:** AE1–AE9 as each PR covers them; R13.
- **Dependencies:** The units of the PR being released.
- **Files:** `docs/uat/`, `tools/persona_journeys.json`, `docs/handoffs/2026-12-16-two-persona-demo-brainstorm.md`.
- **Approach:**
  1. In a fresh worktree under `~/worktrees/`, run the generators, then the full preflight with browser gates, on the exact commit to be merged.
  2. Merge `main` into the branch in the worktree, rebuild, and run step 1's preflight on that commit.
  3. Take the daemon lock and merge only if `main` still equals the tip the branch merged. If `main` moved, release the lock and repeat from step 2.
  4. Run the Worker tests before any Worker deploy, per KTD14. Deploy the site and the Worker together.
  5. Walk both paths on DEV in a headed browser at 390×844 and 1280×800, as a first-time visitor in a private window. For PR3, complete the bot check by hand and send one comment.
  6. For PR1 and PR2, read the sample memo, rewrite, and feedback beside the answer key and confirm they give away none of its grading points.
  7. Release to production through `docs/prod-release-operations.md`, and repeat the walk there.
  8. Record commands, counts, exit status, and screenshots under `docs/uat/`.
  9. After PR3, retire the handoff file once this plan and the UAT record hold its content.
- **Test expectation:** none -- this unit runs the checks the other units define.
- **Verification:** `docs/uat/` holds a dated record for each release with the head commit, gate counts, and walkthrough screenshots.

---

## Verification Contract

| Gate | Command or method | Applies to | Done signal |
|---|---|---|---|
| Full preflight | `bash tools/preflight.sh` on the commit to merge | Every PR | Exit 0 with browser gates run |
| Worker tests | `node --test app/worker/test/*.test.js` | PR3, and any PR touching `app/worker/` | Exit 0 |
| Python tests | `python3 -m pytest tools/tests/ -q` | Every PR | Exit 0 |
| Build parity | `python3 tools/build_site.py --check` and `python3 tools/check_build_parity.py` | Every PR | Exit 0; committed `site/` matches a fresh build |
| Tour browser check | `node tools/verify_demo_tour.js`, wired into preflight | Every PR | All scenarios pass at each matrix viewport |
| Accessibility | `node tools/a11y_audit.js` | Every PR | 0 FAIL on every tour and Faculty page |
| Leak nets | `check_no_instructor_leaks` with U1's canaries | Every PR | Real dataset passes; each canary fails |
| Key safety | `tools/tests/test_no_key_in_output.py` and `app/worker/test/key-safety.test.js` | PR3 | No key-shaped string anywhere |
| Headed walkthrough | U13 step 5, on DEV then production | Every PR | Screenshots and notes in `docs/uat/` |
| Spend proof | Once, when the key arrives: lower the cap to a few cents, drive tour calls to it, then restore the cap | After PR3, on the key | Counter stops at or under the lowered cap; the Console shows matching usage; Try's outage during the proof is recorded |

---

## Definition of Done

- Every requirement R1–R29 is met in production, or the plan records why a part shipped Watch-only.
- Every acceptance example AE1–AE9 has a passing automated check or a dated walkthrough note.
- Each PR passed the full Verification Contract on its merged commit.
- Both paths complete in Watch mode on a phone and a laptop in a private window.
- The API key exists only as a Worker secret, and the key-safety checks pass.
- The pull requests list every changed or new user-facing string, including repairs to John's and Abby's words.
- `docs/uat/` records each release.
- No abandoned experiment, unused sample file, or dead code path remains in the diff.
