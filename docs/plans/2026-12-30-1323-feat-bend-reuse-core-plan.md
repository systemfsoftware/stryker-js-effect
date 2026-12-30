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
- **Out of scope:** Changing the public Stryker API or weakening an existing reuse rule; this work replaces internal rule copies with the compiled core while preserving the shipped behavior.

## Package layout: `packages/stryker-js-reuse-core/`

- **Package decision: KEEP.** The package compiles Bend to `dist/Core.mjs`; its only user, `apps/stryker-js`, is built by TypeScript/tsdown and cannot compile or run Bend.
- The rules PR adds `Core.bend`, `LAWS.bend`, `core.d.mts`, and `package.json` for the private `@systemfsoftware/stryker-js-reuse-core` workspace package.
- `package.json` exports `core.d.mts` as its types and `dist/Core.mjs` as its default module. Its `build` script verifies that the `LAWS.bend` digest matches `FREEZE.json` and then compiles `Core.bend` to `dist/Core.mjs`.
- The proofs PR adds `PROOF.bend` and the baked `FREEZE.json`, replaces the initial compile-only build script with the `LAWS.bend`-hash-gated build, and adds the package `proof` script that runs `bend PROOF.bend --verdict`.
- The package build emits only `dist/` and ships `core.d.mts`; no generated module is kept in `apps/stryker-js/src/`.

## Fallow boundary zone: `.fallowrc.json`

- Add `library/stryker-js-reuse-core` covering `packages/stryker-js-reuse-core/**`, with `packages/stryker-js-reuse-core/core.d.mts` as its public file.
- Add `apps/stryker-js/src/reuse-core.schema.ts` to the `engine/core` patterns and public files.
- Allow `library/stryker-js-reuse-core` from `engine/core` and `engine/planning`, so the schema and planning workflows can import the compiled core without widening other zones.

## Wiring in `apps/stryker-js`

- `src/reuse-core.schema.ts` maps strings and digests to `Nat` tokens and supplies the list/array adapters for the compiled core.
- `src/dry-run-coverage.schema.ts` and `src/IncrementalDiff.schema.ts` encode the core commands, decisions, refusal reasons, and outcomes; they do not keep a second copy of the reuse rules.
- `src/dry-run-reuse.workflow.ts`, `src/incremental-diff.workflow.ts`, `src/run/dry-run-choice.ts`, and `src/run/incremental-reuse.cell.ts` call the compiled core for reuse, prior-choice, incremental-diff, and closure-evidence decisions. They retain only I/O, schema validation, hashing, and token mapping.
- `src/modules/planning.ts` re-exports the planning-facing types and helpers.
- `package.json` adds the workspace dependency, `tsdown.config.ts` bundles the compiled core into the app, and `pnpm-lock.yaml` records the workspace link.
- A core-returned record index or prior-candidate index that falls outside the host list fails loudly instead of silently dropping an outcome or looking up an unvalidated entry.

## Proof and build gates

- The package `proof` script runs `bend PROOF.bend --verdict` and must print `ALL PROOFS CHECK`; the final proofs head also passes the recorded draft checks.
- The package `build` script checks the `LAWS.bend` hash against `FREEZE.json` before compiling, so a stale freeze record fails the workspace build.
- The freeze record enforces the frozen declarations and the `LAWS.bend` hash.

## Delivery split

1. **Rules:** the reuse core package (`Core.bend`, `LAWS.bend`, `core.d.mts`, `package.json`) and its `.fallowrc.json` boundary declaration.
2. **Wiring:** the app schemas, workflows, package/lockfile/bundle wiring in `apps/stryker-js`, and removal of the TypeScript rule copies.
3. **Proofs:** `PROOF.bend`, the baked `FREEZE.json`, the `LAWS.bend`-hash-gated package build, and the package `proof` script.

## Verification

- Reuse package build, workspace build, typecheck, lint, and the reuse property tests pass.
- `bend PROOF.bend --verdict` prints `ALL PROOFS CHECK`; the freeze record is enforced.
- The final proofs head passes the recorded draft checks and leak-scans clean of internal identifiers and local paths.
