# Production walkthrough: Try the demo (2026-12-16)

Site: https://legalpracticum.org/ (production, public, no sign-in). Read-only run.
Browser: Playwright 1.65.0 Chromium, headed, one fresh context per viewport.
Navigation: clicked real links from the home page (home card Student link, then tour links).
Release header `x-release-sha`: `cda8ae399df1df9b245a32e8a26ec8de1712a193` on the home page and on every step page (for example `/platform/demo/student/start-week/`).

Next link used: top Next on odd steps, bottom Next ("Continue the tour") on even steps.
Arrival values were read about 1.5 s after the load event.

## 390 x 844

Home at scroll 0: demo card top 420 px, bottom 797 px (viewport height 844). Privacy sentence visible on the card: yes ("The demo keeps nothing you type after you leave. If you choose to send a comment, the site keeps that comment."). Nav link "Try the demo" visible: yes.
Comments button at scroll 0: the button is hidden (`visibility: hidden`, class `cbtn--aside`) and does not paint. Its hidden box (x 177-355, y 776-824) overlaps the card line "Preview · These screens are placeholders." geometrically. After scrolling to 900 px the button shows. No visible overlap in the screenshot.

| Step | Arrival scrollY | Heading in view | Sideways scroll | Frame with own scrollbar | "key" / "sign in" in frame | Problems |
|---|---|---|---|---|---|---|
| Student 1 start-week | 0 | yes | no | no | no | none |
| Student 2 pick-matter | 0 | yes | no | no | no | none |
| Student 3 case-file | 0 | yes | no | no | no | none |
| Student 4 interview | 0 | yes | no | no | no | none |
| Student 5 draft-memo | 0 | yes | no | no | no | none |
| Student 6 feedback | 0 | yes | no | no | no | none |
| Student 7 rewrite | 0 | yes | no | no | no | none |
| Student 8 hours-record | 0 | yes | no | no | no | none |
| Faculty 1 plan-course | 0 | yes | no | no | no | none |
| Faculty 2 class-setup | 0 | yes | no | no | no | none |
| Faculty 3 grade-submission | 0 | yes | no | no | no | none |
| Faculty 4 rewrite-cycle | 0 | yes | no | no | no | none |
| Faculty 5 class-standing | 0 | yes | no | no | no | none |
| Faculty 6 oral-exercise | 0 | yes | no | no | no | none |

14 of 14 steps arrived at the top with the heading in view. Every step showed the position text, heading, narration, top links, one or two frames, and the same links under "Continue the tour" (Back absent on step 1 of each path). No "Try this step" control and no form in the tour pages.

- Student end card (bottom Next on step 8): "You’ve finished the Student path." in view: yes; heading focused: yes.
- Faculty end card (bottom Next on step 6): "You’ve finished the Faculty path." in view: yes; it also reads "A comment form is planned for this tour."
- Exit from the last Faculty step: landed on `/` with the demo card present.
- Direct open of `/platform/demo/faculty/class-standing/`: scrollY 0, position text "FACULTY STEP 5 OF 6" in view: yes.
- Page errors: 0. Responses with status >= 400: 0.
- Request hosts: legalpracticum.org (218), static.cloudflareinsights.com (22).
- Non-GET requests: 28, all `POST /cdn-cgi/rum` (see problems).

## 1280 x 800

Home at scroll 0: demo card top 557 px, bottom 787 px (viewport height 800). Privacy sentence visible on the card: yes ("The demo keeps nothing you type after you leave. If you choose to send a comment, the site keeps that comment."). Nav link "Try the demo" visible: yes.
Comments button at scroll 0: visible, box x 1067-1245, y 732-780. It intersects no card text (card spans x 157-925).

| Step | Arrival scrollY | Heading in view | Sideways scroll | Frame with own scrollbar | "key" / "sign in" in frame | Problems |
|---|---|---|---|---|---|---|
| Student 1 start-week | 0 | yes | no | no | no | none |
| Student 2 pick-matter | 0 | yes | no | no | no | none |
| Student 3 case-file | 0 | yes | no | no | no | none |
| Student 4 interview | 0 | yes | no | no | no | none |
| Student 5 draft-memo | 0 | yes | no | no | no | none |
| Student 6 feedback | 0 | yes | no | no | no | none |
| Student 7 rewrite | 0 | yes | no | no | no | none |
| Student 8 hours-record | 0 | yes | no | no | no | none |
| Faculty 1 plan-course | 0 | yes | no | no | no | none |
| Faculty 2 class-setup | 0 | yes | no | no | no | none |
| Faculty 3 grade-submission | 0 | yes | no | no | no | none |
| Faculty 4 rewrite-cycle | 0 | yes | no | no | no | none |
| Faculty 5 class-standing | 0 | yes | no | no | no | none |
| Faculty 6 oral-exercise | 0 | yes | no | no | no | none |

14 of 14 steps arrived at the top with the heading in view. Every step showed the position text, heading, narration, top links, one or two frames, and the same links under "Continue the tour" (Back absent on step 1 of each path). No "Try this step" control and no form in the tour pages.

- Student end card (bottom Next on step 8): "You’ve finished the Student path." in view: yes; heading focused: yes.
- Faculty end card (bottom Next on step 6): "You’ve finished the Faculty path." in view: yes; it also reads "A comment form is planned for this tour."
- Exit from the last Faculty step: landed on `/` with the demo card present.
- Direct open of `/platform/demo/faculty/class-standing/`: scrollY 0, position text "FACULTY STEP 5 OF 6" in view: yes.
- Page errors: 0. Responses with status >= 400: 0.
- Request hosts: legalpracticum.org (218), static.cloudflareinsights.com (22).
- Non-GET requests: 28, all `POST /cdn-cgi/rum` (see problems).

## Feature checks (same result at both viewports)

- Interview: banner "Sample · recorded" shown; "Play sample" started the replay; turn counter ran 00 / 14 to 14 / 14 and 28 message bubbles (14 questions, 14 answers) showed, followed by the debrief. The page scrolls itself to follow the replay.
- Feedback: sentence "This memo excerpt covers two of the seven assessment headings." shown; two scores shown (3 out of 7, 6 out of 7).
- Rewrite: marked changes shown (1 struck-through deletion, 4 underlined insertions); two scores shown (6 out of 7, 6 out of 7).
- Hours-record: both frames carry "Sample · invented entries"; three sample entries shown. Hours log: 51 of 52 controls disabled. Practice record: 9 of 10 controls disabled. The one enabled control in each frame is the "A+ Large Type" display toggle.
- Faculty: all six frames show a labeled placeholder ("This screen is still in development. Use the tour links to continue.").

## Problems and observations

1. Cloudflare Web Analytics is active on production. Pages request `static.cloudflareinsights.com/beacon.min.js` (the only host other than legalpracticum.org) and then send `POST /cdn-cgi/rum` to legalpracticum.org. This run blocked every non-GET request to stay read-only (28 blocked POSTs per viewport), so each one logged a console error "Failed to load resource: net::ERR_FAILED". Those console errors come from this run, not from the site.
2. Console errors from the site itself: the Content Security Policy of the embedded screens blocks the same beacon script on four steps (Student interview, feedback, rewrite, hours-record): "Loading the script ... beacon.min.js ... violates the following Content Security Policy directive: script-src ...". Five such errors per viewport (hours-record has two frames). No effect on the tour was seen.
3. At 390 x 844 the Comments button is hidden on the home page at scroll 0 (see above). Its hidden box overlaps the last line of the demo card; nothing overlaps on screen.
4. Tour links point at `.../index.html`; each click answers 308 and lands on the trailing-slash URL. No request returned status >= 400.

No step failed an arrival check at either viewport.

## Screenshots (JPEG, quality 70, viewport-sized)

- `prod-390-home.jpg`, `prod-1280-home.jpg`: home at scroll 0
- `prod-390-student-1-start-week-arrival.jpg`
- `prod-1280-student-4-interview-after-play.jpg`: taken on a second pass while the replay ran (turn 03 / 14), scrolled to the top of the frame
- `prod-390-student-6-feedback-arrival.jpg`
- `prod-1280-student-8-hours-record-arrival.jpg`
- `prod-390-student-end-card.jpg`
- `prod-390-faculty-3-grade-submission-arrival.jpg`
