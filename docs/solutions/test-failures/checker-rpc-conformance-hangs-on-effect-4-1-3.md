---
title: Scenarios that hang only on a newer effect can be the simulation kernel losing a fiber, not the product
date: 2026-11-13
last_updated: 2026-12-23
category: test-failures
module: stryker-js
problem_type: test_failure
component: testing_framework
severity: high
applies_when:
  - "An effect upgrade makes kernel-driven scenarios deadlock or time out while the product code is unchanged"
  - "An effect version is about to be pinned to make such scenarios pass"
symptoms:
  - "The checker RPC, mutant-deadline and worker-connection-loss scenarios time out, or fail with KernelFailure: deadlocked, on effect 4.1.3 and newer"
  - "The same scenarios pass on effect 4.1.2"
root_cause: dependency_behavior_change
resolution_type: dependency_update
tags: [effect, effect-sim-kernel, conformance, scheduler, pnpm-overrides]
---

# Scenarios that hang only on a newer effect can be the simulation kernel losing a fiber, not the product

## Context: the wrong assumption

"The hang moved with the `effect` version, so `effect/rpc` or the worker protocol is at fault; pin `effect` until it is isolated."

The bisect was right about the version and silent about which dependency of the test run reacted to it. The simulation kernel drives the fibers under test, so a change in how `effect` schedules a resumed fiber changes what the kernel observes. Since effect 4.1.3 a resumed fiber runs one instruction before it asks the scheduler whether to yield. A child started by that instruction was taken for the step's own fiber, the resumed fiber was never sliced again, and the run ended at its step budget.

## How to spot it

The failures are confined to scenarios the kernel schedules, and they arrive with a version of `effect` that changed scheduling. Upgrading `effect-sim-kernel` alone, with `effect` held at the failing version, separates the kernel from the product in one run.

## What would have caught it

Trying a newer `effect-sim-kernel` before pinning `effect`. These scenarios pass on effect 4.1.4 with `effect-sim-kernel` 2.1.6, so the pin at 4.1.2 is gone.

## Invariant

A scheduler that attributes work to fibers must take ownership from the fiber it resumed, never from whichever fiber it sees first. A version pin that hides a harness fault also blocks every upgrade behind it.
