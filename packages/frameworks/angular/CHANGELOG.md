# @systemfsoftware/stryker-js-angular

## 1.0.0

### Major Changes

- Require Node.js 26 or later. The packages now declare `engines.node` as `>=26.0.0`, the line the workspace tests on.

### Patch Changes

- Updated dependencies:
  - @systemfsoftware/stryker-framework-interface@1.0.0

## 0.0.7

### Patch Changes

- Published package manifests drop test-only scripts.

- Updated dependencies:
  - @systemfsoftware/stryker-framework-interface@0.0.7

## 0.0.6

### Patch Changes

- Require `effect` 4.2.1 or newer.

- Updated dependencies:
  - @systemfsoftware/stryker-framework-interface@0.0.6

## 0.0.5

### Patch Changes

- Consolidate dependency updates: Oxc parser 0.162, Angular HTML parser 10.13, Svelte 5.61 and Vitest 5.1.2.

- Updated dependencies:
  - @systemfsoftware/stryker-framework-interface@0.0.5

## 0.0.4

Development type definitions now target Node.js 26.

## 0.0.3

The workspace dogfoods @systemfsoftware/stryker-js 23.0.0 and the TypeScript checker 10.0.0, and every package resolves one @systemfsoftware/effect-cell-types (12.1.4). The TypeScript checker and the vitest runner bundle 12.1.4 in place of 12.0.0, and stryker-js and the checker bundle @jsr/std__jsonc 1.0.3 in place of 1.0.2. Every package that takes @systemfsoftware/effect-cell-types from the catalog publishes the range ^12.1.4 in place of ^12.0.0.

## 0.0.2

Build and lint with effect 4.1.0 and @effect/tsgo 0.63.0; the published code is unchanged.

## 0.0.1

Enable the `@effect/language-service` tsgo plugin in every source package's `tsconfig.app.json` and `tsconfig.test.json`, and bump `@effect/tsgo` to `^0.50.0`. This turns on Effect-aware diagnostics during `effect-tsgo` type checking; it changes no runtime behaviour or public API.

## 0.0.0

### Minor Changes

- First release. The Angular framework plugin claims `.html`, `.htm`, and `.vue`
  files and hands their `script` regions to the instrumenter, so mutants land in
  embedded JavaScript and TypeScript while template expressions are left
  untouched.

  List it by package name in `plugins`. The package's manifest declares
  `strykerFramework` with the extensions it claims, so a run names it in a skip
  report when a file type it owns is left unconfigured. Its format carries the
  version of the HTML parser it resolved, so upgrading that parser invalidates the
  mutant results an earlier incremental run remembered for its files.

  Signal ignoring is not included: pair the plugin with
  `@systemfsoftware/stryker-ignorer-angular` to keep the configuration objects of
  the signal `input`, `model`, `output`, and query functions out of mutation.
