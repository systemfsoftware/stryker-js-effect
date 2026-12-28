---
title: A draw hint on a schema narrows every law that draws it
date: 2026-12-24
category: test-failures
module: stryker-js-plugin-interface
problem_type: test_failure
component: testing_framework
severity: medium
applies_when:
  - a generated law reports `Property exhausted` and the fix is an `arbitraryConstraint` on the schema
  - a schema filter that accepts every value exists only to steer generation
  - an in-source `it.prop` law about what a schema refuses draws from that schema's own shape
tags: [property-test, effect-schema, arbitrary, vacuous-property, coverage]
---

# A draw hint on a schema narrows every law that draws it

## Problem

`MutatorCatalog.Catalog` exhausted its round-trip law. `Entry` refuses an example with an empty `before`, and the rejection compounds over every drawn example of every drawn entry.

## Wrong assumption

An `arbitraryConstraint` on a filter that accepts every value is a harmless hint: it changes no decode, so it costs no coverage. It did cost coverage, twice:

- Clamping entries and examples to length one let the law pass, and no drawn catalog ever had two entries again.
- Drawing only non-empty `before` values let longer catalogs pass, and the law about what `Entry` refuses could no longer draw a refused value.

## Invariant

A draw hint is part of every law that draws the schema. It may remove only values the round-trip law rejects anyway, and it keeps the sizes above one. A law about refusal draws the unconstrained shape.

## How to spot it

- A hint whose minimum equals its maximum.
- A hint on a field whose refusal some other law asserts.
- A round-trip law that started passing in the same change that narrowed the draws.

## What would have caught it

`VacuousProperty` caught the second case on its own: the refusal law held against a subject that always accepts. Nothing catches the first. A `cover` predicate demanding more than one entry would, and only a law written by hand can carry one.
