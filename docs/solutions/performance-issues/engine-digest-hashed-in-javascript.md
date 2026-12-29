---
title: A plain JavaScript hash of the installed engine took half of a tiny run
date: 2026-12-28
category: performance-issues
module: stryker-js
problem_type: performance_issue
component: tooling
symptoms:
  - "0.98 s of a 1.86 s CPU profile of a tiny run went to hashing the installed engine in JavaScript"
root_cause: logic_error
resolution_type: code_fix
severity: medium
tags: [engine-digest, sha256, native-crypto, cpu-profile]
---

# A plain JavaScript hash of the installed engine took half of a tiny run

## The wrong assumption

Hashing the few installed packages in JavaScript looked cheap, but their shipped bytes are megabytes and JavaScript performs every compression round; native SHA-256 takes a few milliseconds.

## How to spot it

Profile the smallest meaningful run: here 0.98 s of 1.86 s was hash compression, a fixed cost that larger runs hide.

## What would have caught it

Profiling the smallest run and comparing hashed bytes with native throughput. A per-process cache was tried on top and dropped: the native hash is already a few milliseconds, so the cache cost more code and mutable state than it saved.
