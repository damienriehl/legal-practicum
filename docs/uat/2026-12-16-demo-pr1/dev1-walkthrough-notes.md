# DEV walkthrough notes — "Try the demo" tour (2026-12-16)

Site: the DEV deployment (spine-build `1e26bde0…`). Browser: Playwright 1.65.0 Chromium, **headed**, fresh context per viewport, navigation by clicking the real links from the home page. Screenshots sit beside this file (36 PNG at the time; two are kept here as `dev1-before-*.jpg`).

Column key: **Frame** = framed document loaded, non-empty, no error page. **H-scroll** = page `scrollWidth > clientWidth`. **2nd V-bar** = frame has its own vertical scrollbar (frame `scrollHeight > innerHeight`). **key / sign in** = visible text in the frame matching whole word "key" or "sign in". **Landing scrollY** = page scroll offset on arrival after clicking Next (0 = top; story panel visible).

## 390 x 844

Home: "Try the demo" card top at 420 px (bottom 797 px, inside the first screen); privacy sentence visible on the card at 458–518 px; nav link "Try the demo" visible and jumps to the card. No sideways scroll.

| Step | Position text | Frame | H-scroll | 2nd V-bar | key / sign in | Landing scrollY | Page height | Notes |
|---|---|---|---|---|---|---|---|---|
| S1 start-week | Student step 1 of 8 | loaded | no | no | none | 668 | 13,810 | Back absent. Story panel off-screen on arrival. |
| S2 pick-matter | Student step 2 of 8 | loaded | no | no | none | 668 | 13,719 | 5 filter controls, all disabled. |
| S3 case-file | Student step 3 of 8 | loaded | no | no | none | 711 | 59,948 | Very long page. |
| S4 interview | Student step 4 of 8 | loaded | no | no | none | 670 | 1,766 → 3,974 after play | Banner "Sample · recorded". Play sample ran; 5 messages (3 counsel, 2 client) visible. |
| S5 draft-memo | Student step 5 of 8 | loaded | no | no | none | 627 | 2,561 | Sample memo excerpt, "Invented student work." |
| S6 feedback | Student step 6 of 8 | loaded | no | no | none | 0 | 2,664 | Issues 3/7 (Not yet competent, rewrite within one week); Strengths and weaknesses 6/7 (Competent). States "This memo excerpt covers two of the seven assessment headings." |
| S7 rewrite | Student step 7 of 8 | loaded | no | no | none | 704 | 4,600 | Issues 6/7; Strengths and weaknesses 6/7. Old text struck through, new text underlined and shaded (1 `del`, 4 `ins`). |
| S8 hours-record | Student step 8 of 8 | 2 frames loaded | no | no | none | 5,286 | 7,856 | "Sample · invented entries" on both frames; 44/44 and 4/4 controls disabled. Lands at the second frame. |
| F1 plan-course | Faculty step 1 of 6 | placeholder "Course planner" | no | no | none | 511 | 1,355 | Back absent. |
| F2 class-setup | Faculty step 2 of 6 | placeholder "Class setup" | no | no | none | 502 | 1,346 | |
| F3 grade-submission | Faculty step 3 of 6 | placeholder "Grading and rewrites" | no | no | none | 597 | 1,441 | |
| F4 rewrite-cycle | Faculty step 4 of 6 | placeholder "Grading and rewrites" | no | no | none | 597 | 1,441 | Same placeholder screen as F3. |
| F5 class-standing | Faculty step 5 of 6 | placeholder "Class standing" | no | no | none | 554 | 1,398 | |
| F6 oral-exercise | Faculty step 6 of 6 | placeholder "Oral scoring" | no | no | none | 588 | 1,432 | |

Every placeholder reads "This screen is still in development. Use the tour links to continue."

## 1280 x 800

Home: card top at 557 px (bottom 787 px, inside the first screen); privacy sentence visible at 599–639 px; nav link visible and jumps to the card. No sideways scroll.

| Step | Position text | Frame | H-scroll | 2nd V-bar | key / sign in | Landing scrollY | Page height | Notes |
|---|---|---|---|---|---|---|---|---|
| S1 start-week | Student step 1 of 8 | loaded | no | no | none | 103 | 9,056 | Back absent. |
| S2 pick-matter | Student step 2 of 8 | loaded | no | no | none | 103 | 7,309 | 5 filter controls, all disabled. |
| S3 case-file | Student step 3 of 8 | loaded | no | no | none | 103 | 28,058 | Very long page. |
| S4 interview | Student step 4 of 8 | loaded | no | no | none | 103 | 933 → 2,058 after play | Banner "Sample · recorded"; 5 messages visible after Play sample. |
| S5 draft-memo | Student step 5 of 8 | loaded | no | no | none | 103 | 1,322 | |
| S6 feedback | Student step 6 of 8 | loaded | no | no | none | 0 | 1,567 | Scores 3/7 and 6/7; "two of the seven" sentence present. |
| S7 rewrite | Student step 7 of 8 | loaded | no | no | none | 103 | 2,677 | Scores 6/7 and 6/7; excerpts side by side; changes marked. |
| S8 hours-record | Student step 8 of 8 | 2 frames loaded | no | no | none | 3,272 | 5,095 | Sample labels shown; 44/44 and 4/4 controls disabled. Lands at the second frame; story panel off-screen. |
| F1 plan-course | Faculty step 1 of 6 | placeholder "Course planner" | no | no | none | 70 | 870 | Back absent. |
| F2 class-setup | Faculty step 2 of 6 | placeholder "Class setup" | no | no | none | 103 | 967 | |
| F3 grade-submission | Faculty step 3 of 6 | placeholder "Grading and rewrites" | no | no | none | 103 | 1,008 | |
| F4 rewrite-cycle | Faculty step 4 of 6 | placeholder "Grading and rewrites" | no | no | none | 103 | 1,008 | Same placeholder screen as F3. |
| F5 class-standing | Faculty step 5 of 6 | placeholder "Class standing" | no | no | none | 103 | 1,008 | |
| F6 oral-exercise | Faculty step 6 of 6 | placeholder "Oral scoring" | no | no | none | 103 | 1,042 | |

## Checks common to both viewports

- **End cards.** Hidden until Next on the last step. Student: "You've finished the Student path." with "Start the Faculty path" and "Return to the home page". Faculty: "You've finished the Faculty path. A comment form is planned for this tour." with "Start the Student path" and "Return to the home page". Each link was the top element at its own centre point (header is not sticky and does not cover it); each click worked.
- **Navigation.** Back absent on step 1 of each path and works from step 2. Switch path from Student step 3 lands on Faculty step 1; from Faculty step 2 lands on Student step 1. Exit lands on the home page. Opening `/platform/demo/faculty/class-standing/` directly shows "Faculty step 5 of 6 · Show class standing". The entry page `/platform/demo/` shows both choices.
- **Not present, as expected.** No "Try this step" control; no form element on any tour page.
- **Network.** No request to any host other than the site. No non-GET request. No response with status >= 400 seen by the page. One console error on the home page: `/favicon.ico` returns 404 (the home page declares no icon; tour pages use an inline one).
- **Keyboard (1280, Student step 2).** On arrival focus sits on the step heading. Tab order from there: Back, Next, Switch path, Exit. Each shows a 2 px solid outline with 2 px offset (`dev-1280-keyboard-focus-next.png`). Because focus starts on the heading, the skip link and masthead controls sit behind it in the Tab order (reachable with Shift+Tab).

## Problems found

1. **Arrival scroll hides the story panel (390, 13 of 14 steps).** After clicking Next (or a start link), the page lands scrolled 500–710 px down, at the top of the framed screen. The step position, heading, narration, and the Back / Next / Switch path / Exit links sit above the viewport; the visitor must scroll up to find them. Only the feedback step lands at the top; it is also the only step whose frame address carries no `#…` fragment, so the frame's fragment jump looks like the cause (inferred, not confirmed). See `dev-390-student-1-start-week.png` and `dev-390-faculty-3-grade-submission.png`.
2. **Hours-record step lands deep in the page (both viewports).** Arrival offset 5,286 px at 390 and 3,272 px at 1280, at the second frame (practice record). The story panel and the first frame (hours log) are off-screen at both sizes.
3. **1280 arrival offset of 103 px (12 steps).** The masthead scrolls away on arrival; the story panel stays visible. Minor.
4. **No tour links at the end of long pages.** The story panel does not stick and the links appear only at the top. Case-file runs 59,948 px at 390 and 28,058 px at 1280; start-week and pick-matter run 7,000–13,800 px. A visitor who reads down has no Next nearby.
5. **Home page at 390: floating "Comments" button overlaps the card's last line** ("Preview · These screens are placeholders.") in the first screen. See `dev-390-home.png`.
6. **Heading shows a focus outline on arrival** for pointer users as well (visible in the full-page shots of steps 5–8). Cosmetic.
7. **Hours log at 390: the Entry 1 narrative is clipped** inside its disabled text box (third line cut). Minor.
8. **Faculty steps 3 and 4 frame the same placeholder** ("Grading and rewrites"); nothing in the frame distinguishes the two steps.
9. **`/favicon.ico` 404** on the home page (console error).

Not found: sideways scrolling, a second vertical scrollbar in any frame, empty frames, error pages, "key" or "sign in" text in any frame, covered end-card links.

## Screenshot coverage

To stay under 40 files, the five steps with a full-page shot (interview, draft-memo, feedback, rewrite, hours-record) have no separate viewport-sized shot, except the interview after Play sample. The 390 hours-record full-page shot is cropped to the top 3,000 px of 7,856. The other viewport-sized step shots show the page as it landed, without any scripted scrolling.
