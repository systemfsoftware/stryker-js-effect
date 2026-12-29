---
title: Vitest coverage does not see the process a test spawns
date: 2026-12-19
category: tooling-decisions
module: test-integration
problem_type: tooling_decision
component: testing_framework
severity: high
applies_when:
  - "Integration journeys spawn the shipped CLI or its worker processes instead of importing product code in-process"
  - "A test gate claims coverage of product code executed across a process boundary"
tags: [coverage, istanbul, child-processes, vitest, integration-tests, source-maps]
---

# Vitest coverage does not see the process a test spawns

## Context

**Wrong assumption:** moving journeys under Vitest and enabling coverage makes the suite measure the product because the test ran the CLI and the CLI worked.

Vitest's coverage provider observes the test worker's own module graph. A spawned CLI, its workers and nested shards are separate Node processes with their own module instances and coverage globals, so in-process coverage records the test code and never the product code those processes execute. The suite turns green while reporting only the tests.

## Guidance

**How to spot it:** the coverage report has no workspace product source keys (or only test helpers), or the keys it has show no hits for code the CLI must have executed. The child processes produce correct output and verdicts, yet the coverage map does not grow with them. A default-provider run looks healthy because nothing fails when a process is invisible to coverage.

**What would have caught it:** a positive assertion on the merged coverage map for a source file that only a child process can execute. For example, after running a representative CLI scenario, require a key under the CLI package's source (and a worker package's source) with a positive hit count, and require no built bundle keys. Run the same assertion with the child-process merge disabled and watch it fail. Without that check, the quiet loss of child coverage is indistinguishable from a passing suite.

**What to do instead:** measure the child processes where they execute. Build the CLI, plugin and worker bundles with source maps; instrument those built product bundles once when the fixture composition is baked, before it is marked ready, and include the instrumenter version and coverage options in the composition cache key. Load a preload in every spawned process only to accumulate its coverage counts and write them to a per-process file on exit; merge those files into Vitest's coverage map before the provider reports. Keep each test file serialized with the children that ran under it so a stale run cannot attribute another file's hits. Source maps are the bridge from bundle counters to workspace source keys.

A separate host-runner trap: a cloned run workspace placed inside a package's `node_modules` cache cannot load a TypeScript config, because Node refuses type stripping below `node_modules`; keep run workspaces outside `node_modules`.

## Why This Matters

In-process coverage silently under-reports exactly the behavior an integration suite exists to prove. A coverage check that cannot fail on a missing child process gives false confidence and can let a PR merge with the shipped artifact's paths unmeasured.

## When to Apply

- A Vitest (or other in-process runner) suite executes a built CLI, worker, shard or subprocess.
- A test suite moves from an external E2E lane into the normal coverage gate.
- A coverage report looks complete but contains no keys for code known to run out of process.

## Examples

Before: the suite enables coverage, runs the CLI, and asserts its verdict; the report contains only test files, and no check fails.

After: the same scenario runs an instrumented composition, writes each process's coverage on exit, and the merged report contains the CLI entry and worker source keys with positive hits. The verification fails if those keys disappear or if the child-process merge is removed.
