---
title: A freeze digest check inlined in a build script bypassed typecheck and lint
date: 2026-12-31
category: build-errors
module: stryker-js-reuse-core
problem_type: build_error
component: tooling
symptoms:
  - "The package build invoked node -e with an inline JSON.parse and SHA-256 comparison"
  - "The freeze check was not covered by the package typecheck, lint or fallow gates"
root_cause: config_error
resolution_type: code_fix
severity: medium
tags: [build-gate, freeze, typescript, package-scripts]
---

# A freeze digest check inlined in a build script bypassed typecheck and lint

## Problem

The wrong assumption was that a build command in a package manifest is still checked code. A one-line `node -e` expression parsed `FREEZE.json`, read `laws_sha256` and compared it with the SHA-256 of `LAWS.bend`. The expression is a JSON string: `tsc`, `oxlint`, fallow and the package's typecheck project never see it, so a typo, a changed freeze shape or an untyped failure path survives every static gate and fails only when the build runs.

## How to spot it

Search package manifests for `node -e`, `node --eval` or shell snippets that parse, hash, validate or decide. A package whose build does real validation but has no `tsconfig.node.json`, no `oxlint.config.ts`, and no `typecheck` or `lint` script is another signal: the work exists only at build time. In this case the package also could not run its own typecheck or lint, so even a extracted script would have stayed outside the checks.

## What would have caught it

1. Put the verification in a typed script under the package's scripts directory. Include that directory in `tsconfig.node.json` referenced from `tsconfig.json`, add the package `typecheck` and `lint` commands, and keep the oxlint configuration so the package task graph runs both gates.
2. Treat `FREEZE.json` as untrusted JSON: accept only an object, require `laws_sha256` to be a string, then compare the exact SHA-256 digest and throw an error naming both values on mismatch.
3. Show both sides of the gate: the frozen files must pass, and a mutated recorded digest must fail with the mismatch named. A gate only tested on passing input has not been shown to reject anything.

## Lesson

Validation belongs in checked code, not in an inline command string inside a manifest. A package that owns a build gate owns the TypeScript project and lint setup that checks the gate; otherwise the gate runs, but no compiler or linter notices when it stops meaning what it says.
