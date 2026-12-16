# DEV walkthrough 2 — "Try the demo" tour (2026-12-16)

Site: https://sonsteng-dev.damienriehl.com/ (build meta `spine-build` e86ed199…). Browser: Playwright 1.65.0, Chromium, **headed**, fresh context per viewport (390x844 with touch, 1280x800). Navigation by clicking real links from the home page. Each step was measured about 1.6 s after its load event. Screenshots use the prefix `dev2-`.

Measurement caveat: headed desktop Chromium draws a classic 15 px scrollbar, so the layout width was 375 px in the 390 px window and 1265 px in the 1280 px window. A real phone uses overlay scrollbars.

Arrival rule: step 1 by the entry link; even steps by the bottom ("Continue the tour") Next; odd steps by the top Next.

## 390 px viewport

Home: demo card top 420 px, bottom 797 px at scroll 0. Comments button at scroll 0: hidden (steps aside); box x 177–355, y 776–824. Button box over card text: no at scroll 0; no at any 20 px scroll step through the card. Button hidden at scrollY 0 and 20, visible from scrollY 40 on (the card text has by then moved above the button). Button visible after the card left the viewport (checked at scrollY 1000): yes. Sideways scroll: none.

| Step | Arrived by | scrollY | Position + heading in view | Page height (px) | Sideways scroll | Frame own scrollbar | Bottom nav ok | "key" / "sign in" in frame | Problems |
|---|---|---|---|---|---|---|---|---|---|
| Student 1 start-week | entry link | 0 | yes | 13984 | no | no | yes | none | very long page; bottom nav is 13984 px down |
| Student 2 pick-matter | bottom Next | 0 | yes | 13893 | no | no | yes | none | very long page; bottom nav is 13893 px down |
| Student 3 case-file | top Next | 0 | yes | 60122 | no | no | yes | none | very long page; bottom nav is 60122 px down |
| Student 4 interview | bottom Next | 0 | yes | 1940 | no | no | yes | none | after Play the page follows the transcript: scrollY 7992, page height 17995 |
| Student 5 draft-memo | top Next | 0 | yes | 2735 | no | no | yes | none | frame intro still describes six handout templates that are not shown |
| Student 6 feedback | bottom Next | 0 | yes | 2838 | no | no | yes | none | — |
| Student 7 rewrite | top Next | 0 | yes | 4774 | no | no | yes | none | — |
| Student 8 hours-record | bottom Next | 0 | yes | 8089 | no | no | yes | none | — |
| Faculty 1 plan-course | entry link | 0 | yes | 1529 | no | no | yes | none | — |
| Faculty 2 class-setup | bottom Next | 0 | yes | 1520 | no | no | yes | none | — |
| Faculty 3 grade-submission | top Next | 0 | yes | 1615 | no | no | yes | none | — |
| Faculty 4 rewrite-cycle | bottom Next | 0 | yes | 1615 | no | no | yes | none | — |
| Faculty 5 class-standing | top Next | 0 | yes | 1572 | no | no | yes | none | — |
| Faculty 6 oral-exercise | bottom Next | 0 | yes | 1606 | no | no | yes | none | — |

Other checks:

- Student end card (bottom Next on step 8): shown, heading "You’ve finished the Student path.", focus on the end heading, card at viewport y 0–253, links: Start the Faculty path, Return to the home page. Hidden before the click.
- Faculty end card (bottom Next on step 6): shown, heading "You’ve finished the Faculty path.", card at viewport y 0–325, links: Start the Student path, Return to the home page. "Return to the home page" led to the home page.
- Back from step 3 (bottom link): step 2 at scrollY 0. Back from step 3 (top link): scrollY 0.
- Switch path from Student step 2 (bottom link): FACULTY STEP 1 OF 6 at scrollY 0.
- Exit from a Faculty step: home page, scrollY 0.
- Direct open: `/platform/demo/student/hours-record/` scrollY 0, heading in view yes; `/platform/demo/faculty/class-standing/` scrollY 0, heading in view yes.
- Entry page `/platform/demo/` (opened directly; no home link points to it): heading "Try the demo", Student and Faculty choices, no sideways scroll; its Faculty choice led to Faculty step 1 at scrollY 0.
- Console errors: 1 (404 for `/favicon.ico` on the home page). Page errors: 0. Failed requests seen by the network listener: 0. Requests to other hosts: 0.

## 1280 px viewport

Home: demo card top 557 px, bottom 787 px at scroll 0. Comments button at scroll 0: visible; box x 1067–1245, y 732–780. Button box over card text: no at scroll 0; no at any 20 px scroll step through the card. Button never hidden. Button visible after the card left the viewport (checked at scrollY 1000): yes. Sideways scroll: none.

| Step | Arrived by | scrollY | Position + heading in view | Page height (px) | Sideways scroll | Frame own scrollbar | Bottom nav ok | "key" / "sign in" in frame | Problems |
|---|---|---|---|---|---|---|---|---|---|
| Student 1 start-week | entry link | 0 | yes | 9171 | no | no | yes | none | — |
| Student 2 pick-matter | bottom Next | 0 | yes | 7424 | no | no | yes | none | — |
| Student 3 case-file | top Next | 0 | yes | 28173 | no | no | yes | none | very long page; bottom nav is 28173 px down |
| Student 4 interview | bottom Next | 0 | yes | 1038 | no | no | yes | none | after Play the page follows the transcript: scrollY 3892, page height 10026 |
| Student 5 draft-memo | top Next | 0 | yes | 1437 | no | no | yes | none | frame intro still describes six handout templates that are not shown |
| Student 6 feedback | bottom Next | 0 | yes | 1682 | no | no | yes | none | — |
| Student 7 rewrite | top Next | 0 | yes | 2792 | no | no | yes | none | — |
| Student 8 hours-record | bottom Next | 0 | yes | 5205 | no | no | yes | none | top links cut by the fold (five-line heading) |
| Faculty 1 plan-course | entry link | 0 | yes | 870 | no | no | yes | none | — |
| Faculty 2 class-setup | bottom Next | 0 | yes | 967 | no | no | yes | none | — |
| Faculty 3 grade-submission | top Next | 0 | yes | 1008 | no | no | yes | none | — |
| Faculty 4 rewrite-cycle | bottom Next | 0 | yes | 1008 | no | no | yes | none | — |
| Faculty 5 class-standing | top Next | 0 | yes | 1008 | no | no | yes | none | — |
| Faculty 6 oral-exercise | bottom Next | 0 | yes | 1042 | no | no | yes | none | — |

Other checks:

- Student end card (bottom Next on step 8): shown, heading "You’ve finished the Student path.", focus on the end heading, card at viewport y 0–381, links: Start the Faculty path, Return to the home page. Hidden before the click.
- Faculty end card (bottom Next on step 6): shown, heading "You’ve finished the Faculty path.", card at viewport y 29–482, links: Start the Student path, Return to the home page. "Return to the home page" led to the home page.
- Back from step 3 (bottom link): step 2 at scrollY 0. Back from step 3 (top link): scrollY 0.
- Switch path from Student step 2 (bottom link): FACULTY STEP 1 OF 6 at scrollY 0.
- Exit from a Faculty step: home page, scrollY 0.
- Direct open: `/platform/demo/student/hours-record/` scrollY 0, heading in view yes; `/platform/demo/faculty/class-standing/` scrollY 0, heading in view yes.
- Entry page `/platform/demo/` (opened directly; no home link points to it): heading "Try the demo", Student and Faculty choices, no sideways scroll; its Faculty choice led to Faculty step 1 at scrollY 0.
- Keyboard: focused the top Next on Student step 2, pressed Enter. On step 3 the active element was the heading (`#tour-heading`): yes; outline solid 2px, `:focus-visible` true; scrollY 0.
- Console errors: 1 (404 for `/favicon.ico` on the home page). Page errors: 0. Failed requests seen by the network listener: 0. Requests to other hosts: 0.

## Content checks (both viewports, same result unless noted)

- Interview: banner reads "Sample · recorded" (rendered in capitals). Play sample pressed; 28 message blocks appeared (14 counsel, 14 client), counter "Turn 14 / 14", status "Complete · 14 / 14".
- Draft memo: "Sample memo excerpt" with the Issues and Strengths-and-weaknesses sections is visible; the handout stack is not rendered. Page height 2735 px (390) and 1437 px (1280).
- Feedback: "Score 3 out of 7" and "Score 6 out of 7" shown; the sentence "This memo excerpt covers two of the seven assessment headings." is present.
- Rewrite: original and rewritten excerpts, 1 struck-through deletion and 4 underlined insertions visible; rewrite scores 6 and 6 out of 7.
- Hours and record: three sample entries; all 44 visible controls in the hours frame and all 4 in the record frame are disabled. Entry 1 narrative box: scrollHeight 110 / clientHeight 110 (390), 78 / 78 (1280) — not clipped. Entries 2 and 3 also not clipped.
- Faculty: all six frames show a titled card reading "This screen is still in development. Use the tour links to continue."

## Problems found

1. Interview, both viewports: pressing Play sample makes the outer page follow the transcript. At the end the page sat at scrollY 7992 of 17995 px (390) and 3892 of 10026 px (1280). The top links are then thousands of px above and the bottom links thousands of px below; no tour link is on screen.
2. Long steps, both viewports: start-week, pick-matter, and case-file embed whole pages. Case-file is 60122 px tall at 390 (28173 px at 1280); start-week 13984 / 9171; pick-matter 13893 / 7424. The bottom links exist and work but sit a long scroll away.
3. Hours-record, 1280: the five-line heading pushes the top link row to the fold; Back, Next, and Switch path are cut at the viewport bottom and Exit is below it. Position text and heading are in view.
4. Draft memo, both viewports: the frame's introduction still says the page holds "the handout templates for the six recurring course deliverables" and that the pages "are built to print", but only the sample excerpt is shown.
5. Home page, both viewports: the browser's request for `/favicon.ico` returns 404 (one console error per visit). Tour pages declare an inline icon and log nothing.
6. Cosmetic, both viewports: the heading shows its focus outline on every arrival, including mouse and touch arrivals. End cards land flush against the top edge of the viewport (y 0) on the phone.
7. Cosmetic, hours frame at 1280: "Next week" wraps under "Previous week" while the date range sits to the right.

Nothing else looked broken in the 15 screenshots.

## Fixed since the first walk

- Arrival scroll on the phone: all 14 steps arrived at scrollY 0 with position text and heading in view (was 500–710 px past the story panel on 13 of 14). Same at 1280.
- Hours-record: arrives at scrollY 0 at the story panel, by link and by direct URL (was landing at the second frame).
- Links after the frames: every step has a "Continue the tour" row below the frames, in the order Back, Next, Switch path, Exit (no Back on step 1).
- Home at 390: the Comments button no longer covers the card. It hides at scrollY 0–20, and its box touched no card text at any scroll step; it shows again from scrollY 40.
