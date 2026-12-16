# Handoff: two-persona demo brainstorm (2026-12-16)

## State

- **Done:** Requirements-only plan written and pushed: `docs/plans/2026-12-16-0735-feat-two-persona-demo-plan.md` on branch `docs/john-nov-suggestions-plan`. The branch was fast-forwarded to `main` first.
- **Done:** Implementation planning and document review. The same file now holds 16 technical decisions, 13 units in three PR groups, the Verification Contract, and the Definition of Done.
- **Not started:** All build work.
- **Target date:** Monday, January 4, 2027. Damien put quality ahead of the date.

## What was decided

Damien reviewed John's and Abby's December correspondence and the Dec 9 call, then chose one piece of work: a Student and Faculty guided tour on the home page. The plan's Key Decisions section records each choice and the alternative it beat. Design refresh, outreach letters, credits, and the exercise catalog are deferred; see the plan's "How This Work Fits Together."

## Next step

Run `ce-work` on the plan file, starting with PR1 (U1–U6). Store no API key until U11's Worker is deployed and verified (KTD9).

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
