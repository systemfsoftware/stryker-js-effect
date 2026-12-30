---
title: Prove Stryker sharding rules in a Bend core - Plan
type: feat
date: 2026-12-30
topic: feat-bend-cores
artifact_contract: ce-unified-plan/v1
product_contract_source: post-hoc-execution
execution: code
---

# Prove Stryker sharding rules in a Bend core - Plan

## Goal Capsule

- **Objective:** Stryker's sharding, reuse and mutant-settlement decisions live in proved Bend cores, and the shipped package runs the compiled core code rather than hand-copied rules.
- **Means:** State the shard-planning, shard-report merge and incremental-report union laws in `LAWS.bend`, implement the shared operations in `Core.bend`, prove every law in `PROOF.bend`, compile `Core.bend` to the module the application consumes, and wire the compiled core into the existing TypeScript row types.
- **Proof gate:** Root `pnpm proof` runs the cached Turbo `proof` task. The sharding core's proof task runs `bend PROOF.bend --verdict` and must print `ALL PROOFS CHECK`; the build also checks `FREEZE.json` against the frozen declarations and the `LAWS.bend` hash (freeze enforced). Proof checking is a workspace task and is not part of the Nix artifact build.
- **Package layout:** Each core is a private workspace package under `packages/<name>-core/` with `Core.bend`, `LAWS.bend`, `PROOF.bend`, proof helper modules, `FREEZE.json`, a hand-written `core.d.mts`, and a `package.json` whose build emits `dist/Core.mjs`. `packages/stryker-js-sharding-core/` owns the sharding, report-merge and incremental-union rules. `apps/stryker-js/` owns the row schemas, workflow adapters, `testResources/bench-sharding.ts`, and the bundle wiring; no generated module is kept in `src/`.
- **Toolchain:** The root flake and `nix/flake.nix` pin the Bend compiler and proof kernel; `nix/stryker.nix` contributes it to the workspace build and the dev shell. `turbo.json` declares the cached `proof` task with `.bend` sources, package manifests and both flake/lock files as inputs and no outputs.
- **Out of scope:** Changing the public Stryker API or weakening an existing rule; this work replaces internal rule copies with the compiled core while preserving the shipped behavior.
