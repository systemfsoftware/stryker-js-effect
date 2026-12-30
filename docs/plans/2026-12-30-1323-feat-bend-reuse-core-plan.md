---
title: Prove Stryker reuse rules in a Bend core - Plan
type: feat
date: 2026-12-30
topic: feat-bend-cores
artifact_contract: ce-unified-plan/v1
product_contract_source: post-hoc-execution
execution: code
---

# Prove Stryker reuse rules in a Bend core - Plan

## Goal Capsule

- **Objective:** Stryker's decisions about reusing earlier dry-run and incremental mutation results live in a proved Bend core, and the shipped package runs the compiled core rather than hand-copied rules.
- **Means:** State the reuse rules in `LAWS.bend`, implement the shared operations in `Core.bend`, prove every law in `PROOF.bend`, compile `Core.bend` to the module the application consumes, and replace the TypeScript rule copies with thin host mappings.
- **Rule:** An old result is reused only when everything it depended on is equal, an unchanged project is always reused when its evidence is complete, and missing evidence is never equal to present evidence.
- **Proof gate:** The reuse core's `proof` task runs `bend PROOF.bend --verdict` and must print `ALL PROOFS CHECK`. The package build verifies `FREEZE.json` against the frozen declarations and the `LAWS.bend` hash (freeze enforced).
- **Package layout:** `packages/stryker-js-reuse-core/` is a private workspace package containing `Core.bend`, `LAWS.bend`, `core.d.mts`, and `package.json`; its build emits `dist/Core.mjs`. The proofs PR adds `PROOF.bend`, `FREEZE.json`, the freeze-hash build check, and the package `proof` script.
- **Fallow boundary zone:** `.fallowrc.json` declares `library/stryker-js-reuse-core` for `packages/stryker-js-reuse-core/**`, with `core.d.mts` as its public file, and permits the engine schema and core boundary zones to import the reuse core.
- **Wiring in apps/stryker-js:** `reuse-core.schema.ts` maps strings and digests to `Nat` tokens; `dry-run-coverage.schema.ts`, `IncrementalDiff.schema.ts`, the reuse workflows, `dry-run-choice.ts`, and `incremental-reuse.cell.ts` call the compiled core and keep only I/O, schema validation, hashing, and token mapping. Impossible core outputs fail loudly instead of being dropped.
- **Out of scope:** Changing the public Stryker API or weakening an existing reuse rule; this work replaces internal rule copies with the compiled core while preserving the shipped behavior.

## Delivery split

1. **Rules:** the reuse core package (`Core.bend`, `LAWS.bend`, `core.d.mts`, `package.json`) and its `.fallowrc.json` boundary declaration.
2. **Wiring:** the host schemas and workflows in `apps/stryker-js`, the workspace dependency and bundle wiring, and removal of the TypeScript rule copies.
3. **Proofs:** `PROOF.bend`, the baked `FREEZE.json`, the freeze-hash package build check, and the package `proof` script.

## Verification

- Reuse package build, workspace build, typecheck, lint, and the reuse property tests pass.
- `bend PROOF.bend --verdict` prints `ALL PROOFS CHECK`; the freeze record is enforced.
- The final proofs head passes the recorded draft checks and leak-scans clean of internal identifiers and local paths.
