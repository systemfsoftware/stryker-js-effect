---
title: Rewriting a copied .git directory as text corrupts its index and segfaults git
date: 2026-12-29
category: test-failures
module: stryker-js
problem_type: test_failure
component: testing_framework
symptoms:
  - "A CLI suite's global setup fails with `plan exited 2` and `git diff ... ChildProcess.exitCode`"
  - "`git` exits 139 inside a restored fixture project; `bad index file sha1 signature`"
  - "The failure appears only on hosts with `core.untrackedCache=true`"
root_cause: test_isolation
resolution_type: test_fix
severity: medium
applies_when:
  - "Copying a fixture project that holds a git repository"
  - "Rewriting paths inside copied files"
tags: [fixtures, git, git-index, untracked-cache]
---

# Rewriting a copied `.git` directory as text corrupts its index and segfaults git

## Problem

`copyDirectory` in the CLI's test fixtures replaces the template path with the destination path in every file it can read as a string, including `.git/index`.

## Cause

With `core.untrackedCache=true` the git index records the repository's absolute path, so the rewrite matched. Reading a binary file as text replaces every invalid byte with U+FFFD, and writing it back destroys the index. `git diff` then crashes while reading it. With the setting off the path is absent from the index, the file is copied byte for byte, and the suite passes, which is why it shows on one host and not another.

## Fix

A `.git` entry is copied without rewriting.

## Prevention

Text rewrites over a copied tree skip `.git`. When `git` dies with a signal inside a fixture, check the index for `ef bf bd` (U+FFFD) before suspecting git.
