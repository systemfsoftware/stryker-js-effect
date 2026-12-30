---
title: Prove Stryker mutant settlement rules in a Bend core - Plan
type: feat
date: 2026-12-30
topic: feat-bend-mutant-core
artifact_contract: ce-unified-plan/v1
product_contract_source: post-hoc-execution
execution: code
---

# Prove Stryker mutant settlement rules in a Bend core - Plan

## Goal Capsule

- **Objective:** Stryker's mutant test-planning, checked-plan partitioning and settlement-counting decisions live in a proved Bend core, and the shipped package runs the compiled core code rather than hand-copied rules.
- **Means:** State the mutant-settlement laws in `LAWS.bend`, implement the shared operations in `Core.bend`, prove every law in `PROOF.bend`, compile `Core.bend` to the module the application consumes, and wire the compiled core into the existing TypeScript workflow rows.
- **Proof gate:** Root `pnpm proof` runs the cached Turbo `proof` task. The mutant core's proof task runs `bend PROOF.bend --verdict` and must print `ALL PROOFS CHECK`; the build also checks `FREEZE.json` against the frozen declarations and the `LAWS.bend` hash. Proof checking is a workspace task and is not part of the Nix artifact build.
- **Package layout:** `packages/stryker-js-mutant-core/` is a private workspace package with `Core.bend`, `LAWS.bend`, `ProofCommon.bend`, `ProofHelpers.bend`, `PROOF.bend`, `FREEZE.json`, a hand-written `core.d.mts`, and a `package.json` whose build emits `dist/Core.mjs`.
- **Out of scope:** Changing the public Stryker API or weakening an existing rule; this work replaces internal rule copies with the compiled core while preserving the shipped behavior.

## Package decision

- **Verdict:** KEEP (`@systemfsoftware/stryker-js-mutant-core`).
- **Reason:** Its only user, `@systemfsoftware/stryker-js`, is built by TypeScript and cannot run the Bend proof compiler and kernel that build and check this package. The package owns the Bend sources, proof task and compiled module, keeping the app build on TypeScript.

## Mutant core package layout

- `Core.bend`: pure definitions for mutant test planning, checked-plan partitioning, settlement conservation and ignored-reason counting. Every host-compared name is a Nat token; statuses and coverage modes are closed constructors.
- `LAWS.bend`: the 23 claimed laws over the core definitions.
- `ProofCommon.bend`: shared lemmas for count and conservation appends, transitions and plan decisions.
- `ProofHelpers.bend`: planning, ordering and checked-plan proof chains that build on `ProofCommon.bend`.
- `PROOF.bend`: the law map that imports the helper modules and closes all 23 laws.
- `FREEZE.json`: the frozen declaration set (283 declarations) and the `LAWS.bend` digest.
- `core.d.mts`: the hand-written declaration contract for the compiled module.
- `package.json`: private package exporting `.` as types `./core.d.mts` and default `./dist/Core.mjs`; `build` checks the `LAWS.bend` hash in `FREEZE.json` before running `bend Core.bend -o dist/Core.mjs`; `proof` runs `bend PROOF.bend --verdict`.

## Boundary and architecture

- `.fallowrc.json` adds the `library/stryker-js-mutant-core` zone for `packages/stryker-js-mutant-core/**` and declares `packages/stryker-js-mutant-core/core.d.mts` public.
- The `engine/checker`, `engine/lifecycle` and `engine/planning` zones may import `library/stryker-js-mutant-core`; no other zone may.
- No generated core module is kept in `apps/stryker-js/src`; the host keeps I/O, schema validation, string-to-Nat token mapping and closed-constructor mapping.

## App wiring

- `apps/stryker-js/src/plan-mutant-tests.workflow.ts` maps workflow rows to the core request, calls the compiled planner and maps decisions back; the hand-copied planning rules are removed.
- `apps/stryker-js/src/Checker/partition-checked-plans.workflow.ts` and `apps/stryker-js/src/Checker/partition-checked-plans.schema.ts` map checked entries to the core partitioner and back; the hand-copied partitioning rules are removed.
- `apps/stryker-js/src/run/mutant-settlement.ts` calls the compiled core for settlement and ignored-reason counting; the hand-copied settlement rules are removed.
- `apps/stryker-js/src/planning/plan-mutant-tests.schema.ts` holds the core request and reply types plus the test-id token mapping.
- `apps/stryker-js/package.json` adds the `@systemfsoftware/stryker-js-mutant-core` workspace dependency.
- `apps/stryker-js/tsdown.config.ts` bundles `@systemfsoftware/stryker-js-mutant-core` through `alwaysBundle`.
- `pnpm-lock.yaml` records the workspace importer and the app's workspace link.

## Changeset and learning

- `.changeset/mutant-settlement-core.md` records the patch release for `@systemfsoftware/stryker-js`.
- `docs/solutions/architecture-patterns/an-index-law-over-a-total-accessor-needs-an-in-bounds-premise.md` records the learning that an indexed law over a total accessor needs an explicit in-bounds premise.

## Verification contract

- `bend PROOF.bend --verdict` prints `ALL PROOFS CHECK` with 23 laws and 23 proof definitions.
- `FREEZE.json` enforces 283 declarations and the package build rejects a `LAWS.bend` digest mismatch.
- Build, typecheck and lint pass for `apps/stryker-js` and `packages/stryker-js-mutant-core`.
- Targeted tests `plan-mutant-tests.workflow.property.test.ts`, `partition-checked-plans.workflow.property.test.ts` and `readmit-subsumed.workflow.property.test.ts` pass.
- The work ships as stacked PRs: rules and wiring, proof lemmas, proofs, and freeze.
