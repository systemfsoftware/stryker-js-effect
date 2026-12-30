---
title: A types-only workspace package in devDependencies is inlined into the dependent declaration, copies included
date: 2026-12-30
category: build-errors
module: stryker-js-family
problem_type: build_error
component: tooling
severity: medium
symptoms:
  - "A built .d.mts holds `ArrayExpression$1`-style declarations copied from a syntax tree package"
  - "API extraction fails with MissingExport for hundreds of types from a dependency's vocabulary"
  - "One package's dist/index.d.mts is many times larger than its own source surface"
root_cause: config_error
resolution_type: dependency_update
tags: [tsdown, dts, api-extractor, devdependencies, inlinedDependencies, workspace]
---

# A types-only workspace package in devDependencies is inlined into the dependent declaration, copies included

## Problem

The declaration rollup externalizes types from packages named in `dependencies`
and inlines everything else, including `devDependencies`. A published package's
public API used types from a workspace package listed only in
`devDependencies`; its declaration emitter therefore inlined that package's
built declaration, which had itself inlined a syntax-tree vocabulary
(`@oxc-project/types`) because that was only a development dependency there.
The dependent's `.d.mts` held a private copy of the tree with `$1` suffixes, and
a strict API extractor reported every copied type as missing from the entry
point. The copied vocabulary was not ours to export.

A second trap sits in the same seam: an internal module that does
`export type * from '@systemfsoftware/stryker-ignorer-interface'` makes the
declaration rollup name a synthetic namespace (for example
`Ast_handle_d_exports`) in public signatures. That private namespace drags every
constructor and helper in that module into the public surface.

## The wrong assumption

"The package imports the interface in source, so the declaration rollup will
keep an import to it." Externalization follows dependency classification in
`package.json`, not source imports. Importing the name in source only decides
what is reachable; a devDependency is still a candidate for inlining, and its
own inlined dependencies ride along.

## How to spot it

- Look in a built `.d.mts` for `//#region ../<other-package>/dist/index.d.ts`,
  duplicated declarations, or suffixed names (`X$1`). Inlined files show these;
  a clean declaration has one import per external package.
- A side-effect-only `import "@oxc-project/types"` with no named import means
  the types from that package were copied, not referenced.
- Check whether a types-only workspace package used by the public surface sits
  in `dependencies` or `devDependencies`, and whether it declares
  `inlinedDependencies` for an external vocabulary.
- In source, `export type *` across a package boundary in a module whose types
  are public produces a hidden namespace name in the emitted declaration;
  replace it with named type re-exports for the types actually used.

## What would have caught it

- An extractor run on every built typed entry that fails on reachable
  unexported names. The package's own report check regenerates from the same
  `.d.mts` and passes while the copies are private.
- Reading the emitted `.d.mts` for inlined regions, `$1` suffixes or
  side-effect-only package imports in review.
- A dependency check that refuses a public declaration referencing a workspace
  package named only in `devDependencies`.

## Architectural invariants

1. **A declaration that reaches another package's types holds an import, not a
   copy.** List the types-only package in `dependencies` of every package whose
   public surface references it. One dependency move removes every copied name
   at once; exporting the copied names would publish a vocabulary the package
   does not own.
2. **Re-export types by name at an internal seam.** `export type *` from an
   external package lets the bundler invent a module namespace that becomes a
   private public dependency; explicit named re-exports keep direct imports.
3. **A public hook signature names only exported types.** The extractor walks
   from the entry point into every hook parameter and return type; internal
   types reached through a public hook belong either in the exported namespace
   or behind an exported interface, not in a private declaration.
