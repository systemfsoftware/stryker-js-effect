---
title: A green main can be a replayed result for a test that reads a repository file
date: 2026-12-23
category: test-failures
module: stryker-js
problem_type: test_failure
component: testing_framework
symptoms:
  - "A test that reads the repository lockfile fails on a pull request while main is green"
  - "Incremental runs report LockfileUnparseable for every project under pnpm 12"
root_cause: config_error
resolution_type: code_fix
severity: medium
applies_when:
  - "A test reads a file outside its package, such as the repository pnpm-lock.yaml"
  - "A package manager upgrade changes that file's shape"
retire_when: "the test task's declared inputs in turbo.json include every repository file its tests read"
tags: [turbo, cache, pnpm, lockfile, yaml]
---

# A green main can be a replayed result for a test that reads a repository file

## Context: the wrong assumption

"`main` is green, so this failure is mine."

pnpm 12 writes its own environment lockfile as a first YAML document in `pnpm-lock.yaml`, ahead of the project's. `parseDocument` reports `MULTIPLE_DOCS` for such a file, so the closure digest fell back to the whole lockfile. `main` stayed green all the same.

## How to spot it

The green run reports nearly every task cached, and the failing test reads a file that the task does not declare as an input: `$TURBO_DEFAULT$` covers the package's own files only. Parsing the committed lockfile directly settles whether the failure predates the change.

## Guidance: what would have caught it

Declaring the repository lockfile as an input of the `test` task, so a change to it reruns the tests that read it.
