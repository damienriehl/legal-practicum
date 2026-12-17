# Handoff: two-persona demo brainstorm (2026-12-16)

## State

- **Planning complete.** The team finished the requirements, implementation plan, and review. [Implementation plan](../plans/2026-12-16-0735-feat-two-persona-demo-plan.md)
- **PR1 released.** The team built and reviewed U1–U6, merged PR #137 and follow-up PR #138, and released `cda8ae39` to production on 2026-12-16. [Release record](../uat/2026-12-16-demo-pr1/README.md)
- **PR2 released.** The team built U7–U9, merged PR #140 and follow-up PR #141, and released `7f354048` to production on 2026-12-17 UTC. The six Faculty steps now frame real pages. [Release record](../uat/2026-12-16-demo-pr2/README.md)
- **Work ahead.** PR3 (U10–U12, comments and live AI) awaits implementation.
- **Target date.** Aim for Monday, January 4, 2027, and put quality ahead of the date.

## What was decided

Damien reviewed John's and Abby's December correspondence and the Dec 9 call, then chose one piece of work: a Student and Faculty guided tour on the home page. The plan's Key Decisions section records each choice and the alternative it beat. Design refresh, outreach letters, credits, and the exercise catalog are deferred; see the plan's "How This Work Fits Together."

## Next step

Run `ce-work` on `docs/plans/2026-12-16-0735-feat-two-persona-demo-plan.md` for PR3 (U10–U12).

- **In progress (2026-12-17).** PR3 is being built as two branches from `main` at `eede1601`: `feat/demo-pr3-comments` (reviewer comments, U10) and `feat/demo-pr3-live-ai` (spend counter, models, key safety, U11; Try mode, U12, follows on it). Each ships as its own pull request after the full preflight and a Codex review. Review verdicts and worker reports are in each worktree's untracked `.codex-out/`. Until both merge, check `git branch -r` for these branches before starting PR3 work again.
- **Order.** Build U11 (spend counter, models, key safety) and U10 (reviewer comments) first; U12 (Try mode) depends on U11.
- **Worker deploys are live for production.** One Worker serves DEV and production. Run the Worker tests before every Worker deploy.
- **Implementation waves.** Assign implementation to Codex workers in a worktree. Have the host rerun every gate.
- **Browser runs.** Codex workers cannot launch a browser. Run the browser gates on the host with `TMPDIR=/tmp`, and use a browser-capable worker for fix loops.
- **Try on Faculty steps.** Faculty controls are locked in the tour (`watch=1`) and work on the standalone pages. Try mode should unlock them in the frame.
- **Faculty end card.** Replace "A comment form is planned for this tour." when the comment form ships.
- **Merge and deploy.** Merge from the daemon checkout under its lock only when `main` equals the tip the branch merged. Then deploy the DEV site and Worker together.
- **Headed walkthrough.** Walk DEV before production, and complete the bot check by hand. Both earlier releases needed a fix PR after the first DEV walk.
- **Follow-ups.** See the open items in both release records, including the interview review chips that run past the frame on a phone. [PR2 record](../uat/2026-12-16-demo-pr2/README.md) · [PR1 record](../uat/2026-12-16-demo-pr1/README.md#open-follow-ups)
- **API key.** Store no API key until the team deploys and verifies U11's Worker.

## Model for the build session

Damien asked on 2026-12-16 that the build session run on Fable. This is a one-session request. Change no settings default.

## Owner actions (not blocking the build)

- **API key:** Live mode needs an Anthropic API key that Damien creates and stores as a production Worker secret. Production holds none today. No one has confirmed whether his subscription includes API credit; he checks in the Anthropic Console.
- **John's read-only link:** John's Dec 12 request for a link without editing power has no reply. The public site is already read-only. Any reply goes out in Damien's voice and needs his approval.
- **Rewrite threshold:** Ask John whether his Dec 2 "lower than a four" was intended. The plan follows the Fall 2025 handbook (below 6).

## Constraints to carry

- The repository is public. John's forwarded course materials name real people and must stay out of it (plan R26).
- Answer keys and instructor notes stay off the public site (plan R24).

## To resume from the handoff in the new session

```sh
/compound-engineering:ce-handoff resume docs/handoffs/2026-12-16-two-persona-demo-brainstorm.md
# Private companion (machine-local, outside Git): see the home box's ce-handoffs state directory for this repo, same filename
```
