---
title: Inline package scripts bypass the package's typecheck and lint coverage
date: 2026-12-30
category: tooling-decisions
module: build
problem_type: tooling_decision
component: tooling
severity: medium
applies_when:
  - "a package script embeds a program in a shell string, such as node -e"
  - "a build or verification step lives in package.json instead of a typed script"
symptoms:
  - "package typecheck and lint pass while the build script's logic has no type checking or lint coverage"
root_cause: config_error
resolution_type: code_fix
---

# Inline package scripts bypass the package's typecheck and lint coverage

## The wrong assumption

A program embedded in a package script string is assumed to be covered because the
package has typecheck and lint tasks, or because the repository runs the same command
locally. Tooling discovers source files through its project includes and lint globs;
a string in the manifest is not a source file. The program therefore runs with no type
check, no lint, and no fallow graph node, and a typo or type error fails only when that
exact build path executes.

## How to spot it

- A package script contains `node -e`, `sh -c`, or any multi-statement program rather
  than one command.
- Verification logic (digest comparison, file validation, release checks) lives in the
  manifest instead of a script file.
- The package has no tsconfig or lint task that names the script directory, so adding
  a script file alone still leaves it outside the gate.

## What would have caught it

A typed script file owned by the package, included in the package's tsconfig and lint
task, and referenced from the manifest as one command. For
`@systemfsoftware/stryker-js-mutant-core`, `verify-freeze.ts` reads `FREEZE.json` and
`LAWS.bend`, compares `laws_sha256` with strict equality, and exits non-zero with the
mismatch message; the build runs it before the Bend compile. The package's typecheck,
lint, format and fallow configurations cover that file, so a broken digest check is a
typecheck or lint failure before the build runs.

## Invariant

Every package script is either one command or a thin shell wrapper around one command.
Any logic beyond argument passing lives in a typed script file that the package's
typecheck and lint tasks include.
