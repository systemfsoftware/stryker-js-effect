---
title: A shallow fetch in the checkout truncates history for later checks
date: 2026-12-29
category: test-failures
module: depcruise-probes, stryker-js-cli-contract
problem_type: shared checkout history truncated by a depth fetch
input_shape: solution
subject: A check that fetches main with a depth limit in the working checkout makes that checkout shallow
applies_when:
  - a repository check fetches a ref to compare with main
  - a test that reads git history passes locally and fails in CI
  - git rev-parse --is-shallow-repository reports true in a checkout that should be full
---

# A shallow fetch in the checkout truncates history for later checks

## The wrong assumption

That fetching main with `--depth=1` is a read-only way to inspect main. A depth fetch rewrites the repository's shallow boundary where it runs, so later history reads see only the fetched depth. In CI the one-commit checkout lost the history the contract version law test needs; in a local shared clone the same command shortened the clone.

## How to spot it

`git rev-parse --is-shallow-repository` prints `true` when the checkout has a shallow boundary and `false` when it has full history. Run it before and after any check that fetches history. A full checkout that reports `true` was shortened by a fetch run inside it, not by the remote.

A repository check that compares against main must fetch into a disposable bare repository inside the checkout's cache directory, with the origin URL from `git remote get-url origin`, and delete that directory in a `finally`. The check passes when main has no exemption list file, and fails closed when main cannot be fetched or read.

## What would have caught it

Checking `git rev-parse --is-shallow-repository` before and after a new fetch. A depth fetch belongs only in a scratch repository; the working checkout's history, refs and shallow state never change.
