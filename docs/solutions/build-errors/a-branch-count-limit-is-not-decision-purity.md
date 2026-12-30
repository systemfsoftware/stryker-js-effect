---
title: A branch-count limit is not a decision purity check
date: 2026-12-29
category: build-errors
module: oxlint-preset
problem_type: build_error
component: oxlint
severity: low
symptoms:
  - "A pure decision with several branches fails eslint(complexity)"
  - "The same function passes in one package and fails in another because a second override sets complexity"
root_cause: config_error
resolution_type: config_fix
tags: [oxlint, complexity, decision-code, purity]
---

# A branch-count limit is not a decision purity check

## The wrong assumption

That a branch count measures whether a function is a pure decision, and that removing a complexity rule from one preset removes it everywhere. Purity is about what a function reads and writes. `if`, `else if`, `else`, `switch`, `&&`, `||` and loops are legal inside a pure decision; I/O imports, mutable state, globals and unresolved names are not.

## How to spot it

- A pure workflow fails `eslint(complexity)` despite using only expressions and its own inputs.
- A package-local override or a second shared preset restores a numeric complexity limit after the main preset removes it.
- Dead `eslint/complexity` disable comments remain after the rule is gone.

## What would have caught it

- Testing the complete recommended preset with a pure decision containing many branches, not a single rule in isolation.
- Checking every preset variant and package override for the removed rule, and keeping the purity rules that refuse I/O and state inside branches.
- Removing disable comments for a rule that no preset sets.

## Invariant

A branch count never decides purity. One shared setting controls whether the rule exists, package overrides do not revive it, and purity is enforced by banning side effects and hidden inputs rather than by limiting control flow.
