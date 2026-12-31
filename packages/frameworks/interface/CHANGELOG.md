# @systemfsoftware/stryker-framework-interface

## 1.0.0

### Major Changes

- Require Node.js 26 or later. The packages now declare `engines.node` as `>=26.0.0`, the line the workspace tests on.

### Patch Changes

- Updated dependencies:
  - @systemfsoftware/stryker-ignorer-interface@1.0.0

## 0.0.7

### Patch Changes

- Published package manifests drop test-only scripts.

## 0.0.6

### Patch Changes

- Require `effect` 4.2.1 or newer.

## 0.0.5

### Patch Changes

- Refresh dependency resolution with the consolidated Dependabot updates.

- Updated dependencies:
  - @systemfsoftware/stryker-ignorer-interface@0.2.0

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

- First release. A framework plugin claims a format (`formatId`, `extensions`,
  `language`, `ownerVersion`, `contractVersion`), parses files into embedded
  documents, and receives a `FrameworkContext` of `parseScript`, `printScript`,
  and `instrumentationHeader`. Every script region carries the `Program` the core
  parsed for it, so a hook never re-parses or re-checks one.

  A plugin whose peer is missing, outside its supported range, or not exporting
  what the plugin needs exports a `FrameworkRefusal` in place of its framework,
  with the reason `PeerMissing`, `PeerVersionUnsupported`, or `PeerUnrecognized`.

  `FrameworkPackageManifest` types a plugin package's top-level `strykerFramework`
  field naming the extensions its framework claims, which the host reads to name
  that package in a skip reason without importing it.
