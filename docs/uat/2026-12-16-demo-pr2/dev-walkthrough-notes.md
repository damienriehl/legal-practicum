# DEV walkthrough — "Try the demo" tour, Faculty pages (2026-12-16)

Site: https://sonsteng-dev.damienriehl.com/ (build meta `spine-build` bf003b43…, read from a tour page). Browser: Playwright 1.65.0, Chromium, **headed** on the available display (no `xvfb-run` needed; `TMPDIR=/tmp`), fresh context per viewport (390x844 with touch, 1280x800). Navigation by clicking real links from the home page: the masthead "Try the demo" link, then the card's Student and Faculty links. Each step was measured about 1.6 s after its load event. Screenshots use the prefix `dev-`.

Measurement caveats:

- Headed desktop Chromium draws a classic 15 px scrollbar, so the layout width was 375 px in the 390 px window and 1265 px in the 1280 px window. A real phone uses overlay scrollbars.
- The Faculty step screenshots are full-page captures. At 390 the capture shows a blank band below the footer on five of the six steps. A live measurement found no such band (document height equals footer bottom on every page checked, and scrolling to the end puts the footer at the viewport bottom). Treat the band as a capture artifact.
- The larger JPEGs were recompressed (quality 30–42) to keep the set under 2 MB. Every image was read before recompression.
- "Failed requests" counts what the network listener saw. The `/favicon.ico` 404 shows only as a console error, as in the earlier walks.

Arrival rule: step 1 by the entry link; even steps by the bottom ("Continue the tour") Next; odd steps by the top Next. On Faculty steps 1–5 the other Next and its Back were clicked first (there and back), so all four links were used on the way.

## 390 px viewport

Home: demo card top 420 px, bottom 775 px at scroll 0. The line "Preview · These screens are placeholders." is gone (no "Preview ·" and no "placeholders" anywhere on the page). Card text: "Try the demo", the privacy sentence, Student (8 steps · about 6 minutes), Faculty (6 steps · about 4 minutes). Masthead "Try the demo" link: scrolls to the card (card top at 76 px). Sideways scroll: none.

| Step | Arrived by | scrollY | Position + heading in view | Title size / lines | Page height (px) | Sideways scroll | Frame own scrollbar | Bottom nav ok | Problems |
|---|---|---|---|---|---|---|---|---|---|
| Student 1 start-week | entry link | 0 | yes | 32 px / 1 | 13972 | no | no | yes | very long page |
| Student 2 pick-matter | bottom Next | 0 | yes | 32 px / 1 | 13881 | no | no | yes | very long page |
| Student 3 case-file | top Next | 0 | yes | 32 px / 1 | 60067 | no | no | yes | very long page |
| Student 4 interview | bottom Next | 0 | yes | 32 px / 1 | 1884 | no | no | yes | Play not re-tested |
| Student 5 draft-memo | top Next | 0 | yes | 32 px / 1 | 2722 | no | no | yes | frame intro still describes six handout templates |
| Student 6 feedback | bottom Next | 0 | yes | 32 px / 1 | 2826 | no | no | yes | — |
| Student 7 rewrite | top Next | 0 | yes | 32 px / 1 | 4719 | no | no | yes | — |
| Student 8 hours-record | bottom Next | 0 | yes | 32 px / 2 | 8021 | no | no | yes | — |
| Faculty 1 plan-course | entry link | 0 | yes | 32 px / 1 | 3161 | no | no | yes | "One client across the semester" cut off in its select |
| Faculty 2 class-setup | bottom Next | 0 | yes | 32 px / 1 | 2860 | no | no | yes | — |
| Faculty 3 grade-submission | top Next | 0 | yes | 32 px / 1 | 3482 | no | no | yes | — |
| Faculty 4 rewrite-cycle | bottom Next | 0 | yes | 32 px / 1 | 4621 | no | no | yes | long: bottom links 4.6 screens down |
| Faculty 5 class-standing | top Next | 0 | yes | 32 px / 1 | 2199 | no | no | yes | — |
| Faculty 6 oral-exercise | bottom Next | 0 | yes | 32 px / 1 | 5258 | no | no | yes | longest Faculty step: 6.2 screens |

No title broke a word across lines on any of the 14 steps. The title is the only `h1` of the outer page and keeps focus on arrival. But the framed page's own title renders at 44.8 px, 40 % larger than the 32 px step title (see Defects 2).

Faculty frames at 390 (frame width 340 px):

| Step | Frame source | Frame height (px) | Real content | "Sample" label / notice | Controls (all disabled) | Masthead / footer in frame | Sideways scroll in frame | Inner scrollbar / clipped | Specific check |
|---|---|---|---|---|---|---|---|---|---|
| 1 plan-course | `faculty/planner/` | 1949 | yes | 1 / 1 | 2 of 2 | none | no | no / no | 4 matters, 4 deliverables, 5 links without `href` |
| 2 class-setup | `faculty/class-setup/` | 1613 | yes | 1 / 1 | 1 of 1 | none | no | no / no | four cards |
| 3 grade-submission | `faculty/grading/` | 2270 | yes | 1 / 1 | 2 of 2 | none | no | no / no | first-pass view; scores 3 and 6 |
| 4 rewrite-cycle | `faculty/grading/?rewrite=1` | 3409 | yes | 1 / 1 | 2 of 2 | none | no | no / no | returned-rewrite view shown, first-pass view hidden; scores 6 and 6; cap sentence present |
| 5 class-standing | `faculty/standing/` | 987 | yes | 1 / 1 | 0 | none | no | no / no | 12 rows: 1 named (Tavren Quillfen), 11 "Classmate" |
| 6 oral-exercise | `faculty/oral/` | 4011 | yes | 1 / 1 | 9 of 9 | none | no | no / no | 7 sections; "40 out of 49"; letter grade B; critique box 432 / 432 px (no inner scroll) |

No frame contains "still in development". The Large Type button and skip link are hidden inside every frame. Smallest text in a frame: 11.84 px (the uppercase "Evidence" / "Feedback" labels and the table header).

Other checks:

- Student end card (bottom Next on step 8): shown, heading "You’ve finished the Student path.", focus on the end heading, card at viewport y 12–266, links: Start the Faculty path, Return to the home page. Hidden before the click. "Start the Faculty path" led to FACULTY STEP 1 OF 6 at scrollY 0.
- Faculty end card (top Next on step 6): shown, heading "You’ve finished the Faculty path.", sentence "A comment form is planned for this tour.", focus on the end heading, card at viewport y 12–337, links: Start the Student path, Return to the home page. Hidden before the click. After a reload the card stays shown (the address keeps `#tour-end`); the bottom Next then leaves it in place. "Return to the home page" led to the home page.
- Faculty steps 1–5, the other pair of links: Next then Back on each step arrived at scrollY 0 both ways (top pair on steps 1, 3, 5; bottom pair on steps 2, 4).
- Exit from Faculty step 1 (top link): home page, scrollY 0.
- Direct open of all six Faculty step addresses: scrollY 0, heading in view.
- Entry page `/platform/demo/` (opened directly): same card text as the home page, no placeholder line.
- Mouse wheel over the frame (plan-course): the outer page scrolled 600 px, the frame stayed at 0.
- Click on the in-frame "See the cost per credit" link: nothing navigated (outer page and frame addresses unchanged).
- Keyboard from the top Exit link (plan-course): the next Tab stop is the frame itself (no visible focus indicator), then the bottom Next, Switch path, Exit, then the footer links. The five in-frame links are not Tab stops.
- Large Type pressed on the tour page (oral-exercise, grade-submission, class-standing): the frame follows. Step title 32 → 37.6 px, frame title 44.8 → 52.8 px, frame text 20.8 → 24.8 px. The frame regrows (oral 4011 → 5105 px, critique box 574 / 574). No sideways scroll, no inner scrollbar.
- Console errors: 1 in the tour run (404 for `/favicon.ico` on the home page) and 1 in the standalone run (same 404, on `cost-per-credit.html`). Page errors: 0. Failed requests seen by the network listener: 0. Requests to other hosts: 0.

## 1280 px viewport

Home: demo card top 557 px, bottom 765 px at scroll 0. Placeholder line gone. Masthead "Try the demo" link scrolls to the card (card top at 76 px). Sideways scroll: none.

| Step | Arrived by | scrollY | Position + heading in view | Title size / lines | Page height (px) | Sideways scroll | Frame own scrollbar | Bottom nav ok | Problems |
|---|---|---|---|---|---|---|---|---|---|
| Student 1 start-week | entry link | 0 | yes | 48 px / 1 | 9171 | no | no | yes | — |
| Student 2 pick-matter | bottom Next | 0 | yes | 48 px / 1 | 7424 | no | no | yes | — |
| Student 3 case-file | top Next | 0 | yes | 48 px / 2 | 28173 | no | no | yes | very long page |
| Student 4 interview | bottom Next | 0 | yes | 48 px / 2 | 1038 | no | no | yes | Play not re-tested |
| Student 5 draft-memo | top Next | 0 | yes | 48 px / 2 | 1437 | no | no | yes | frame intro still describes six handout templates |
| Student 6 feedback | bottom Next | 0 | yes | 48 px / 1 | 1682 | no | no | yes | — |
| Student 7 rewrite | top Next | 0 | yes | 48 px / 2 | 2792 | no | no | yes | — |
| Student 8 hours-record | bottom Next | 0 | yes | 48 px / 3 | 5205 | no | no | yes | — (all four top links now above the fold; Exit ends at y 637) |
| Faculty 1 plan-course | entry link | 0 | yes | 48 px / 1 | 1960 | no | no | yes | — |
| Faculty 2 class-setup | bottom Next | 0 | yes | 48 px / 1 | 1752 | no | no | yes | — |
| Faculty 3 grade-submission | top Next | 0 | yes | 48 px / 2 | 1979 | no | no | yes | empty space under the memo card |
| Faculty 4 rewrite-cycle | bottom Next | 0 | yes | 48 px / 2 | 2835 | no | no | yes | — |
| Faculty 5 class-standing | top Next | 0 | yes | 48 px / 2 | 1426 | no | no | yes | — |
| Faculty 6 oral-exercise | bottom Next | 0 | yes | 48 px / 2 | 3712 | no | no | yes | narrow form column, tall empty space beside it |

No title broke a word across lines. The framed page's title renders at 55 px against the 48 px step title.

Faculty frames at 1280 (frame width 695 px):

| Step | Frame height (px) | Real content | "Sample" label / notice | Controls (all disabled) | Masthead / footer in frame | Sideways scroll in frame | Inner scrollbar / clipped | Specific check |
|---|---|---|---|---|---|---|---|---|
| 1 plan-course | 1424 | yes | 1 / 1 | 2 of 2 | none | no | no / no | as at 390 |
| 2 class-setup | 1216 | yes | 1 / 1 | 1 of 1 | none | no | no / no | as at 390 |
| 3 grade-submission | 1443 | yes | 1 / 1 | 2 of 2 | none | no | no / no | first-pass view; scores 3 and 6 |
| 4 rewrite-cycle | 2299 | yes | 1 / 1 | 2 of 2 | none | no | no / no | returned-rewrite view; scores 6 and 6 |
| 5 class-standing | 890 | yes | 1 / 1 | 0 | none | no | no / no | 1 named row, 11 without names |
| 6 oral-exercise | 3176 | yes | 1 / 1 | 9 of 9 | none | no | no / no | 7 sections; "40 out of 49"; B; critique box 402 / 402 px |

Other checks:

- Student end card: shown, focus on the end heading, card at viewport y 12–393. Hidden before the click.
- Faculty end card: shown, focus on the end heading, card at viewport y 12–464. The heading wraps to four lines in the 348 px story column.
- Faculty steps 1–5, the other pair of links: Next then Back arrived at scrollY 0 both ways on every step.
- Exit, direct opens, wheel, in-frame click, Tab order, Large Type on the tour page: same results as at 390 (Large Type: step title 48 → 56 px, frame title 55 → 64.7 px, oral frame 3176 → 4000 px; no sideways scroll).
- Console errors: the same two favicon 404s. Page errors: 0. Failed requests seen by the network listener: 0. Requests to other hosts: 0.

## Standalone pages (both viewports, same result unless noted)

All five pages return 200, show the masthead and footer, show "Sample" and the fictional-data notice once, have live (enabled) controls, and have no sideways scroll. Nothing is written to cookies or session storage. Local storage holds only `sonsteng-type-lg`, and only after visiting a matter page.

- **Planner** (`/platform/faculty/planner/index.html`): opens on Criminal law and procedure with four matters and "One client across the semester" with four deliverables. Civil litigation shows two matters. Administrative law shows "No matter yet." Short exercise cuts the deliverables to one ("Case analysis memo"). Reload returns the sample state. "See the cost per credit" loads `/cost-per-credit.html` (200, heading "Cost per credit, on your terms."). After changing both selects, following that link, and pressing Back, the sample state is back. The first matter link loads the Halvard matter page (200); Back returns the sample state. All 20 matter links on the page answer 200.
- **Class setup** (`…/class-setup/index.html`): the one control switches between "Attendance required" and "Attendance optional". Nothing else on the page changes. Reload and Back return "Attendance required".
- **Grading** (`…/grading/index.html`): keyboard only — three Tab presses reach the Issues score; focus is visible (2 px solid outline, 2 px offset, `:focus-visible` true; see `dev-1280-standalone-grading-keyboard-focus.jpg`). Arrow Down to 4: "Competent", rewrite open. To 5: rewrite open. To 6: "Rewrite closed." To 7: accepted on the first pass, "Rewrite closed." Set to 1: "Not yet competent", rewrite open. Reload returns 3 and 6. Change, leave by the masthead link, press Back: 3 and 6.
- **Rewrite view** (`…/grading/index.html?rewrite=1`): shows the returned-rewrite view only. Choosing 7 on Issues is refused: the select returns to its previous value and the card shows "Issues. A rewrite can score at most 6." (see `dev-*-standalone-rewrite-cap-refusal.jpg`). Same refusal on the second heading and by keyboard (Arrow Down from 6). Choosing 5 is accepted and shows "Rewrite is open. The student may submit a rewrite within one week." Reload and Back return 6 and 6.
- **Standing** (`…/standing/index.html`): static table, 12 rows, one named. No sideways scroll in the table wrapper (355 px at 390).
- **Oral** (`…/oral/index.html`): Opening statement 6 → 7 gives "41 out of 49"; → 1 gives "35 out of 49". Direct examination → Unscored gives "Incomplete. Score all sections to see the total." (see `dev-*-standalone-oral-incomplete.jpg`). The letter grade does not follow the total. Keyboard Arrow Down on Closing argument: 6 → 7, total 41. After changing scores, the letter grade, and the critique text: reload returns 6,6,6,5,5,6,6 / B / the 361-character critique; so does Back. Critique box shows the whole sample without inner scroll (372 / 372 px at 390; 224 / 224 at 1280).
- **Large Type** (pressed on all five pages plus the rewrite view, both viewports): no overlapping text boxes, no element past the right edge, no sideways scroll. At 390: title 44.8 → 52.8 px, text 20.8 → 24.8 px, selects 18 → 21.1 px; oral page 4298 → 5203 px. See `dev-390-standalone-oral-large-type.jpg` and `dev-390-standalone-grading-large-type.jpg`. The setting is not remembered: every Faculty page and tour step opens in standard type.

## Copy read (five Faculty pages and the six step introductions)

Clean on the points asked about:

- No page claims stored grades, plagiarism detection or screening, or dates that update. The only plagiarism text is "The lead faculty sets the plagiarism policy." No calendar date appears on any Faculty page; deadlines read "within one week".
- The only student named is Tavren Quillfen (class-standing, once). The planner names the fictional matter "State of Meridian v. Halvard" and the oral form says "Halvard court trial"; those name the fictional client, not a student.
- No "still in development", "placeholder", or "Preview" text anywhere in the tour.

Worth an author's eye:

1. Planner, "Budget and teaching assistants": "Even a small stipend matters. Paid teaching faculty more readily meet the standard the lead faculty sets." The card is about teaching assistants; "teaching faculty" appears nowhere else. A reader cannot tell whether the two are the same people.
2. Grading, "Draft feedback": nothing says who drafted it. A professor will ask whether the platform, an assistant, or the teacher wrote the draft. The step introduction repeats the term ("next to draft feedback").
3. Rewrite view: "The student has one week to rewrite a heading scored below 6." sits above a rewrite that has already come back. With a returned score under 6 the card says "Rewrite is open. The student may submit a rewrite within one week." That reads as a second rewrite (see Defects 1).
4. Oral scale: "4 is a good accomplishment with some major and minor deficiencies." "Good" with "major deficiencies" reads as a contradiction.
5. Oral form: the section title is "Cross examination"; the Redirect criteria say "cross-examination". Pick one.
6. Oral form: "Give full points if redirect was not necessary." sits next to a sample redirect score of 5 and a critique asking for a better redirect. Consistent, but the instruction invites the question.
7. Class standing: the row reads "Tavren Quillfen (Your result)" on a page in the Faculty path. The sentence above explains it ("Each student sees only this view…"), but "Your" addresses the student, not the teacher reading the tour.
8. Step introductions: step 2 says the teacher "pairs students in two-person firms", but the page has no pairing control, only a description. Step 5 says "After scores are recorded" and step 6 says "The form records scores"; on a sample page nothing is recorded. Mild, but they are the nearest thing to a storage claim.
9. Faculty end card: "A comment form is planned for this tour." The Student end card has no such sentence, and the home card already says "If you choose to send a comment, the site keeps that comment."
10. Standalone pages only: the site footer carries the authors' and editors' byline and the line "no platform fees; bring your own key." The tour pages' footer has the byline without the "key" line. Neither appears inside a frame.

## Defects

Ranked by severity. None blocks the tour.

1. **Medium — rewrite view reopens a rewrite on returned work** (standalone `grading/index.html?rewrite=1`, both viewports). Set either returned heading to 1–5: the card shows "Rewrite is open. The student may submit a rewrite within one week." The page's own rule describes one rewrite. Either the status should not offer a second rewrite, or the copy should say rewrites repeat.
2. **Medium — the step title no longer outranks the framed page's title** (all 14 steps, both viewports). 390: step title 32 px, framed title 44.8 px (Faculty frames and Student steps 2–8). 1280: 48 px against 55 px. The step title still reads as a heading: it sits first, in the display face, weight 900, under the position line, and is the outer page's only `h1`. But on the phone the first screen shows two headings and the larger one belongs to the frame (`dev-390-student-8-arrival.jpg`, `dev-390-faculty-5-class-standing-arrival.jpg`). Reduce the framed title in embed mode or restore the step title's lead.
3. **Medium/low — oral-exercise at 1280 wastes most of its frame** (`dev-1280-faculty-6-oral-exercise-arrival.jpg`). The frame is 3176 px tall. The left card ("Sample performance") ends about 1,000 px down; the scoring form runs the full height in a column about 310 px wide, so roughly 2,100 px of the left half is empty and the criteria wrap at four to six words a line. The standalone page at 1280 has the same shape (form in the right half, left half empty; `dev-1280-standalone-oral-incomplete.jpg`). Grade-submission at 1280 has a smaller version: about 550 px empty under the memo card.
4. **Low/medium — long Faculty steps on the phone.** Oral-exercise is 5258 px (frame 4011 px) and rewrite-cycle 4621 px (frame 3409 px); the "Continue the tour" links sit 6.2 and 5.5 screens down. Rewrite-cycle repeats the whole original excerpt above the returned rewrite.
5. **Low — cap refusal is easy to miss** (rewrite view, both viewports). The message "Issues. A rewrite can score at most 6." is plain body text (18 px, same colour as the lines above it), a third line under "Competent" and "Rewrite closed." The leading "Issues." reads like a stray word on screen. The select silently returns to its old value. The message is exact and the refusal works; it needs to look like a refusal.
6. **Low — status text doubles after any score change** (grading and rewrite views). The card keeps its two status lines and adds a third that repeats them: "Issues. Score 5. Competent. Rewrite is open. The student may submit a rewrite within one week."
7. **Low — sticky masthead on the standalone pages lets text show through** (390 worst). The masthead is sticky, 163 px tall at 390 (19 % of the viewport), 88 % opaque, no blur. Headings and labels scroll visibly behind it (`dev-390-standalone-rewrite-cap-refusal.jpg`, `dev-390-standalone-oral-incomplete.jpg`, both Large Type shots). The matters index behaves the same way (183 px), so this predates the release; the new pages inherit it. Tabbing through the oral form never left a focused control under the masthead.
8. **Low — select text cut off at 390** (planner, frame and standalone). "One client across the semester" needs 243 px; the select offers 235 px before its arrow. It shows "One client across the semest".
9. **Low — in-frame planner links look live but are dead.** Five links keep the link colour inside the frame, have no `href`, carry `aria-disabled="true"`, show the default cursor, and are skipped by Tab. Clicking does nothing. Either mute them or say the links work on the full page.
10. **Low — the frame is an unmarked Tab stop.** Between the top Exit and the bottom links, one Tab press lands on the frame with no visible focus indicator (checked on plan-course, both viewports).
11. **Low — class setup's control does nothing visible.** Switching attendance changes only the select.
12. **Low — Large Type resets on every Faculty page and tour step.** By design these pages keep the setting in memory only, but a low-vision visitor must press the button 6 times on the Faculty path.
13. **Cosmetic — Faculty end card at 1280**: the heading wraps to four lines ("You’ve / finished / the Faculty / path.") in the 348 px story column.
14. **Cosmetic — three-line `h3`** "Strengths and / weaknesses / of both sides" in the two-column grading cards at 1280, with a short middle line.
15. **Carried over, unchanged:** `/favicon.ico` returns 404 on the home page and on `cost-per-credit.html` (one console error each); the heading shows its focus outline on every arrival, including mouse and touch; start-week, pick-matter, and case-file remain very long; the draft-memo frame still describes six handout templates it does not show.

Copy items 1–10 above are editorial, not ranked here.

## Checked and fine

- Home card at both sizes: placeholder line gone; both path links work; the masthead "Try the demo" link scrolls to the card.
- All 14 steps arrive at scrollY 0 with position text and heading in view, at both viewports (28 of 28), by link. All six Faculty steps also arrive at 0 by direct address, and every Next/Back round trip arrived at 0.
- No step title breaks mid-word. One or two lines at 390; one to three at 1280.
- Hours-record at 1280: all four top links now sit above the fold (was cut in the last walk).
- End cards land 12 px below the viewport top (were flush at 0 on the phone), take focus, and their links work.
- All six Faculty frames show real pages: no "still in development", one "Sample" label, one fictional-data notice, every control disabled, no masthead, footer, skip link, or Large Type button inside the frame.
- No sideways scroll on any outer page or inside any frame. No frame has its own scrollbar; no clipped element found; the wheel over a frame scrolls the outer page.
- Rewrite-cycle shows the returned-rewrite view, not the first pass.
- Class-standing: exactly one named row, eleven without names.
- Oral-exercise: seven sections, "40 out of 49", letter grade B, whole critique visible without inner scrolling (also under Large Type).
- Standalone interactions: subject and length switches, "No matter yet.", the cost-per-credit link, all 20 matter links, score changes by keyboard with visible focus, the cap refusal with a message stating the cap, total updates, "Incomplete", sample state after reload and after Back on every page.
- Large Type on all standalone pages and inside the tour at both viewports: no overlap, no sideways scroll, frames regrow.
- Disabled controls in frames stay readable: text contrast 5.69 : 1.
- Page errors 0; failed requests seen by the listener 0; requests to other hosts 0, across the tour and standalone runs at both viewports.

## Not checked

- A real phone (overlay scrollbars, touch keyboard), Firefox, WebKit, and any screen reader.
- The interview step's Play behaviour and the home Comments button's position over the card (both covered in the earlier walks; not re-run).
- Large Type at 1280 and on planner, class setup, standing, and the rewrite view was measured, not eyeballed; only the oral and grading pages at 390 have Large Type screenshots.
- The exact pixel extents in Defects 3 come from the screenshot, not from a DOM measurement.

## Screenshots (26, prefix `dev-`)

Home at both sizes; the six Faculty steps at both sizes (full page, at arrival); Faculty end card at both sizes; Student step 8 at both sizes; standalone rewrite cap refusal at both sizes; standalone oral "Incomplete" at both sizes; keyboard focus on the grading score (1280); Large Type at 390 on the oral page, the grading page, and the oral tour step.
