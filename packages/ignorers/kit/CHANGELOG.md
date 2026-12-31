# @systemfsoftware/stryker-ignorer-kit

## 1.0.0

### Major Changes

- Require Node.js 26 or later. The packages now declare `engines.node` as `>=26.0.0`, the line the workspace tests on.

### Patch Changes

- Updated dependencies:
  - @systemfsoftware/stryker-ignorer-interface@1.0.0

## 0.1.9

### Patch Changes

- Remove the function complexity limit from the ignorer lint preset and its documentation, while keeping the other rules that bind ignorer packages.

## 0.1.8

### Patch Changes

- Published package manifests drop test-only scripts.

- Upgrade `oxc-parser` and `@oxc-project/types` to 0.164.

## 0.1.7

### Patch Changes

- Require `effect` 4.2.1 or newer.

## 0.1.6

### Patch Changes

- Refresh dependency resolution with the consolidated Dependabot updates.

- Updated dependencies:
  - @systemfsoftware/stryker-ignorer-interface@0.2.0

## 0.1.5

Development type definitions now target Node.js 26.

## 0.1.4

The workspace dogfoods @systemfsoftware/stryker-js 23.0.0 and the TypeScript checker 10.0.0, and every package resolves one @systemfsoftware/effect-cell-types (12.1.4). The TypeScript checker and the vitest runner bundle 12.1.4 in place of 12.0.0, and stryker-js and the checker bundle @jsr/std__jsonc 1.0.3 in place of 1.0.2. Every package that takes @systemfsoftware/effect-cell-types from the catalog publishes the range ^12.1.4 in place of ^12.0.0.

## 0.1.3

Build and lint with effect 4.1.0 and @effect/tsgo 0.63.0; the published code is unchanged.

## 0.1.2

Effect moves to `4.0.0-rc.117`, together with the `@effect/*` packages these libraries use. Projects that install `effect` next to them need the same release.

- The TypeScript checker and test-runner workers now bundle their own runtime, so the only modules they load from your project are the TypeScript compiler and your test framework.
- The test-runner plugin supports the framework's fifth major release.
- The ignorer interface re-exports the `oxc-parser` 0.150 AST, in which `FormalParameterRest.decorators` is `Array<Decorator>`.

## 0.1.1

### Patch Changes

- Effect moves to `4.0.0-rc.116` (with `@effect/platform-node`, `@effect/platform-node-shared`, `@effect/vitest` and `@effect/opentelemetry` on the same release), the `@systemfsoftware/*` toolchain pins move to their current releases, and `vitest` 5 with `oxc-parser` 0.150 come along. Both worker bundles (`stryker-js-typescript-checker`, `stryker-js-vitest-runner`) now inline their whole runtime rather than resolving `effect`, `@effect/*` and the sibling packages from the host's tree, so a worker runs on its own copy of the effect that built it; the project's `typescript` and `vitest` remain the only imports beside Node builtins. The filter-level `arbitrary.candidate` generators that the thresholds schemas carried are gone: v4 no longer reads them, so thresholds still reject a `low` above `high` and the property tests generate the pair from the schema again. Log calls inside `Effect.catch*` handlers moved to `Effect.tapError`/`Effect.tapCause` at the same level and message. `@systemfsoftware/stryker-ignorer-interface` re-exports the 0.150 AST, where `FormalParameterRest.decorators` is now `Array<Decorator>`.

## 0.1.0

### Minor Changes

- Debut: authoring and testing kit for the ignorer family. `defineIgnorer` compiles typed
  visitors (visited node narrowed by key, typed ancestor context via `parentIf`/`ancestorIf`)
  into the plain `Ignorer` wire contract; the `./tester` entry's `testIgnorer` verifies any
  compiled ignorer from source snippets, registering one test per case.

### Patch Changes

- Maintenance release. Every published entry point, export, option, and behaviour is exactly as it was.
