---
title: Demo walk-through pop-ups - Plan
type: feat
date: 2027-01-01
artifact_contract: ce-unified-plan/v1
artifact_readiness: implementation-ready
product_contract_source: ce-plan-bootstrap
execution: code
---

# Demo walk-through pop-ups

## Goal Capsule

- **Objective:** A first-time reviewer always knows that this is a demo, what they are looking at, and what to click next.
- **Why now:** A collaborator who tried the demo found it "a little overwhelming" and forgot it was a demo. A wider send is planned for mid-January.
- **Authority:** Damien approved planning and building on DEV only. Production needs his separate yes. Live AI and email are out of scope.
- **Stop conditions:** Stop if the work needs a Worker deploy, because one Worker serves DEV and production.

## Product Contract

- R1. On the first step a reviewer opens in a browser session, a welcome pop-up says this is a demo, nothing needs a sign-in, and nothing they click is graded. It offers "Show me around" and "Explore on my own".
- R2. "Show me around" walks through two or three pop-ups on each step. Each points at a real part of the page or the embedded screen, highlights it, and says what it is in one or two short sentences.
- R3. Every pop-up shows its place ("2 of 3"), Back, Next, and Close. The last pop-up on a step names the next step and goes there. On the final step it goes to the end card.
- R4. The choice carries across steps and across the Student and Faculty paths for the browser session. Nobody who closed the guide sees it open itself again that session.
- R5. A "Show me around" button sits with the tour navigation on every step, so anyone can reopen the guide.
- R6. A small persistent "Demo" label appears in the story on all 14 steps.
- R7. The guide never blocks the page. The tour links, comments, and embedded screens stay usable while it is open.
- R8. The guide does not open itself in Try mode (`?try=1`), on `#tour-comments` or `#tour-end`, in an editor view, or when scripts are off.

## Planning Contract

- KTD1. **New script `app/demo/guide.js`, loaded after `tour.js`.** Keep the guide out of `tour.js`. No library.
- KTD2. **Non-modal dialog.** Use `role="dialog"`, `aria-labelledby`, no focus trap. Opening moves focus to the pop-up heading. Escape closes. Closing returns focus to the "Show me around" button, or to the tour heading if the guide opened itself.
- KTD3. **Anchored on wide screens, docked on narrow ones.** At 900 px and up, place the pop-up beside its target and keep it inside the viewport. Below that, dock it to the bottom at no more than 45% of the viewport height, and scroll the target into the space above it.
- KTD4. **Targets inside frames.** Frames are same-origin. Compute the target's rectangle from the frame offset plus its rectangle inside the frame. Draw the highlight in the parent page with `pointer-events: none`. Reposition on resize, scroll, frame load, frame height change, and the large-type toggle. If a target is missing or hidden, point at the whole frame. Never show a broken pop-up.
- KTD5. **Copy lives in `data/copy/demo.json`** under `guide`, rendered through the existing `leaf` pattern, so the editor can change it. Anchors live in code, not copy.
- KTD6. **`sessionStorage` only.** Nothing is sent or kept after the tab closes. If storage throws, the guide still works for that page.
- KTD7. **Motion.** One short fade and rise. None under `prefers-reduced-motion`.
- KTD8. **Ship from the branch to DEV.** Do not merge to `main` before Damien approves production, because a later release from `main` would carry the pop-ups with it.

## Implementation Units

- U1. Copy, schema, and build output for the welcome pop-up, the per-step pop-ups, the button, and the Demo label.
- U2. `guide.js` and its styles.
- U3. Tests: unit tests for state and placement, build tests for copy coverage of all 14 steps, and browser checks at 390 px and 1280 px in `tools/verify_demo_tour.js`. Existing checks that expect focus on the heading set the guide to closed first; they keep every current assertion.

## Verification Contract

- `python3 tools/build_site.py --check` and the demo Python and Node tests pass.
- `node tools/verify_demo_tour.js` and `node tools/a11y_audit.js` report no failures, including with the guide open.
- On DEV, a signed-out browser completes both paths using only the pop-ups, at 390 px and 1280 px.

## Definition of Done

The pop-ups run on DEV, the evidence is recorded in `docs/uat/`, production is unchanged, and Damien has the DEV link.
