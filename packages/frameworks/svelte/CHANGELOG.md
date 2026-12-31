# @systemfsoftware/stryker-js-svelte

## 1.0.0

### Major Changes

- Require Node.js 26 or later. The packages now declare `engines.node` as `>=26.0.0`, the line the workspace tests on.

### Patch Changes

- Updated dependencies:
  - @systemfsoftware/stryker-framework-interface@1.0.0

## 0.0.8

### Patch Changes

- Published package manifests drop test-only scripts.

- Updated dependencies:
  - @systemfsoftware/stryker-framework-interface@0.0.7

## 0.0.7

### Patch Changes

- Require `effect` 4.2.1 or newer.

- Updated dependencies:
  - @systemfsoftware/stryker-framework-interface@0.0.6

## 0.0.6

### Patch Changes

- Refresh dependency resolution with the consolidated Dependabot updates.

- Updated dependencies:
  - @systemfsoftware/stryker-framework-interface@0.0.5

## 0.0.5

Development type definitions now target Node.js 26.

## 0.0.4

The workspace dogfoods @systemfsoftware/stryker-js 23.0.0 and the TypeScript checker 10.0.0, and every package resolves one @systemfsoftware/effect-cell-types (12.1.4). The TypeScript checker and the vitest runner bundle 12.1.4 in place of 12.0.0, and stryker-js and the checker bundle @jsr/std__jsonc 1.0.3 in place of 1.0.2. Every package that takes @systemfsoftware/effect-cell-types from the catalog publishes the range ^12.1.4 in place of ^12.0.0.

## 0.0.3

Build and lint with effect 4.1.0 and @effect/tsgo 0.63.0; the published code is unchanged.

## 0.0.2

Enable the `@effect/language-service` tsgo plugin in every source package's `tsconfig.app.json` and `tsconfig.test.json`, and bump `@effect/tsgo` to `^0.50.0`. This turns on Effect-aware diagnostics during `effect-tsgo` type checking; it changes no runtime behaviour or public API.

## 0.0.1

### Patch Changes

- Stages now run as cells over workflows, multi-item work runs as Effect streams, pools and worker transport use scoped Effect resources, and named operations are traced with Effect.fn. The Angular ignorer now declares @systemfsoftware/stryker-ignorer-kit as a runtime dependency.

## 0.0.0

### Minor Changes

- First release. `.svelte` files are instrumented — script blocks and template
  expressions on the Svelte 5 modern AST — and their mutants are reported under
  the `svelte` language.

  Svelte 5 is an optional peer dependency (`^5.0.0`). The compiler is resolved
  from your project when the plugin loads. When no compiler is installed, when
  it exports no usable compiler surface, or when the installed major version is
  not 5, the run stops before instrumentation as a configuration error naming
  the peer.

  Enable the plugin by installing it and adding it to `plugins`. Its format
  carries the Svelte compiler version it resolved, so upgrading the compiler
  invalidates the mutant results an earlier incremental run remembered for
  `.svelte` files.
