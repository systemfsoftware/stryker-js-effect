---
title: Every name in a built public declaration is exported or replaced by a public type
date: 2026-12-30
category: build-errors
module: stryker-js-family
problem_type: build_error
component: tooling
severity: medium
symptoms:
  - "API extraction reports MissingExport for TypeId, a base class, `$1` syntax-tree types, schema names and service shapes"
  - "A built declaration file holds hundreds of copied declarations from a package listed only in devDependencies"
  - "A public declaration names an internal implementation class, slot or context shape no entry exports"
root_cause: wrong_api
resolution_type: code_fix
tags: [api-extractor, missing-export, dts, tsdown, public-api, typeid, inlinedDependencies]
---

# Every name in a built public declaration is exported or replaced by a public type

## Problem

A declaration emitter records every symbol a public signature reaches, not
whether the entry point exports that symbol. A package can build, typecheck and
pass its own API report check while its published `.d.mts` still names copied
syntax-tree types, private `TypeId` symbols, internal context shapes, service
classes and schema names. A strict API extractor walks every reference and
rejects the package on the first unexported name. The same dependency
classification also governs the JavaScript build: a workspace package listed
only under `devDependencies` is copied into the JavaScript entry as well as
into the declarations, and moving it to `dependencies` removes that copy from
the entry.

## The wrong assumption

"Build and typecheck passed, so the public declarations are complete." The
emitter deliberately preserves references to any reachable module-local
binding; it never requires the binding to be exported. Externalization also
follows dependency classification in `package.json`, not source imports, so a
workspace package listed only under `devDependencies` is inlined together with
its own copied vocabulary.

## How to spot it

- Search a built `.d.mts` for `//#region ../`, `$1` suffixes, or `declare const`
  names absent from the export list.
- Check whether every package the public surface reaches is in `dependencies`,
  not `devDependencies` or `alwaysBundle`.
- A `*.workflow.ts` that exports a `TypeId` const is breaking the workflow
  export topology; the type-identity symbol belongs in a `*.schema.ts` file.
- A `*.handle.ts` or `*.blueprint.ts` keeps its exported identity named
  `TypeId` for the kind rules; when several kinds share one declaration chunk,
  the entry point must alias each one under a distinct public name.
- An internal `Context.Service` class whose name collides with an external
  package namespace (for example `Reporter`) forces the bundler to rename one
  to `$1`; rename the internal class instead.
- A signature that names a private slot interface or internal service shape is
  narrowed to the public interface or inline structure it already denotes.

## The rule

A public declaration names only types the entry point exports, never a private
implementation symbol. A workspace package a public declaration reaches
belongs in `dependencies`, never `devDependencies` or `alwaysBundle`; the move
also changes what the JavaScript entry imports at run time, which the release
note must say. Implementation-only names are narrowed away rather than
exported; each kind keeps its local `TypeId` while the entry point exposes
distinct public aliases; workflow type identities live in schema files. Never
widen, loosen or cast a public type to satisfy the extractor.

## What would have caught it

- Running a strict extractor that resolves every reference on every typed entry
  of the built package.
- A dependency check that refuses a public declaration referencing a workspace
  package listed only under `devDependencies`.
