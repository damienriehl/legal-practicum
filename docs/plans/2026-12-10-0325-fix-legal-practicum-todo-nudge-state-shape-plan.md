---
title: Recover the Legal Practicum task report from invalid nudge state - Plan
type: fix
date: 2026-12-10
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-plan-bootstrap
execution: code
---

# Recover the Legal Practicum task report from invalid nudge state - Plan

## Goal Capsule

Keep the task report and scheduled nudge usable when the saved signature file contains valid JSON in the wrong shape. Use the existing recovery path for unreadable state and verify the lifecycle with a fake publisher.

## Product Contract

### Summary

Treat every JSON value with a non-object top level as unreadable nudge state.

### Problem Frame

`load_state` passes through any parsed JSON value. The report then looks up its previous signature with `.get()`, which raises for arrays, strings, and null before the dry-run preview or notification can finish.

### Requirements

- R1. Read JSON objects as saved state and handle other top-level values like a missing or unreadable file.
- R2. For a non-object state file, render the expected dry-run report and preserve the original bytes without publishing.
- R3. After a successful fake send, store a valid signature state and suppress a repeat of the same nudge.
- R4. Preserve task grammar and the production notification flow.

## Planning Contract

- KTD1. Check the top-level type in `load_state`, where the unreadable-file fallback already lives. Keep signature lookup and the save-after-send sequence in `run`.

## Implementation Units

### U1. Restore report and nudge recovery

**Goal** Let the report complete and the next successful send recover the state file. Covers R1–R4 and has no unit dependencies.

**Files** `tools/todo_report.py` and `tools/tests/test_todo_report.py`.

**Approach** Follow KTD1 and reuse `RunTests`, its temporary state file, and `FakePublisher` to exercise the real report entry point.

**Execution note** Demonstrate the three failures before changing the loader.

**Test scenarios**

- For an array, a string, and null, check the dry-run report counts and notification preview, zero fake sends, and byte-for-byte preservation of the source file.
- For each of the same three values, follow the dry run with a successful fake send. Check the saved signature and open count against the report, then repeat the run and verify that it stays silent.

## Verification Contract

Run the focused standard-library tests and the documented preflight gates available offline before each commit. Compare failures with the starting commit and record pending host checks.

## Definition of Done

The regression fails for all three shapes before the fix and passes afterward. Commit the plan and the tested fix in focused commits. Record verification and host follow-up in the untracked worker report.
