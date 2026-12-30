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

## Goal capsule

- Objective: mutant test planning, checked-plan partitioning and settlement counting run from a proved Bend core.
- Means: laws in `LAWS.bend`, operations in `Core.bend`, proofs in `PROOF.bend`; the app runs compiled `dist/Core.mjs`.
- Proof gate: root `pnpm proof` runs cached Turbo `proof`; `proof` runs `bend PROOF.bend --verdict` (`ALL PROOFS CHECK`); build checks the `LAWS.bend` hash in `FREEZE.json`.
- Package decision: KEEP; only user is built by TypeScript and cannot run the Bend compiler/kernel.

## Package layout: `packages/stryker-js-mutant-core/`

- `Core.bend` rules; `LAWS.bend` 23 laws; `ProofCommon.bend` shared lemmas; `ProofHelpers.bend` proof chains; `PROOF.bend` law map.
- `FREEZE.json` frozen declarations (283) and `LAWS.bend` digest; `core.d.mts` host contract.
- `package.json`: private; exports `.` (types `core.d.mts`, default `dist/Core.mjs`); build checks the `LAWS.bend` hash then `bend Core.bend -o dist/Core.mjs`; `proof` runs `bend PROOF.bend --verdict`.

## Boundary and app wiring

- `.fallowrc.json` adds `library/stryker-js-mutant-core` for `packages/stryker-js-mutant-core/**`, marks `core.d.mts` public, allows imports only from `engine/checker`, `engine/lifecycle` and `engine/planning`.
- `apps/stryker-js/src/plan-mutant-tests.workflow.ts`, `Checker/partition-checked-plans.workflow.ts`, `Checker/partition-checked-plans.schema.ts`, `run/mutant-settlement.ts` and `planning/plan-mutant-tests.schema.ts` map rows and tokens to the compiled core; TypeScript rule copies are removed; host keeps I/O, schemas, token/constructor mapping.
- `apps/stryker-js/package.json` adds the workspace dependency; `tsdown.config.ts` bundles the core; `pnpm-lock.yaml` records the link.
- `.changeset/mutant-settlement-core.md` patch changeset; `docs/solutions/architecture-patterns/an-index-law-over-a-total-accessor-needs-an-in-bounds-premise.md` records the in-bounds premise.
