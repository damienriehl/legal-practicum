# DEV walkthrough 2 — "Try the demo" tour after the fix release (2026-12-16)

Site: https://sonsteng-dev.damienriehl.com/ (build meta `spine-build` 72fbfa8d…, read from the demo entry page; the first walk saw bf003b43…, so this is a new build). Browser: Playwright 1.65.0, Chromium, **headed** on the available display (`TMPDIR=/tmp`), fresh context per viewport (390x844 with touch, 1280x800). Navigation by real clicks from the home page: the masthead "Try the demo" link, then the card's Student link, then the Student end card's "Start the Faculty path" link. Each step was measured about 1.6 s after its load event. Screenshots use the prefix `dev2-`. Nothing on the site was changed.

Measurement caveats:

- Headed desktop Chromium draws a classic 15 px scrollbar, so the layout width was 375 px in the 390 px window and 1265 px in the 1280 px window.
- Full-page captures at 390 show a blank band below the footer, and one full-page capture of the interview step repeated the page top at its end. A live measurement on that step found footer bottom equal to document height (17771 / 17771) and one masthead. Treat both as capture artifacts.
- To stay under 1.5 MB the full-page JPEGs were recompressed and downscaled (the phone full-page shots are now 255–300 px wide and soft). Every image was read at capture quality or after recompression; fine detail was judged from the viewport shots and from DOM measurements.
- "Failed requests" counts responses of 400 or more seen by the network listener. The `/favicon.ico` 404 shows only as a console error, as before.
- Scores were set with the select's own option list and with the keyboard (Arrow Down); the native dropdown was not opened with a mouse.

Arrival rule: step 1 by the entry link; even steps by the bottom ("Continue the tour") Next; odd steps by the top Next. On every step but the last of each path the other pair's Next and Back were clicked first (there and back).

## A. Re-test of the first walk's defects

| # | First-walk defect | Result | Measurements |
|---|---|---|---|
| 1 | Rewrite view reopens a rewrite | **Fixed** | Standalone `grading/index.html?rewrite=1`, both viewports. Both returned headings set to 1, 5, 6, 2, 6: the card never shows "Rewrite is open"; it shows "This rewrite score is final." every time (with "Not yet competent" at 1 and 2, "Competent" at 5 and 6). No "one week" text anywhere in this view (the old rule sentence is gone; the view now opens with "A rewrite can score at most 6."). First-pass view: 1, 3, 4, 5 show "Rewrite is open. The student may submit a rewrite within one week."; 6 and 7 show "Rewrite closed." |
| 2 | Step title no longer outranks the framed title | **Fixed** for headings | All 14 steps, both viewports. 390: step title 32 px > framed h1 27.2 > h2 24.8 > h3 20.8. 1280: 48 > 31.5 > 26.8 > 20.8. Large Type, 390: 37.6 > 32 > 30.4 > 24.8. Large Type, 1280: 56 > 37 > 32.7 > 24.8. Same chain on Student step 4 after the sample interview played and the review appeared (2 h2 at 24.8 / 26.8, 6 h3 at 20.8), standard and Large Type. One non-heading exception: see Defects 6. |
| 3 | Oral page at 1280 wastes its frame | **Fixed in the tour; changed standalone** | Tour step: frame 2466 px tall (was 3176); the two cards stack and fill the frame (653 px of 695); criteria column 425 px, about 47 characters a line; no empty region. Standalone: one column, cards 800 px wide at x 95–895; criteria column 540 px, 52–59 characters a line on the two long sections; page 2752 px. The empty left half is gone, but the cards stop 275 px short of the right edge the other Faculty pages use (1170), so a blank strip runs down the right side (see Defects 2). |
| 4 | Cap refusal easy to miss | **Fixed** | Choosing 7 in the rewrite view (select and keyboard, both headings, both viewports): a notice appears directly under the select — warning sign, bold "Score not changed." then "A rewrite can score at most 6.", claret text on a tinted panel with an 8 px claret left bar. The select returns to 6. The notice clears on the next valid choice on that card. After ordinary score changes on either grading view the card shows two status lines only; the third (announcement) line is now 1x1 px and clipped, so only assistive technology gets it. One leftover: see Defects 7. |
| 5 | Planner select cut off at 390 | **Fixed** | "One client across the semester" needs 216 px. The select is 272 px wide in the frame and 288 px standalone (16 px font, 8 px padding). The whole label shows in both. |
| 6 | Locked planner links look live | **Fixed** | In the tour frame all five links render in the body colour (rgb 40, 30, 24, same as the paragraphs), no underline, default cursor, `aria-disabled="true"`, no `href`. Clicking "See the cost per credit" changes neither the outer page nor the frame. That link keeps its monospace, letter-spaced face, so it reads as a label, not a link. |
| 7 | Frame is an unmarked Tab stop | **Fixed** | Tab from the top Exit link on Faculty step 1 lands on the frame, which shows a 2 px solid claret outline with a 2 px offset at both viewports (seen in a screenshot). Next stops: bottom Next, Switch path, Exit, footer. |
| 8 | Class setup's control does nothing visible | **Fixed** | Standalone, both viewports. Switching to "Attendance optional" replaces exactly one sentence: "Students attend the organized class time." becomes "Students may skip the organized class time and work from the exercises." Switching back restores it. Reload and Back return "Attendance required". The sentence sits 24 px under the select. |
| 9 | "Paid teaching faculty" | **Fixed** | Planner reads "Even a small stipend matters. Paid teaching assistants more readily meet the standard the lead faculty sets." "teaching faculty" appears nowhere on the page. |
| 10 | Faculty end card heading wraps to four lines at 1280 | **Fixed** | Two lines at 1280 ("You’ve finished / the Faculty path.", 30.4 px in a 296 px box) and two lines at 390 (24.8 px). |

## 390 px viewport

Home: demo card top 420 px, bottom 775 px at scroll 0. Card text unchanged ("Try the demo", the privacy sentence, Student 8 steps · about 6 minutes, Faculty 6 steps · about 4 minutes). No "Preview ·" or "placeholder" text. Masthead "Try the demo" link scrolls to the card (card top at 76 px). Sideways scroll: none.

| Step | Arrived by | scrollY | Position + heading in view | Title size / lines | Page height (px) | Sideways scroll | Frame own scrollbar | Other pair Next + Back | Problems |
|---|---|---|---|---|---|---|---|---|---|
| Student 1 start-week | entry link | 0 | yes | 32 px / 1 | 13721 | no | no | 0 / 0 | very long page; cover title in frame larger than step title |
| Student 2 pick-matter | bottom Next | 0 | yes | 32 px / 1 | 13817 | no | no | 0 / 0 | very long page |
| Student 3 case-file | top Next | 0 | yes | 32 px / 1 | 59007 | no | no | 0 / 0 | very long page |
| Student 4 interview | bottom Next | 0 | yes | 32 px / 1 | 1879 (17771 after playback) | no | no | 0 / 0 | two chips cut off in the review |
| Student 5 draft-memo | top Next | 0 | yes | 32 px / 1 | 2631 | no | no | 0 / 0 | — |
| Student 6 feedback | bottom Next | 0 | yes | 32 px / 1 | 2744 | no | no | 0 / 0 | — |
| Student 7 rewrite | top Next | 0 | yes | 32 px / 1 | 4552 | no | no | 0 / 0 | — |
| Student 8 hours-record | bottom Next | 0 | yes | 32 px / 2 | 7907 | no | no | end card | — |
| Faculty 1 plan-course | end-card link | 0 | yes | 32 px / 1 | 2997 | no | no | 0 / 0 | — |
| Faculty 2 class-setup | bottom Next | 0 | yes | 32 px / 1 | 2833 | no | no | 0 / 0 | — |
| Faculty 3 grade-submission | top Next | 0 | yes | 32 px / 1 | 3282 | no | no | 0 / 0 | — |
| Faculty 4 rewrite-cycle | bottom Next | 0 | yes | 32 px / 1 | 4351 | no | no | 0 / 0 | long: 5.2 screens |
| Faculty 5 class-standing | top Next | 0 | yes | 32 px / 1 | 2184 | no | no | 0 / 0 | — |
| Faculty 6 oral-exercise | bottom Next | 0 | yes | 32 px / 1 | 5258 | no | no | end card | long: 6.2 screens |

No title broke a word across lines. Focus sits on the step title on every arrival.

Frames at 390 (frame width 340 px). "Chain" is step title > framed h1 > h2 > h3 in px; every chain repeats correctly under Large Type (37.6 > 32 > 30.4 > 24.8).

| Step | Frame source | Frame height (px) | Real content | "Sample" label / notice | Controls disabled | Masthead / footer in frame | Sideways scroll in frame | Inner scrollbar / past right edge | Chain | Specific check |
|---|---|---|---|---|---|---|---|---|---|---|
| S1 | `platform/index.html` | 12468 | yes | text only ("Watch a sample consultation") | 0 of 0 | none | no | no / 0 | 32 > 27.2 > 24.8 > 20.8 | cover title paragraph 34 px |
| S2 | `matters/index.html` | 12564 | yes | none in frame; "SAMPLE" in the step story | 5 of 5 | none | no | no / 0 | 32 > 27.2 > 24.8 | — |
| S3 | Halvard matter page | 57754 | yes | no label | 0 of 0 | none | no | no / 0 | 32 > 27.2 > 24.8 > 20.8 | — |
| S4 | `chat/…sample=1` | 667, then 16559 | yes | "SAMPLE · RECORDED" | 1 of 2 (Play is live) | none | no | no / 2 chips after playback | 32 > 27.2 (> 24.8 > 20.8 after playback) | playback took 36 s; review appeared |
| S5 | `templates/index.html` | 1419 | yes | "Sample memo excerpt" | 0 of 0 | none | no | no / 0 | 32 > 27.2 > 24.8 > 20.8 | — |
| S6 | assessment page | 1497 | yes | notice 1 | 0 of 0 | none | no | no / 0 | same | — |
| S7 | assessment rewrite | 3305 | yes | notice 1 | 0 of 0 | none | no | no / 0 | same | — |
| S8 | `hours/index.html` | 4516 | yes | 1 ("SAMPLE · INVENTED ENTRIES") | 44 of 44 | none | no | no / 0 | same | — |
| F1 | `faculty/planner/` | 1785 | yes | 1 / 1 | 2 of 2 | none | no | no / 0 | 32 > 27.2 > 24.8 | 4 matters, 4 deliverables, 5 locked links, full select label |
| F2 | `faculty/class-setup/` | 1586 | yes | 1 / 1 | 1 of 1 | none | no | no / 0 | 32 > 27.2 > 24.8 | attendance sentence shown |
| F3 | `faculty/grading/` | 2070 | yes | 1 / 1 | 2 of 2 | none | no | no / 0 | 32 > 27.2 > 24.8 > 20.8 | first pass; scores 3 and 6; open / closed |
| F4 | `faculty/grading/?rewrite=1` | 3139 | yes | 1 / 1 | 2 of 2 | none | no | no / 0 | same | returned view; scores 6 and 6; "This rewrite score is final." twice; no "one week" |
| F5 | `faculty/standing/` | 972 | yes | 1 / 1 | 0 | none | no | no / 0 | 32 > 27.2 > 24.8 | 12 rows: 1 named (Tavren Quillfen), 11 "Classmate" |
| F6 | `faculty/oral/` | 4011 | yes | 1 / 1 | 9 of 9 | none | no | no / 0 | 32 > 27.2 > 24.8 > 20.8 | 7 sections; "40 out of 49"; B; critique box 402 / 402 px (539 / 539 under Large Type) |

The skip link exists in the Student frames' markup but is not visible (checked in `dev2-390-student-2-arrival.jpg`). No frame contains "still in development" or "placeholder".

Other checks:

- Student end card (bottom Next on step 8): hidden before the click; then shown at viewport y 12–254, heading "You’ve finished the Student path." (two lines), focus on the heading, links Start the Faculty path and Return to the home page. "Start the Faculty path" led to Faculty step 1 at scrollY 0.
- Faculty end card (top Next on step 6): hidden before; then shown at y 12–325, heading "You’ve finished the Faculty path." (two lines), sentence "A comment form is planned for this tour.", focus on the heading. "Return to the home page" led to the home page.
- Exit from Faculty step 1 (top link): home page, scrollY 0.
- Direct open of all six Faculty step addresses: scrollY 0, heading in view. Mouse wheel over the frame scrolled the outer page 600 px.
- Large Type on every step: no sideways scroll on the page or in the frame, no inner scrollbar, frames regrow (oral 4011 → 4858 px). See `dev2-390-faculty-6-large-type.jpg`.
- Console errors: 1 in the tour run (404 for `/favicon.ico` on the home page). Page errors: 0. Failed requests seen by the listener: 0. Requests to other hosts: 0.

## 1280 px viewport

Home: demo card top 558 px, bottom 766 px at scroll 0. Masthead link scrolls to the card (top at 76 px). Sideways scroll: none.

| Step | Arrived by | scrollY | Position + heading in view | Title size / lines | Page height (px) | Sideways scroll | Frame own scrollbar | Other pair Next + Back | Problems |
|---|---|---|---|---|---|---|---|---|---|
| Student 1 start-week | entry link | 0 | yes | 48 px / 1 | 8951 | no | no | 0 / 0 | cover title in frame larger than step title |
| Student 2 pick-matter | bottom Next | 0 | yes | 48 px / 1 | 7394 | no | no | 0 / 0 | — |
| Student 3 case-file | top Next | 0 | yes | 48 px / 2 | 27552 | no | no | 0 / 0 | very long page |
| Student 4 interview | bottom Next | 0 | yes | 48 px / 2 | 1036 (9909 after playback) | no | no | 0 / 0 | — |
| Student 5 draft-memo | top Next | 0 | yes | 48 px / 2 | 1393 | no | no | 0 / 0 | — |
| Student 6 feedback | bottom Next | 0 | yes | 48 px / 1 | 1640 | no | no | 0 / 0 | — |
| Student 7 rewrite | top Next | 0 | yes | 48 px / 2 | 2704 | no | no | 0 / 0 | — |
| Student 8 hours-record | bottom Next | 0 | yes | 48 px / 3 | 5165 | no | no | end card | — |
| Faculty 1 plan-course | end-card link | 0 | yes | 48 px / 1 | 1934 | no | no | 0 / 0 | — |
| Faculty 2 class-setup | bottom Next | 0 | yes | 48 px / 1 | 1775 | no | no | 0 / 0 | — |
| Faculty 3 grade-submission | top Next | 0 | yes | 48 px / 2 | 1954 | no | no | 0 / 0 | empty space under the memo card; three-line h3 |
| Faculty 4 rewrite-cycle | bottom Next | 0 | yes | 48 px / 2 | 2764 | no | no | 0 / 0 | three-line h3 in the two-column cards |
| Faculty 5 class-standing | top Next | 0 | yes | 48 px / 2 | 1406 | no | no | 0 / 0 | — |
| Faculty 6 oral-exercise | bottom Next | 0 | yes | 48 px / 2 | 3002 | no | no | end card | — |

No title broke a word across lines. Chain on every step: 48 > 31.5 > 26.8 > 20.8 (Large Type 56 > 37 > 32.7 > 24.8), including Student step 4 after playback.

Faculty frames at 1280 (frame width 695 px):

| Step | Frame height (px) | Real content | "Sample" label / notice | Controls disabled | Masthead / footer in frame | Sideways scroll in frame | Inner scrollbar / past right edge | Specific check |
|---|---|---|---|---|---|---|---|---|
| 1 plan-course | 1398 | yes | 1 / 1 | 2 of 2 | none | no | no / 0 | as at 390; frame focus ring seen |
| 2 class-setup | 1239 | yes | 1 / 1 | 1 of 1 | none | no | no / 0 | as at 390 |
| 3 grade-submission | 1418 | yes | 1 / 1 | 2 of 2 | none | no | no / 0 | first pass; 3 and 6 |
| 4 rewrite-cycle | 2228 | yes | 1 / 1 | 2 of 2 | none | no | no / 0 | returned view; 6 and 6; final twice |
| 5 class-standing | 870 | yes | 1 / 1 | 0 | none | no | no / 0 | 1 named row, 11 without names |
| 6 oral-exercise | 2466 | yes | 1 / 1 | 9 of 9 | none | no | no / 0 | 7 sections; "40 out of 49"; B; critique box 194 / 194 px (225 / 225 under Large Type) |

Student frames at 1280: same sources and results as at 390 (no masthead or footer, no sideways scroll, no inner scrollbar, nothing past the right edge, including the interview review).

Other checks:

- Student end card: shown at y 12–265, two-line heading, focus on the heading. Faculty end card: y 12–336, two-line heading, focus on the heading (`dev2-1280-faculty-end-card.jpg`). Both hidden before the click.
- Exit, direct opens, wheel, locked-link click, Tab order, Large Type: same results as at 390.
- Console errors: the home-page favicon 404. Page errors: 0. Failed requests seen by the listener: 0. Requests to other hosts: 0.

## Standalone pages (both viewports, same result unless noted)

All five pages return 200, show the masthead and footer, show "Sample" and the fictional-data notice once, have live controls, and have no sideways scroll. No cookies, no session storage. Local storage holds only `sonsteng-type-lg` (value "0").

- **Planner**: opens on Criminal law and procedure with four matters and "One client across the semester" with four deliverables. Civil litigation: two matters. Administrative law: "No matter yet." Short exercise: one deliverable ("Case analysis memo"). Reload returns the sample state. "See the cost per credit" loads `/cost-per-credit.html` ("Cost per credit, on your terms."); Back returns the sample state. The first matter link loads the Halvard matter page; Back returns the sample state. All 20 matter links answer 200.
- **Class setup**: see A8.
- **Grading**: keyboard only — Tab reaches the skip link, the brand link, Large Type, then the Issues score; each shows a 2 px solid outline with 2 px offset and `:focus-visible` (seen in a screenshot). Arrow Down 3 → 4: "Competent", rewrite open. To 6: "Rewrite closed." By select: 5 open, 6 closed, 7 closed, 1 "Not yet competent" and open. Reload and Back return 3 and 6.
- **Rewrite view**: see A1 and A4. Reload and Back return 6 and 6.
- **Standing**: 12 rows, one named (Tavren Quillfen, 88), no sideways scroll in the table wrapper.
- **Oral**: Opening statement 6 → 7 gives "41 out of 49"; → 1 gives "35 out of 49". Direct examination → Unscored gives "Incomplete. Score all sections to see the total." Arrow Down on Closing argument moves 6 → 7. The letter grade does not follow the total. After changing scores, letter grade, and critique text: reload returns 6,6,6,5,5,6,6 / B / the 361-character critique; so does Back. Critique box shows the whole sample (372 / 372 px at 390; 194 / 194 at 1280).
- **Large Type** on oral and grading at 390: title 44.8 → 52.8 px, text 20.8 → 24.8 px, select 18.56 px; nothing past the right edge, no sideways scroll; oral page 4458 → 5363 px, critique box 504 / 504. See `dev2-390-standalone-grading-large-type.jpg`. Same clean result at 1280 by measurement.

## D. New and changed sentences, read in context

Read fine:

- Rewrite view, under the notice: "A rewrite can score at most 6." Short and matches the refusal.
- Rewrite cards: "This rewrite score is final." Clear under both "Competent" and "Not yet competent".
- Refusal: "Score not changed. A rewrite can score at most 6." Says what happened, then why.
- Class setup: "Students attend the organized class time." / "Students may skip the organized class time and work from the exercises." Each matches its option.
- Planner: "Paid teaching assistants more readily meet the standard the lead faculty sets." Now consistent with the card's heading.
- Faculty step 4 introduction: "After grading, the teacher gives the student one week to revise any heading scored below 6. The teacher scores the returned work, with 6 as the highest rewrite score." Agrees with both grading views.

Worth an author's eye:

1. Interview step, after playback: the button reads "Replay finished". A reader cannot tell a status from a command ("replay the finished interview"). "Skip to debrief" also stays on screen after the debrief has appeared.
2. Unchanged from the first walk and still open: "4 is a good accomplishment with some major and minor deficiencies."; "Cross examination" as a title against "cross-examination" in the Redirect criteria; "Tavren Quillfen (Your result)" on a Faculty-path page; "Draft feedback" with no author; "A comment form is planned for this tour." on the Faculty end card only.

## Defects

Ranked by severity. None blocks the tour. Nothing from the first walk's list of ten got worse.

1. **Low/medium — two chips run past the frame's right edge in the interview review at 390** (Student step 4 after playback; `dev2-390-student-4-after-playback-review.jpg`). Under "Rapport-gated — trust you hadn’t yet earned", the chip "how he felt just before the breath test" ends at 388 px and "NEEDED: following up on a hint they dropped" at 421 px in a 340 px frame. The text is cut ("…BEFORE THE BREATH", "…ON A HINT THE") and there is no sideways scroll to reach it. Clean at 1280. The first walk did not play the interview, so this may predate the fix release.
2. **Low — oral page standalone at 1280 leaves a blank strip on the right** (`dev2-1280-standalone-oral.jpg`). The cards are 800 px wide and end at x 895; the other Faculty pages' cards run to 1170. The strip is 275 px wide for the page's full 2752 px. Much better than the half-empty page of the first walk, and the tour step has no such gap.
3. **Low — sticky masthead on the standalone pages lets text show through** (unchanged; 390 worst). Headings and labels scroll visibly behind the 163 px masthead (`dev2-390-standalone-rewrite-cap-refusal.jpg`, `dev2-390-standalone-grading-large-type.jpg`, `dev2-390-standalone-class-setup-optional.jpg`, `dev2-1280-standalone-rewrite-cap-refusal.jpg`).
4. **Low — Large Type still resets on every Faculty page and tour step** (unchanged). Pressed on the grading page, then opened the oral page and a tour step: both came up in standard type; the stored value stayed "0".
5. **Low — long Faculty steps on the phone** (little changed). Oral-exercise 5258 px (frame 4011 px, 6.2 screens); rewrite-cycle 4351 px (was 4621).
6. **Low — Student step 1's framed cover title is larger than the step title.** The paragraph "LEGAL PRACTICUMS" renders at 34 px against the 32 px step title at 390, and 69.5 px against 48 px at 1280. It is not a heading element, so the h1–h3 rule in A2 holds, but it is the largest text on the first screen of the Student path. Decorative numerals in the same frame and in the case file (44.8 / 55 px) are larger too, and read as ornaments.
7. **Low — a refusal notice outlives its moment.** The notice clears only when that same card's score next changes. Refuse a 7 on one heading, then score the other heading: the first card still says "Score not changed." It never times out.
8. **Cosmetic — three-line `h3`** "Strengths and / weaknesses / of both sides" in the two-column cards of the grade-submission and rewrite-cycle frames at 1280 (unchanged). Grade-submission at 1280 still has about 540 px of empty space under the memo card.
9. **Carried over, unchanged:** `/favicon.ico` returns 404 on the home page and on `cost-per-credit.html` (one console error each); the step title shows its focus outline on every arrival, including mouse and touch; start-week, pick-matter, and case-file remain very long (13.7k, 13.8k, and 59k px at 390).

Copy items in section D are editorial, not ranked here.

## Checked and fine

- All ten first-walk defects re-tested: nine fixed outright; the oral page is fixed in the tour and improved standalone.
- All 14 steps arrive at scrollY 0 with position text and heading in view at both viewports (28 of 28). Every Next/Back round trip on the other pair of links arrived at 0 both ways (24 of 24). All six Faculty steps arrive at 0 by direct address.
- No step title breaks mid-word. One or two lines at 390; one to three at 1280.
- Heading sizes descend step title > framed h1 > h2 > h3 on all 14 steps, both viewports, standard and Large Type, and on the interview step after the review appears.
- Every frame shows a real page with no masthead, footer, skip link, or Large Type button visible inside it. All six Faculty frames carry one "Sample" label and one fictional-data notice, and every control in them is disabled.
- No sideways scroll on any outer page or inside any frame; no frame has its own scrollbar; the wheel over a frame scrolls the outer page.
- Both end cards appear only after the last Next, land 12 px below the viewport top, take focus, show two-line headings, and their links work.
- Class standing: exactly one named row and eleven without names. Oral: seven sections, "40 out of 49", letter grade B, whole critique visible without inner scrolling, also under Large Type.
- Standalone interactions on all five pages: subject and length switches, "No matter yet.", the cost-per-credit link, all 20 matter links, score changes by keyboard with visible focus, the styled cap refusal, total updates, "Incomplete", the attendance sentence, and the sample state after reload and after Back.
- Large Type on the oral and grading pages and inside every tour step: no overlap, no sideways scroll, frames regrow.
- Page errors 0; failed requests seen by the listener 0; requests to other hosts 0, across the tour, standalone, and follow-up runs at both viewports.

## Not checked

- A real phone (overlay scrollbars, touch keyboard), Firefox, WebKit, and any screen reader. The refusal notice and the hidden announcement line were not heard, only measured.
- The native select dropdown opened by mouse or touch.
- A Next/Back round trip from the last step of each path (those clicks went to the end cards). "Back to the tour" and "Skip to debrief" inside the interview frame were not clicked.
- The draft-memo frame's "six handout templates" wording from the first walk was not re-read.
- The home Comments button's position over the card.
- Large Type at 1280 and on planner, class setup, standing, and the rewrite view was measured or left alone, not eyeballed; the Large Type screenshots are the oral tour step and the grading page at 390.

## Screenshots (24, prefix `dev2-`, 1.44 MB)

The six Faculty steps at both sizes (full page, at arrival, downscaled); Faculty end card at both sizes; Student step 2 at 390 (arrival); Student step 4 at 390 after playback (page top, and the review with the cut-off chips); standalone rewrite cap refusal at both sizes; standalone oral page at 1280 (full page); class setup after switching attendance at both sizes; Large Type at 390 on the oral tour step and the grading page.
