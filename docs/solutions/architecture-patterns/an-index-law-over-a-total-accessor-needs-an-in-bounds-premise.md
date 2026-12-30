---
title: An index law over a total accessor needs an in-bounds premise
date: 2026-12-30
category: architecture-patterns
module: stryker-js-mutant-core
problem_type: architecture_pattern
component: bend-core
severity: high
applies_when:
  - "a Bend law quantifies over a Nat index into a list, such as plan_decision_at(decisions, i)"
  - "the core's list accessors are total and return a defined default at an out-of-range index"
  - "a law's expected branch depends on a coverage mode or other flag the core tests"
tags: [bend, laws, proof, total-accessor, in-bounds-premise]
---

# An index law over a total accessor needs an in-bounds premise

## Problem

Two of the frozen mutant-settlement laws quantified over a list index and asserted the branch an in-bounds element takes. With an empty list and out-of-range `i`, the total accessor returned its placeholder value instead of an element: `plan_decision_at` returned `PlanEarly` where the law expected `PlanRun`, and `checked_decision_at` returned `CheckedPlanPassed{0, 0}` where the law expected the entry index.

A third law named the whole-suite branch for an open mutant while omitting the coverage-mode premise: with `AnalysisPerTest` and no static coverage map, the uncovered mutant takes the no-coverage branch instead.

## Wrong assumption

`for i: Nat` expresses the rule at every position of the list, and a total accessor's out-of-range default is harmless because it is only a default. A natural comparison inside a law guard (`{i < count : Bool}`) states the bounds condition well enough.

## Invariant

An index-sampling law carries its bounds premise in the law itself: `{Nat.is_lt(i, Core.plan_command_mutant_count(cmd)) == True{} : Bool}`. The premise says the index is inside the list, and it uses `Nat.is_lt(...) == True{}` because a `Nat` comparison cannot be typed as `Bool` in a Bend guard. Any mode or flag the expected branch depends on is also a premise on the law (for example `{Core.coverage_is_per_test(Core.plan_command_coverage(cmd)) == False{} : Bool}`).

## How to spot it

- A law calls a `*_at(list, index)` accessor with no `Nat.is_lt(index, *_count(list)) == True{}` premise.
- A law names a branch for a "normal" element while omitting a core predicate that branches before it.
- The kernel's counterexample sits at `i = count(list)` or on a short or empty list, with the accessor's placeholder in the observed value.
- A drafted law calls a `Core` helper with an argument list the stub does not declare; check every helper call in the draft against the stub before freezing.

## What would have caught it

State each list accessor's out-of-range default in the stub contract and in the law-draft ask, and ask for the bounds and mode guards in the law rather than in prose. Reading the stub's total-accessor defaults against the drafted quantifier shows the law is false at the boundary; the kernel's counterexample confirms it before merge.
