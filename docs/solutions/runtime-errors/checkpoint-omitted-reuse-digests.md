---
title: An interrupted run's checkpoint omitted the closure digests needed to reuse its settled results
date: 2026-12-28
category: runtime-errors
module: stryker-js
problem_type: logic_error
component: tooling
severity: high
applies_when:
  - "Writing a mid-run checkpoint or any partial incremental report"
  - "Changing fields carried by MutationReportingInput or a reuse record"
symptoms:
  - "A resumed run reports closureChanged for every mutant recorded in the checkpoint"
  - "A run killed after settling mutants reuses none of them on the next invocation"
root_cause: logic_error
resolution_type: code_fix
tags: [incremental, checkpoint, reuse, closure-digest, resume]
---

# An interrupted run's checkpoint omitted the closure digests needed to reuse its settled results

## Problem

A mid-run checkpoint is an incremental record. A later run reads it through the
same `PreviousReuseRecord` parser as a finished report and matches each record
against `IncrementalDiff` cache keys. When the checkpoint writer left
`closureDigest` unset, the record was structurally valid but could never match,
so the resumed run refused every settled record with `closureChanged` and
re-ran all mutants. The same omission risk applied to `programDigest` for
CompileError records and to timeout evidence for Timeout records.

## Wrong Assumption

The report and checkpoint writers were assumed to provide the same reuse
metadata because both go through `slimIncrementalReport`.
`MutationReportingInput.closureDigestsByMutantId` was optional, so
`writeCheckpoint` could omit it and typecheck; only `reportAll` passed the
digests produced by reuse planning. A partial checkpoint used the same schema
as a final report, so its missing key looked like an ordinary uncached run
rather than an incomplete record.

## Mechanism

1. `IncrementalDiff.matchingKey` compares `PreviousReuseRecord.closureDigest`
   against the fresh closure digest and refuses `closureChanged` when they
   differ.
2. `writeCheckpoint` built its reporting input through `reportingInputOf`
   without closure digests; `slimIncrementalReport` therefore stamped no
   `closureDigest` on any checkpoint mutant.
3. On the next invocation every record—including records the checkpoint marked
   settled—had an empty stored digest, so nothing was remembered.

## Architectural Invariants

- A checkpoint and the final report for one run carry the same reuse metadata.
  The checkpoint writer receives closure digests and the program digest from the
  reuse plan that already computed them; it never recomputes or defaults them.
- Every field a reuse key depends on is required at the single reporting-input
  boundary, so a new writer cannot silently omit it. A field is optional only
  where absence is a real downstream state and its reader handles it explicitly.
- A partial record may be missing unsettled work, never the cache-key inputs
  that let its settled work be reused.

## How to Spot It

- An optional field on a shared reporting input where one writer supplies it
  and another omits it.
- A resumed run whose `ReuseReported` event lists `closureChanged`, or loses
  timeout evidence, despite a checkpoint containing settled mutants.
- A checkpoint record that decodes against the reuse schema but misses a field
  read by `matchingKey` or `closureDigestChanged`.

## What Would Have Caught It

- Making every reuse metadata field required on `MutationReportingInput` and on
  the helper that builds it surfaces any writer that forgets one at typecheck
  time.
- An end-to-end run that kills a fresh incremental run after a settled mutant
  is written, resumes with the same command, and compares the resumed report
  against a clean report while asserting both reused counts and exact refusal
  reasons. The run-agreement integration suite covers that path.
