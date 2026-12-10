---
title: Keep fenced examples out of the Legal Practicum task report
date: 2026-12-10
type: fix
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-plan-bootstrap
execution: code
---

# Keep fenced examples out of the Legal Practicum task report

## Goal Capsule

The report and reminder reflect the real TODO list even when its Markdown examples contain task rows or headings. Track fence delimiters in the existing parser (KTD1). Follow the worker task and repository rules for verification and local commits. The orchestrator owns delivery.

## Product Contract

### Summary

Recognize backtick and tilde fences while scanning `docs/TODO.md`.

### Problem Frame

The parser toggles on every left-stripped line beginning with three backticks. It misses tilde fences and can resume parsing inside a backtick example after a shorter run or an apparent closer with trailing text.

### Requirements

- R1. A fence of three or more matching backticks or tildes closes only with the same delimiter, at least the opening length, and optional trailing spaces or tabs. An unclosed fence runs to EOF.
- R2. Fence contents contribute neither tasks nor section headings. Outside fences, preserve task fields, sections, order, and report and dedupe behavior.
- R3. Verify report output and dedupe with a synthetic task file and an injected fake publisher.

## Planning Contract

- KTD1. Track the opening delimiter run in `parse_tasks` and handle fence lines before heading and task recognition. Retain the scanner's existing tolerance for leading whitespace. Recognize an opener with optional info text, disallowing embedded backticks in a backtick fence's info string.

## Implementation Units

### U1. Fence parsing and regression coverage

**Goal** Prevent example content from reaching the report or moving the current section.

**Requirements** R1, R2, R3. No dependencies.

**Files** `tools/todo_report.py`, `tools/tests/test_todo_report.py`.

**Approach** Use the existing parser tests for task IDs and sections, and the existing fake publisher harness for report text and a saved signature.

**Execution note** Demonstrate the regression with failing tests before changing the parser.

**Test scenarios**

- Check tilde and longer backtick fences containing shorter runs, other delimiters, and same-delimiter lines with trailing text. Verify a valid closer resumes task parsing in the original section.
- Check an unclosed fence at EOF and a backtick line with an invalid info string.
- Change only a fenced example after a fake publish. Verify the report excludes the example and the second run stays silent.

**Verification** The new regressions and existing task-report tests pass with system Python.

## Verification Contract

Run both report test files and the documented preflight without browser gates before committing. Compare offline failures against the starting ref and give the orchestrator the host preflight command.

## Definition of Done

The regressions reproduce on the original parser and pass on the fix. Commit only the plan, parser, and regression tests using explicit paths. Record test results and remaining host gates in the untracked worker report.
