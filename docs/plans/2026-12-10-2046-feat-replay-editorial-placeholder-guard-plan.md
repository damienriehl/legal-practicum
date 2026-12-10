---
title: Replay the editorial placeholder guard - Plan
type: feat
date: 2026-12-10
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-plan-bootstrap
execution: code
item_id: so-7
---

# Replay the editorial placeholder guard - Plan

## Goal Capsule

- **Objective** — Students receive public practicum materials free of the recognized unresolved editorial markers.
- **Means** — Replay the two commits from PR #116 onto current main (KTD1).
- **Authority** — The owner-approved so-7 task governs delivery. PR #116 supplies the guard's scope and regression tests.
- **Delivery** — The worker prepares local commits for one replacement PR. The orchestrator publishes it and closes #116 once the replacement is open.

## Product Contract

### Problem Frame

At `origin/main` (`978e405`), the SSNP template already defines ZOPA. The checked-out main history, preflight, release validator, and tests show that the guard to prevent similar notes from reaching publication has yet to land.

### Requirements

- R1. Preserve PR #116's closed marker policy, artifact carriers, and diagnostics. Real teaching questions and template fields must still pass.
- R2. Run the shared scanner after site generation and against the configured Pages artifact in the frozen candidate checkout before publication or reactivation.
- R3. Keep the replay limited to the two commits above merge base `f29ad01` and the so-7 plan. Preserve the existing main preflight checks and the original PR tests.

## Planning Contract

- KTD1. Replay `cd4a22b` and `69ae45c` in order. Keep the original so-3 plan as historical context. Its content prerequisite is satisfied by the current SSNP template.
- KTD2. If the preflight patch conflicts, add the scanner immediately after the checked build and retain main's `check_public_repository` call. That call follows the site's publication flag.
- KTD3. Use the existing production validator and fencing path with the configured artifact root. Keep the DEV build and recovery behavior outside the replay scope.

## Implementation Units

### U1. Replay the source commits

**Requirements** — R1–R3.

**Files** — `docs/plans/2026-10-27-2051-feat-reject-editorial-placeholders-plan.md`, `README.md`, `docs/prod-release-operations.md`, `tools/preflight.sh`, `tools/check_editorial_placeholders.py`, `tools/prod_release_daemon.py`, `tools/prod_release_executor.py`, and the four regression modules named below.

**Approach** — Preserve each source commit's intent and ancestry receipt. Compare each replay with its source and keep the conflict resolution in the preflight check ordering.

**Test scenarios**

- `tools/tests/test_editorial_placeholders.py` covers location reporting, publication carriers including ZIP members, clean teaching text, and scan errors.
- `tools/tests/test_editorial_placeholder_preflight.py` verifies the scanner is ordered after generation and before the browser gates.
- `tools/tests/test_prod_release_daemon.py` checks that release validation receives the configured artifact root.
- `tools/tests/test_prod_release_executor.py` checks that the real scanner rejects a marker in the supplied artifact and accepts a clean control.

**Verification** — Run the four regression modules against local fixtures and scan the generated public artifact.

## Verification Contract

Run `bash tools/preflight.sh --no-browser` before each commit and record the gate counts and exit status. Use a baseline run on `978e405` to identify sandbox or network failures and retain all real checks in the script. The anonymous public-repository probe and browser suite require host evidence where the sandbox cannot run them.

## Definition of Done

The local branch contains the replayed PR #116 commits and this plan. The replay diff preserves current main behavior, the regression modules pass, and the worker report records the commits, gate results, and replacement PR steps.
