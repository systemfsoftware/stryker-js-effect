# @systemfsoftware/oxlint-ignorer-config

## 1.0.0

### Major Changes

- Require Node.js 26 or later. The packages now declare `engines.node` as `>=26.0.0`, the line the workspace tests on.

## 0.4.0

### Minor Changes

- Remove the function complexity limit from the ignorer lint preset and its documentation, while keeping the other rules that bind ignorer packages.

## 0.3.1

### Patch Changes

- Published package manifests drop test-only scripts.

## 0.3.0

### Minor Changes

- Drop the oxlint import/no-cycle rule from the ignorer preset; runtime cycles are now owned by dependency-cruiser.

### Patch Changes

- Refresh dependency resolution with the consolidated Dependabot updates.

## 0.2.0

Drops Node.js 20 from the supported engines. Node.js 22.12 or later, 24 or later, and 26 or later are supported.

## 0.1.3

Build and lint with effect 4.1.0 and @effect/tsgo 0.63.0; the published code is unchanged.

## 0.1.2

Effect moves to `4.0.0-rc.117`, together with the `@effect/*` packages these libraries use. Projects that install `effect` next to them need the same release.

- The TypeScript checker and test-runner workers now bundle their own runtime, so the only modules they load from your project are the TypeScript compiler and your test framework.
- The test-runner plugin supports the framework's fifth major release.
- The ignorer interface re-exports the `oxc-parser` 0.150 AST, in which `FormalParameterRest.decorators` is `Array<Decorator>`. Enable the `@effect/language-service` tsgo plugin in every source package's `tsconfig.app.json` and `tsconfig.test.json`, and bump `@effect/tsgo` to `^0.50.0`. This turns on Effect-aware diagnostics during `effect-tsgo` type checking; it changes no runtime behaviour or public API.

## 0.1.1

### Patch Changes

- Effect moves to `4.0.0-rc.116` (with `@effect/platform-node`, `@effect/platform-node-shared`, `@effect/vitest` and `@effect/opentelemetry` on the same release), the `@systemfsoftware/*` toolchain pins move to their current releases, and `vitest` 5 with `oxc-parser` 0.150 come along. Both worker bundles (`stryker-js-typescript-checker`, `stryker-js-vitest-runner`) now inline their whole runtime rather than resolving `effect`, `@effect/*` and the sibling packages from the host's tree, so a worker runs on its own copy of the effect that built it; the project's `typescript` and `vitest` remain the only imports beside Node builtins. The filter-level `arbitrary.candidate` generators that the thresholds schemas carried are gone: v4 no longer reads them, so thresholds still reject a `low` above `high` and the property tests generate the pair from the schema again. Log calls inside `Effect.catch*` handlers moved to `Effect.tapError`/`Effect.tapCause` at the same level and message. `@systemfsoftware/stryker-ignorer-interface` re-exports the 0.150 AST, where `FormalParameterRest.decorators` is now `Array<Decorator>`.

## 0.1.0

### Minor Changes

- The preset now denies the `process` global. Ignorer packages already carry no process uses, so no migration is needed.

- First release. This is the preset an ignorer package is graded by: it holds a
  decision to one path, refuses type assertions and `any` on data read from
  outside, and rejects any import that would put the StrykerJS runtime behind an
  ignorer — Effect and the family presets included.

  It extends nothing, so adopting it is a single `extends: [preset]` entry in
  your lint configuration.

### Patch Changes

- Maintenance release. Every published entry point, export, option, and behaviour is exactly as it was.
