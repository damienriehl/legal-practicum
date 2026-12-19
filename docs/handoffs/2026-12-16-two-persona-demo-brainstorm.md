# Handoff: two-persona demo brainstorm (2026-12-16)

## State

- **Planning complete.** The team finished the requirements, implementation plan, and review. [Implementation plan](../plans/2026-12-16-0735-feat-two-persona-demo-plan.md)
- **PR1 released.** The team built and reviewed U1–U6, merged PR #137 and follow-up PR #138, and released `cda8ae39` to production on 2026-12-16. [Release record](../uat/2026-12-16-demo-pr1/README.md)
- **PR2 released.** The team built U7–U9, merged PR #140 and follow-up PR #141, and released `7f354048` to production on 2026-12-17 UTC. The six Faculty steps now frame real pages. [Release record](../uat/2026-12-16-demo-pr2/README.md)
- **PR3 merged.** PR #143 added reviewer comments, PR #144 fixed the bot-check loader, and PR #145 added the spend cap, key safety, and Try mode (U10–U12). The shared Worker serves the new API in DEV and production. Production Pages still serves PR2 at `7f354048`. The Worker has no AI key. [Release record](../uat/2026-12-17-demo-pr3/README.md)
- **Target date.** Aim for Monday, January 4, 2027, and put quality ahead of the date.

## What was decided

The project owner reviewed the course team’s December correspondence and the Dec 9 call, then chose a Student and Faculty guided tour on the home page. The plan's Key Decisions section records each choice and the alternative it beat. Design refresh, outreach letters, credits, and the exercise catalog are deferred; see the plan's "How This Work Fits Together."

## Next step

- **Refreshed 2026-12-19.** State unchanged since the PR3 release record merged: PRs #143 through #147 are on `main`; DEV and the Worker run `06ce8ee4`; production's site still serves the PR2 build; no AI key is stored. Still open: the one human `[test]` comment on DEV that gates the production release, and a re-walk of PR #146's four fixes on DEV.
- **Learnings not yet captured.** No `docs/solutions/` entry exists for PR2 or PR3. Three are worth writing with `ce-compound`: a gate stub that tolerated a call the real bot-check provider rejects (the form failed for every visitor while the gate passed; see PR #144); browser scenarios written by workers that cannot launch a browser first meet the code on the host, so each round needs a browser-capable pass; a tour copy change moves the build stamp and leaves the generated persona bundle stale, failing bundle parity (see PR #146).

- **In progress (2026-12-17).** The DEV walk found four Try defects. PR #146 fixed them (`main` = `06ce8ee4`), and DEV and the Worker run that build. No DEV re-walk has run on it. The DEV comment form loads the human check. A person still needs to send a test comment and read it in the inbox.

1. Re-walk the four fixed Try defects on DEV (PR #146 is merged). [PR3 release record](../uat/2026-12-17-demo-pr3/README.md)
2. Get one human test comment on DEV. Complete the bot check, send a comment prefixed `[test]`, and verify it on the editing site’s Reviewer comments page.
3. Release production and repeat the headed walk there at 1280×800 and 390×844. Record the deploy and walk. [Pre-user production deploy](../pre-user-prod-deploy.md)
4. When the key arrives, run the spend proof and the private-window live interview and feedback walk. Record the results. [Verification Contract](../plans/2026-12-16-0735-feat-two-persona-demo-plan.md#verification-contract)
5. Retire this handoff once the plan and UAT record hold its content. [U13 step 9](../plans/2026-12-16-0735-feat-two-persona-demo-plan.md#u13-release-and-walkthrough)

## Model for the build session

The project owner asked on 2026-12-16 that the build session run on Fable. This is a one-session request. Change no settings default.

## Owner actions

- **DEV comment.** Send the one test comment and confirm it in the inbox before the Pages release.
- **API key.** Confirm live provider pricing and read the enablement procedure before creating the dedicated Anthropic key. Check whether the subscription includes API credit in the Anthropic Console. The Worker has no key today. [Key enablement](../prod-enable.md#enable-hosted-ai-for-the-demo-tour)
- **Read-only link.** The course lead’s Dec 12 request for a read-only link still needs a reply. The public site is read-only. Sending the reply in the owner’s voice needs approval.
- **Rewrite threshold.** Ask the course lead whether “lower than a four” from Dec 2 was intended. The plan follows the Fall 2025 handbook and uses a score below 6.

## Constraints to carry

- The repository is public. Forwarded course materials name real people and must stay out of it (plan R26).
- Answer keys and instructor notes stay off the public site (plan R24).

## To resume from the handoff in the new session

```sh
/compound-engineering:ce-handoff resume docs/handoffs/2026-12-16-two-persona-demo-brainstorm.md
# Private companion (machine-local, outside Git): see the home box's ce-handoffs state directory for this repo, same filename
```
