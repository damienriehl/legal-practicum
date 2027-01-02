# Release record for demo walk-through pop-ups (2027-01-01)

## Summary

DEV only. Production is unchanged. The branch was deliberately kept out of `main` because a later release from `main` would carry the pop-ups to production. [Demo pop-ups plan](../../plans/2027-01-01-1830-feat-demo-walkthrough-popups-plan.md)

## Commits

- `bf8a867d` added the welcome, the persistent Demo label, and the guided pop-ups on all 14 Student and Faculty steps. Visitors can close and reopen the guide, and their choice carries across both paths in the same tab.
- `6bc3c0d2` preserved editor positions and kept the highlight on its target through late frame layout changes until the visitor interacted.
- This record's commit brings the target about 24 px below the top of the free space, clearing any sticky masthead, at both widths. A target already in the top third leaves the page still. The first pop-up hides Back, and returning to it focuses its heading.

## Strings and editor

The complete visitor copy is under `guide` in [data/copy/demo.json](../../../data/copy/demo.json).

- `label` and `reopen` contain the Demo label and the reopen button.
- `welcome` contains the heading, body, and both button labels (`start` and `explore`).
- `controls` contains `back`, `next`, `close`, `place`, `next_step`, and `finish`. `next_step` uses the existing destination heading.
- `steps.student` and `steps.faculty` contain every pop-up heading and body, two per step.

The dialog's editor candidates come after the existing candidates at the end of `main`. The inline Demo label and reopen button are locked so their placement adds no candidate positions. `test_guide_appends_candidates_without_shifting_existing_editor_positions` checks all 14 pages. The shared Worker was not deployed, so the new pop-up copy is unavailable for editing until its map is refreshed. [Editor-position regression test](../../../tools/tests/test_demo_tour.py)

## Gates and DEV walk

| Host gate on `6bc3c0d2` | Result |
| --- | --- |
| Tour browser checks | 70/70 passed |
| Accessibility audit | 0 FAIL |
| Persona journeys | 5/5 passed |

The signed-out DEV walk on `6bc3c0d2` used only the pop-ups at 390×844 and 1280×900. At each size it completed eight Student steps and six Faculty steps, with all 28 pop-ups highlighted and in the viewport. Closing persisted across a reload, and reopening worked. The only error was a missing favicon.

Final walk: pending
