---
title: A public declaration that names an unexported helper fails API extraction
date: 2026-12-30
category: build-errors
module: stryker-js-family
problem_type: build_error
component: tooling
severity: medium
symptoms:
  - "API extraction of a built package fails with a missing-export error naming a private `declare const` in the emitted `.d.ts`"
  - "A forgotten-export warning names a private helper or an invented suffixed alias"
  - "A consumer cannot name the encoded shape or function type of an exported value"
root_cause: wrong_api
resolution_type: code_fix
tags: [api-extractor, public-api, declaration-emit, missing-export, dts]
---

# A public declaration that names an unexported helper fails API extraction

## Problem

The build, typecheck and report step all pass while an exported declaration in
`dist/index.d.mts` names a module-private binding. `RunEvent.RunMutantTested`
was typed through `typeof MutantTestedWireSchema.Encoded`, and
`Worker.workerServerLayer` was an alias of a private local function. The package
looks healthy, yet an extractor that resolves every name in the public surface
refuses it: the hidden binding is reachable from the entry point, and no
consumer can import or name the type it carries.

## The wrong assumption

"TypeScript emitted the declaration and `api:check` passed, so the public type
surface is complete." Declaration emit preserves references to any reachable
module-local binding; it never requires them to be exported. Microsoft's
`ae-forgotten-export` is a warning by default, so a config that downgrades or
ignores it lets an unnameable public dependency ship.

The second wrong assumption is that exporting the hidden binding is the fix.
Exporting an implementation helper or a private schema widens the API to serve
the extractor; the extractor has no exception, so the source must instead name
a public type or inline the signature.

## How to spot it

- Search a built entry's `.d.ts` for `declare const` or `interface` names absent
  from its export list, then check whether an exported declaration mentions
  them.
- An exported `const` assigned from a local arrow function emits
  `declare const theLocal: ...` plus `declare const exported: typeof theLocal`.
- An exported codec or generic annotated with `typeof privateValue.Encoded`
  leaves `privateValue` as the only name of its encoded shape.
- An invented alias with a numeric suffix in a report is the same defect under
  a different reporter: it names something the entry point does not export.

## What would have caught it

- An extractor run on the built package's typed entries that fails on any
  reachable unexported name, rather than only regenerating the report.
- A review of the emitted `.d.ts` for private names, not only of the source
  types.
- Both directions of a type comparison between a hand-written public shape and
  the private schema's encoded side: a codec is covariant in its encoded
  parameter, so a one-direction assignment compiles even when the public type
  is wider.

## Architectural invariants

1. **Every name a public declaration reaches is exported or imported.** A
   reachable private name means the public API is incomplete regardless of what
   the report gate says.
2. **A private implementation value stays private; its effect on the public
   surface is a named public type or an inline signature.** The missing-export
   rule is satisfied by narrowing the public declaration's reference, never by
   exporting an implementation detail or casting.
3. **A type written to replace a private derivation is checked for equality in
   both directions.** Covariant annotations accept a wider type silently.

```ts
// wrong: public declaration names privateValue
export const publicValue: Schema.Codec<Domain, typeof privateSchema.Encoded> = ...

// right: public type names the encoded shape; private schema stays private
export interface PublicEncoded { ... }
export const publicValue: Schema.Codec<Domain, PublicEncoded> = ...
// check: PublicEncoded extends Schema.Encoded and Schema.Encoded extends PublicEncoded
```

```ts
// wrong: emitted as `typeof privateOf`
const privateOf = <T>(x: T) => ...
export const publicOf = privateOf

// right: the export itself is the function, so its signature is inline
export const publicOf = <T>(x: T) => ...
```
