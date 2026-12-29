---
title: A copied prepared run loses its mutant ids, and a swallowed exit hides why
date: 2026-12-29
category: test-failures
module: stryker-js
problem_type: test_failure
component: testing_framework
symptoms:
  - "Prepared fixture cases report noPriorRecord or planned mutants missing from shard reports"
  - "A scenario reports firstCompileErrors false after a first run ended early"
  - "Vite fails to resolve a setup module when a prepared project path contains #"
root_cause: test_harness
resolution_type: code_fix
severity: medium
applies_when:
  - "Sharing a prepared run, shard plan, or saved project among test cases"
  - "Writing a test runner helper that reads an Effect.exit for a run expected to succeed"
retire_when: "Prepared fixture runs are addressed only by their own immutable working path and every expected-success run rejects a failed exit through its typed error channel"
tags: [fixtures, mutant-identity, base-path, effect, vitest]
---

# A copied prepared run loses its mutant ids, and a swallowed exit hides why

## Context: the wrong assumption

A prepared project can be copied to a fresh temp directory for each case, and a scenario can read the report after an engine run without looking at the exit.

Both assumptions hide failures. `mutantIdOf` hashes the absolute file name, so a copied project has different ids: saved verdicts are not found (`noPriorRecord`, planned mutants missing from shard reports). The fixture therefore keeps one fixed working path per test file and restores a saved copy at that same path. Paths also go through Vite, so the key delimiter must not be `#`; `--` keeps safe filenames.

## How to spot it

A second run of a restored project reports every prior verdict missing, or every case fails only after a tsconfig edit with `firstCompileErrors: false`. The scenario never shows the engine failure because `Effect.exit` was stored and ignored, and a missing report was read as empty text. The run then gets blamed on missing compile errors instead of the failed exit.

## Guidance: what would have caught it

Read the exit before returning an observation from a helper whose scenario expects success. Fail the given step with a tagged error carrying `Cause.pretty` of the exit, and propagate the error type to the test effect; a scenario whose subject is a failing run keeps its own raw observation. Resolve relative option paths once from the run's base path, and restore a prepared project only at the fixed path where its first run recorded verdicts.
