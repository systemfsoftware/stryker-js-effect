---
title: A public declaration that names an unexported binding fails API extraction
date: 2026-12-30
category: build-errors
module: stryker-js-family
problem_type: build_error
component: tooling
severity: medium
symptoms:
  - "API extraction of a built package fails with MissingExport naming a private `declare const` in the emitted `.d.ts`"
  - "A consumer cannot name the encoded shape or function type of an exported value"
root_cause: wrong_api
resolution_type: code_fix
tags: [api-extractor, public-api, declaration-emit, missing-export, dts]
---

# A public declaration that names an unexported binding fails API extraction

## Problem

Build, typecheck and the package's report check passed while an exported
declaration in `dist/index.d.mts` named a module-private binding.
`RunEvent.RunMutantTested` was typed
`S.Codec<RunMutantTested, typeof MutantTestedWireSchema.Encoded>` with
`MutantTestedWireSchema` a private const; `Worker.workerServerLayer` was
`export const workerServerLayer = workerServerLayerOf` over a private local
function. An extractor that resolves every name reachable from a typed entry
fails the package, and no consumer can import the binding the signature
depends on.

## The wrong assumption

"TypeScript emitted the declaration and the report check passed, so the public
type surface is complete." Declaration emit preserves references to any
reachable module-local binding; it never requires them to be exported. The
report check compares the report against the same `.d.mts` it generated.

## How to spot it

- Search a built entry's `.d.ts` for `declare const` or `interface` names absent
  from its export list, then check whether an exported declaration mentions
  them.
- An exported `const` assigned from a local function emits
  `declare const theLocal: ...` plus `declare const exported: typeof theLocal`.
- An exported type or codec annotated with `typeof privateValue.Encoded` leaves
  `privateValue` as the only name of its shape. A type alias
  `export type Wire = typeof privateValue.Encoded` still names it too.

## The rule and the two fixes

A type or value that a public declaration names is exported, or the declaration
stops naming it.

1. **Export the named schema or type.** Export `MutantTestedWireSchema` and its
   encoded type `export type MutantTestedWire = typeof MutantTestedWireSchema.Encoded`,
   annotate the public value with that type, re-export both from the namespace
   entry and update the API report. Exporting the alias alone is not enough
   because it still names the schema through `typeof`.
2. **For a pure alias of a local function, declare the export itself.**
   `workerServerLayer` was a pure alias of `workerServerLayerOf`; declaring
   `export const workerServerLayer = <...>(...) => ...` inline removes the
   private name and keeps the signature the same, so the blueprint target
   points at the export.

Never widen, loosen or cast a public type, and change no runtime behaviour, to
satisfy the extractor.

## What would have caught it

- An extractor run on every typed entry of the built package that fails on any
  reachable unexported name, not the report regeneration alone.
- Reading the emitted `.d.ts` for unexported names in review, not only the
  source types.
