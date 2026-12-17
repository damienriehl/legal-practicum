# Production walkthrough — "Try the demo" tour after the Faculty release (2026-12-17 UTC)

Site: https://legalpracticum.org/ (public). Release under test: `7f354048e8126bdfb0740cad0f4606b27c48bf2e`, read from the `x-release-sha` response header. Browser: Playwright 1.65.0, Chromium 158, **headed** on the available display (`TMPDIR=/tmp`), fresh context per viewport (390x844 with touch, 1280x800). Navigation by real clicks from the home page: the masthead "Try the demo" link, then the card's Student link, then the Student end card's "Start the Faculty path" link, then the Faculty end card's "Return to the home page" link. Each step was measured about 1.7 s after its load event. The walk ran 03:22–03:27 UTC on 2026-12-17. Screenshots use the prefix `prod-`. Nothing on the site was changed.

Measurement caveats:

- Headed desktop Chromium draws a classic 15 px scrollbar, so the layout width was 375 px in the 390 px window and 1265 px in the 1280 px window. Section C repeats one measurement under phone emulation, where the layout width is the full 390 px.
- The Faculty screenshots are viewport captures at arrival, not full-page captures. They show the story panel and the top of the frame. Frame contents below the fold were judged from DOM measurements.
- "Failed requests" counts responses of 400 or more, plus requests the browser blocked.
- Scores were set through the select's own option list. The native dropdown was not opened with a mouse.
- Unlike the DEV walks, this walk did not click the other pair's Next and Back on each step, and it did not press Large Type. See "Not checked".

Arrival rule: step 1 by the entry link; even steps by the bottom ("Continue the tour") Next; odd steps by the top Next.

## A. Release header

Every page response in the walk carried `x-release-sha: 7f354048e8126bdfb0740cad0f4606b27c48bf2e`: 73 of 73 document responses at each viewport (146 of 146). That count covers the home page, all 14 tour steps, all 15 framed screens, the four standalone pages, and the 308 redirects from each `index.html` address to its directory address. Every document response in the four extra loads of section C carried it too. No page response lacked it.

Not pages, and reported for completeness: at each viewport, 88 stylesheet and script responses carried an older value, `106f094f…` (the release of 2026-12-10). Cloudflare marked them `REVALIDATED`. The three stylesheets checked (`platform/platform.css`, `platform/assets/theme.css`, `platform/assets/fonts.css`) are byte-identical to the same files at `7f354048` (SHA-256 compared), and none changed between `106f094f` and `7f354048`. The edge re-served its cached copy with the cached header. Files this release changed (`platform/demo/tour.css`, `tour.js`, the three Faculty scripts, `chat.js`) carry `7f354048`. See Defects 2.

## B. The tour

### 390 px viewport

Home: demo card top 420 px, bottom 775 px at scroll 0. Card text: "Try the demo", the privacy sentence, Student 8 steps · about 6 minutes, Faculty 6 steps · about 4 minutes. No "Preview ·" or "placeholder" text. Masthead "Try the demo" link scrolls to the card (card top at 76 px). Sideways scroll: none. The Comments button sits below the card and covers part of the paragraph under it (`prod-390-home.jpg`).

| Step | Arrived by | scrollY | Position + heading in view | Title size / lines | Page height (px) | Sideways scroll | Frame own scrollbar | Top / bottom links | Problems |
|---|---|---|---|---|---|---|---|---|---|
| Student 1 start-week | entry link | 0 | yes | 32 px / 1 | 13721 | no | no | 3 / 3 | very long page |
| Student 2 pick-matter | bottom Next | 0 | yes | 32 px / 1 | 13817 | no | no | 4 / 4 | very long page |
| Student 3 case-file | top Next | 0 | yes | 32 px / 1 | 59007 | no | no | 4 / 4 | very long page |
| Student 4 interview | bottom Next | 0 | yes | 32 px / 1 | 1879 (17771 after playback) | no | no | 4 / 4 | two chips cut off in the review |
| Student 5 draft-memo | top Next | 0 | yes | 32 px / 1 | 2631 | no | no | 4 / 4 | — |
| Student 6 feedback | bottom Next | 0 | yes | 32 px / 1 | 2744 | no | no | 4 / 4 | — |
| Student 7 rewrite | top Next | 0 | yes | 32 px / 1 | 4552 | no | no | 4 / 4 | — |
| Student 8 hours-record | bottom Next | 0 | yes | 32 px / 2 | 7907 | no | no | 4 / 4 | — |
| Faculty 1 plan-course | end-card link | 0 | yes | 32 px / 1 | 2997 | no | no | 3 / 3 | — |
| Faculty 2 class-setup | bottom Next | 0 | yes | 32 px / 1 | 2833 | no | no | 4 / 4 | — |
| Faculty 3 grade-submission | top Next | 0 | yes | 32 px / 1 | 3282 | no | no | 4 / 4 | — |
| Faculty 4 rewrite-cycle | bottom Next | 0 | yes | 32 px / 1 | 4351 | no | no | 4 / 4 | long: 5.2 screens |
| Faculty 5 class-standing | top Next | 0 | yes | 32 px / 1 | 2184 | no | no | 4 / 4 | — |
| Faculty 6 oral-exercise | bottom Next | 0 | yes | 32 px / 1 | 5258 | no | no | 4 / 4 | long: 6.2 screens |

Top and bottom links are Back, Next, Switch path, and Exit (no Back on step 1 of each path). Focus sits on the step title on every arrival. Every page height equals the second DEV walk's figure.

Frames at 390 (frame width 340 px). "Chain" is step title > framed h1 > h2 > h3 in px.

| Step | Frame source | Frame height (px) | Real content | "Sample" label / notice | Controls disabled | Masthead / footer in frame | Sideways scroll in frame | Inner scrollbar / past right edge | Chain | Specific check |
|---|---|---|---|---|---|---|---|---|---|---|
| S1 | `platform/index.html` | 12468 | yes | text only ("Watch a sample consultation") | 0 of 0 | none | no | no / 0 | 32 > 27.2 > 24.8 > 20.8 | — |
| S2 | `matters/index.html` | 12564 | yes | none in frame | 5 of 5 | none | no | no / 0 | 32 > 27.2 > 24.8 | — |
| S3 | Halvard matter page | 57754 | yes | no label | 0 of 0 | none | no | no / 0 | 32 > 27.2 > 24.8 > 20.8 | — |
| S4 | `chat/…sample=1` | 667, then 16559 | yes | "SAMPLE · RECORDED" | 1 of 2 (Play is live) | none | no | no / 2 chips after playback | 32 > 27.2 (> 24.8 > 20.8 after playback) | playback took 28 s; review appeared |
| S5 | `templates/index.html` | 1419 | yes | "Sample memo excerpt" | 0 of 0 | none | no | no / 0 | 32 > 27.2 > 24.8 > 20.8 | — |
| S6 | assessment page | 1497 | yes | notice 1 | 0 of 0 | none | no | no / 0 | same | — |
| S7 | assessment rewrite | 3305 | yes | notice 1 | 0 of 0 | none | no | no / 0 | same | — |
| S8 | `hours/index.html`, then `record/index.html` | 4516, 2090 | yes | "SAMPLE · INVENTED ENTRIES" in each | 44 of 44, 4 of 4 | none | no | no / 0 | same | two frames |
| F1 | `faculty/planner/` | 1785 | yes | 1 / 1 | 2 of 2 | none | no | no / 0 | 32 > 27.2 > 24.8 | Criminal law and procedure; One client across the semester |
| F2 | `faculty/class-setup/` | 1586 | yes | 1 / 1 | 1 of 1 | none | no | no / 0 | 32 > 27.2 > 24.8 | Attendance required; its sentence shown |
| F3 | `faculty/grading/` | 2070 | yes | 1 / 1 | 2 of 2 | none | no | no / 0 | 32 > 27.2 > 24.8 > 20.8 | first pass; scores 3 and 6 |
| F4 | `faculty/grading/?rewrite=1` | 3139 | yes | 1 / 1 | 2 of 2 | none | no | no / 0 | same | returned view; scores 6 and 6; "This rewrite score is final." twice; no "one week" |
| F5 | `faculty/standing/` | 972 | yes | 1 / 1 | 0 | none | no | no / 0 | 32 > 27.2 > 24.8 | 12 rows: 1 named (Tavren Quillfen), 11 "Classmate" |
| F6 | `faculty/oral/` | 4011 | yes | 1 / 1 | 9 of 9 | none | no | no / 0 | 32 > 27.2 > 24.8 > 20.8 | 7 sections; 6,6,6,5,5,6,6; "40 out of 49"; B; critique 361 characters, box 402 / 402 px |

The skip link exists in the Student frames' markup at x −9999 and is not visible. In the Faculty frames it has no box at all. The only visible `<body>` child in every frame is the page's main region. No frame contains "still in development" or "placeholder".

End cards:

- Student end card (bottom Next on step 8): hidden before the click; then shown at viewport y 12–254, heading "You’ve finished the Student path." (two lines), focus on the heading, links Start the Faculty path and Return to the home page. "Start the Faculty path" led to Faculty step 1 at scrollY 0.
- Faculty end card (top Next on step 6): hidden before; then shown at y 12–325, heading "You’ve finished the Faculty path." (two lines), sentence "A comment form is planned for this tour.", focus on the heading, links Start the Student path and Return to the home page. "Return to the home page" led to `/` at scrollY 0.

### 1280 px viewport

Home: demo card top 557 px, bottom 765 px at scroll 0. Masthead link scrolls to the card (top at 76 px). Sideways scroll: none. The Comments button sits clear of the card (`prod-1280-home.jpg`).

| Step | Arrived by | scrollY | Position + heading in view | Title size / lines | Page height (px) | Sideways scroll | Frame own scrollbar | Top / bottom links | Problems |
|---|---|---|---|---|---|---|---|---|---|
| Student 1 start-week | entry link | 0 | yes | 48 px / 1 | 8951 | no | no | 3 / 3 | — |
| Student 2 pick-matter | bottom Next | 0 | yes | 48 px / 1 | 7394 | no | no | 4 / 4 | — |
| Student 3 case-file | top Next | 0 | yes | 48 px / 2 | 27552 | no | no | 4 / 4 | very long page |
| Student 4 interview | bottom Next | 0 | yes | 48 px / 2 | 1036 (9909 after playback) | no | no | 4 / 4 | — |
| Student 5 draft-memo | top Next | 0 | yes | 48 px / 2 | 1393 | no | no | 4 / 4 | — |
| Student 6 feedback | bottom Next | 0 | yes | 48 px / 1 | 1640 | no | no | 4 / 4 | — |
| Student 7 rewrite | top Next | 0 | yes | 48 px / 2 | 2704 | no | no | 4 / 4 | — |
| Student 8 hours-record | bottom Next | 0 | yes | 48 px / 3 | 5165 | no | no | 4 / 4 | — |
| Faculty 1 plan-course | end-card link | 0 | yes | 48 px / 1 | 1934 | no | no | 3 / 3 | — |
| Faculty 2 class-setup | bottom Next | 0 | yes | 48 px / 1 | 1775 | no | no | 4 / 4 | — |
| Faculty 3 grade-submission | top Next | 0 | yes | 48 px / 2 | 1954 | no | no | 4 / 4 | three-line h3 |
| Faculty 4 rewrite-cycle | bottom Next | 0 | yes | 48 px / 2 | 2764 | no | no | 4 / 4 | three-line h3 |
| Faculty 5 class-standing | top Next | 0 | yes | 48 px / 2 | 1406 | no | no | 4 / 4 | — |
| Faculty 6 oral-exercise | bottom Next | 0 | yes | 48 px / 2 | 3002 | no | no | 4 / 4 | — |

Chain on every step: 48 > 31.5 > 26.8 > 20.8, including Student step 4 after playback (1 h1, 2 h2, 6 h3).

Faculty frames at 1280 (frame width 695 px):

| Step | Frame height (px) | Real content | "Sample" label / notice | Controls disabled | Masthead / footer in frame | Sideways scroll in frame | Inner scrollbar / past right edge | Specific check |
|---|---|---|---|---|---|---|---|---|
| 1 plan-course | 1398 | yes | 1 / 1 | 2 of 2 | none | no | no / 0 | as at 390 |
| 2 class-setup | 1239 | yes | 1 / 1 | 1 of 1 | none | no | no / 0 | as at 390 |
| 3 grade-submission | 1418 | yes | 1 / 1 | 2 of 2 | none | no | no / 0 | first pass; 3 and 6 |
| 4 rewrite-cycle | 2228 | yes | 1 / 1 | 2 of 2 | none | no | no / 0 | returned view; 6 and 6; final twice; no "one week" |
| 5 class-standing | 870 | yes | 1 / 1 | 0 | none | no | no / 0 | 1 named row, 11 without names |
| 6 oral-exercise | 2466 | yes | 1 / 1 | 9 of 9 | none | no | no / 0 | 7 sections; "40 out of 49"; B; critique box 194 / 194 px |

Student frames at 1280: same sources and results as at 390 (no masthead or footer, no sideways scroll, no inner scrollbar, nothing past the right edge, including the interview review).

End cards: Student at y 12–265, Faculty at y 12–336; both hidden before the click, two-line headings, focus on the heading, same links and sentence as at 390. "Return to the home page" led to `/` at scrollY 0.

## C. Student step 4 at 390: do the review chips run past the frame edge?

Yes. Production reproduces the second DEV walk's finding to the pixel. The cause is the chip itself, not the frame and not the headed browser's scrollbar: both chips have `white-space: nowrap`, start at x 44, and are wider than the review card.

All measurements follow a full playback of the sample interview (Play pressed, 28 s, review appeared). Positions are in the screen's own coordinates.

| How the review was loaded | Layout width (px) | Screen width (px) | Review card ends at (px) | "how he felt just before the breath test" (344 px wide) ends at | "NEEDED: following up on a hint they dropped" (377 px wide) ends at | Chips past the screen edge |
|---|---|---|---|---|---|---|
| Tour step, headed 390 window (the walk) | 375 | frame 340 | 322 | 388 — 48 px past | 421 — 81 px past | 2 of 13 |
| Tour step, phone emulation (overlay scrollbars, device pixel ratio 3) | 390 | frame 355 | 337 | 388 — 33 px past | 421 — 66 px past | 2 of 13 |
| Standalone sample page, headed 390 window | 375 | 375 | 357 | 388 — 13 px past | 421 — 46 px past | 2 of 13 |
| Standalone sample page, phone emulation | 390 | 390 | 372 | 388 — fits the screen, 16 px past the card | 421 — 31 px past | 1 of 13 |
| Tour step, 1280 window | 1265 | frame 695 | 674 | fits | fits | 0 of 13 |

The page clips sideways overflow (`overflow-x: clip` on the root and body; root scroll width equals its client width while the body's content is 421 px wide), so the cut text cannot be reached by scrolling. `prod-390-student-4-after-playback-review.jpg` shows "HOW HE FELT JUST BEFORE THE BREATH" and "NEEDED: FOLLOWING UP ON A HINT THE".

Is it real? Yes. A real 390 px phone matches the phone-emulation rows: two chips cut in the tour, and one chip cut on the ordinary sample interview page outside the tour. Did this release cause it? No. Between the previous production commit (`cda8ae39`) and this one, the interview script, its sample data, and the chip styles did not change (only `type-preference.js` changed in the chat folder). The defect predates the release and affects the interview review at phone width wherever the two long chips appear.

## D. Standalone spot checks (both viewports, same result)

- **Rewrite view** (`faculty/grading/index.html?rewrite=1`): the Issues select starts at 6 and is live. Choosing 7 is refused: the select returns to 6 and the card shows "Score not changed. A rewrite can score at most 6." "This rewrite score is final." shows twice. After a change to 5 and a reload: 6 and 6.
- **Oral** (`faculty/oral/index.html`): Direct examination → Unscored gives "Incomplete. Score all sections to see the total." Reload returns 6,6,6,5,5,6,6 / B / "40 out of 49" / the 361-character critique.
- **Planner** (`faculty/planner/index.html`): opens on Criminal law and procedure and One client across the semester. Administrative law shows "No matter yet." Reload returns Criminal law and procedure with its matters.
- **Class setup** (`faculty/class-setup/index.html`): "Attendance optional" swaps "Students attend the organized class time." for "Students may skip the organized class time and work from the exercises." Reload returns "Attendance required" and the first sentence.
- Storage after all of the above: no cookies, no session storage; local storage holds only `sonsteng-type-lg`.

## E. Console, errors, and network (identical at both viewports)

- Page errors: 0.
- Responses of 400 or more: 0. `/favicon.ico` now answers 200, but with the HTML home page (`content-type: text/html`), not an icon (see Defects 3).
- Console errors: 5 per viewport. All five are the same content-policy refusal: "Loading the script 'https://static.cloudflareinsights.com/beacon.min.js/…' violates the following Content Security Policy directive…". They come from five framed screens: the interview (`platform/chat/`), feedback and rewrite (`platform/chat/assessment`, twice), hours (`platform/hours/`), and the practice record (`platform/record/`). The browser blocked those five script requests. No other console error appeared.
- Requests to other hosts: one host only, Cloudflare's analytics. `GET static.cloudflareinsights.com/beacon.min.js/…` 39 times per viewport (34 loaded, 5 blocked by the frames' content policy) and `POST /cdn-cgi/rum` 34 times per viewport on the site's own host (answered 204 where sampled). Both are expected on production. One same-host `GET /cdn-cgi/scripts/…/email-decode.min.js` on the home page, also Cloudflare's.

## Defects

Ranked by severity. None blocks the tour. Nothing differs from the second DEV walk except the favicon answer and the analytics beacon, which DEV does not serve.

1. **Low/medium — two chips run past the frame's right edge in the interview review at 390** (Student step 4 after playback; `prod-390-student-4-after-playback-review.jpg`). Measured in section C: 48 and 81 px past a 340 px frame in the headed window, 33 and 66 px past a 355 px frame under phone emulation. The text is cut and cannot be scrolled to. Real, reproducible outside the tour, and older than this release. Clean at 1280.
2. **Low — unchanged stylesheets and scripts report an older release in `x-release-sha`.** 88 asset responses per viewport carried `106f094f…`. The files are byte-identical to the release, so nothing stale reached a reader. But a provenance check that samples an unchanged asset would read the wrong commit. Check pages, as this walk did, or purge the edge cache on deploy.
3. **Low — `/favicon.ico` answers 200 with the HTML home page.** The first-release walks saw a 404. The console error is gone, but the browser still gets no icon from that address.
4. **Low — the framed screens' content policy blocks the analytics beacon and logs five console errors per tour** (interview, feedback, rewrite, hours, record). Carried over from the first release. The Faculty frames log none.
5. **Low — long Faculty steps on the phone** (unchanged from DEV). Oral-exercise 5258 px (6.2 screens); rewrite-cycle 4351 px (5.2 screens).
6. **Cosmetic — three-line `h3`** "Strengths and / weaknesses / of both sides" in the two-column cards of the grade-submission and rewrite-cycle frames at 1280 (`prod-1280-faculty-3-arrival.jpg`, `prod-1280-faculty-4-arrival.jpg`).
7. **Carried over, unchanged:** the step title shows its focus outline on every arrival, including mouse and touch (every Faculty screenshot); start-week, pick-matter, and case-file remain very long (13.7k, 13.8k, and 59k px at 390); at 390 the home Comments button covers part of the paragraph under the demo card, though not the card.

Editorial items from the DEV notes still read the same on production: the button "Replay finished" with "Skip to debrief" beside it after playback; "Tavren Quillfen (Your result)" on a Faculty-path page; "4 is a good accomplishment with some major and minor deficiencies."; "A comment form is planned for this tour." on the Faculty end card only.

## Checked and fine

- Release header on every page response: 146 of 146 in the walk, and every document in the extra loads.
- All 14 steps arrive at scrollY 0 with position text and heading in view at both viewports (28 of 28), with focus on the step title.
- Top and bottom link sets on every step at both viewports (28 of 28).
- Heading sizes descend step title > framed h1 > h2 > h3 on all 14 steps at both viewports, and on the interview step after the review appears.
- Every frame shows a real page with no masthead, footer, skip link, or Large Type button visible inside it. All six Faculty frames carry one "Sample" label and one fictional-data notice, and every control in them is disabled (16 of 16 controls at each viewport).
- No sideways scroll on any outer page or inside any frame; no frame has its own scrollbar (frame height equals its document height on all 15 frames).
- Both end cards appear only after the last Next, land 12 px below the viewport top, take focus, show two-line headings, and their links work.
- Rewrite-cycle shows the returned view with "This rewrite score is final." twice. Class standing: exactly one named row and eleven without names. Oral: seven sections, "40 out of 49", letter grade B, whole critique visible without inner scrolling.
- Standalone: the cap refusal, "Incomplete", "No matter yet.", the attendance sentence swap, and the sample state after reload.
- Page errors 0; responses of 400 or more 0; no host contacted other than the site and Cloudflare's analytics.
- All 15 screenshots were read. They match the measurements.

## Not checked

- A real phone, Firefox, WebKit, and any screen reader. Section C's phone rows come from Chromium's emulation.
- Large Type on any page, keyboard order, the frame focus ring, the wheel over a frame, direct opens of step addresses, and Next/Back round trips on the other pair of links. The second DEV walk covered these on the same build content; this walk did not repeat them.
- Standing's standalone page, the planner's length switch and outbound links, grading by keyboard, the oral total after score changes, and Back-button restores.
- "Skip to debrief" and "Back to the tour" inside the interview frame.

## Screenshots (15, prefix `prod-`, 0.78 MB)

Home card at both sizes; the six Faculty steps at both sizes (viewport, at arrival: `prod-390-faculty-N-arrival.jpg`, `prod-1280-faculty-N-arrival.jpg`); the Student step 4 review at 390 with the cut-off chips.
