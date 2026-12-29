---
title: An explicit Cell requirement set outlived the service its callee started requiring
date: 2026-12-29
category: runtime-errors
module: stryker-js
problem_type: type_error
component: effect_cell
severity: high
applies_when:
  - "A function called by a cell gains an Effect service requirement"
  - "A Cell.Cell declaration spells its requirement union inline instead of reusing one layer type"
symptoms:
  - "effect-tsgo reports missing-effect-context for planInstrumentCell or prepareForInstrumentCell"
  - "A cell compiles against an older requirement listing while its callee now requires Digest or NodeHost"
root_cause: missing_service_in_requirement
resolution_type: code_fix
tags: [effect, cell, requirements, typecheck, lint]
---

# An explicit Cell requirement set outlived the service its callee started requiring

## Wrong assumption

Widening the service requirements of the functions a cell calls does not widen the
cell's own declared requirements. A `Cell.Cell<Input, Output, Error, Requirements>`
annotation names every service the cell may require. When `StageServices` and the
callee's layer start providing `Digest` or `NodeHost`, a cell that still spells its
requirement union by hand keeps the old set and drops the new service from its
composition contract.

## How to spot it

- A `Cell.Cell` or `Effect.Effect` annotation enumerates services inline rather
  than reusing one shared requirement type.
- A service is added to a shared stage layer or to a function called inside the
  cell, but the cell's explicit requirement union is unchanged.
- The compiler or the `missing-effect-context` lint reports a service the cell
  body visibly uses through its callees but the declared requirements do not name.

## What would have caught it

Running the affected project's typecheck before judging the change complete, and
the `missing-effect-context` rule when the new lint preset is active. Structurally,
a cell should derive or reuse one requirement alias for its stage so adding a
service to the stage changes one declaration instead of forcing every inlined
cell annotation to be remembered.
