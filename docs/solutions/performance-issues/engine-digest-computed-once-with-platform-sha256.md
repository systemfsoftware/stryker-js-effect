---
title: An engine digest recomputed per caller and hashed in JavaScript spent half a short run
date: 2026-12-28
category: performance-issues
module: stryker-js
problem_type: performance_issue
component: tooling
symptoms:
  - "A CPU profile of a one-source-line, two-mutant run spent about half its time in SHA-256 compression and hashing"
  - "The same installed engine and runner files were read and hashed again by the reuse check, each saved checkpoint, the final report and the project read"
root_cause: logic_error
resolution_type: code_fix
severity: medium
tags: [engine-digest, sha256, webcrypto, process-cache, incremental-reuse, cpu-profile]
---

# An engine digest recomputed per caller and hashed in JavaScript spent half a short run

## Problem

The engine digest is a hash over published files of the installed engine packages. Those files are fixed for the life of a process, yet the digest was computed independently by every phase that needed it. Its inputs are small in package count but large in shipped bytes, and the hashing ran in pure JavaScript. A run doing very little mutation work paid the whole cost several times.

## Symptoms

- A profile of a tiny run is dominated by SHA-256 compression frames from a JavaScript hash implementation rather than by the project's own work.
- Wall time does not fall in proportion to a smaller mutant set: the fixed engine-identity cost is large beside the run's real work.
- The digest function is called from several phases, each rereading and rehashing the same installed files even though nothing in those files can change during the run.

## The wrong assumption

The digest was treated as a cheap cache key that any caller can recompute locally. Two beliefs hid the cost:

1. "These are only two installed packages, so hashing them is negligible." The published packages contain bundled output; their total byte count, not package count, drives cost. A pure-JavaScript SHA-256 makes that cost visible as CPU time.
2. "The function returns the same value wherever it is called, so recomputing it is harmless." Recomputing an immutable value is not semantically harmful, but its cost multiplies by the number of call sites and the caller has no way to see how many times the process will ask.

The mistake is especially invisible on normal runs: the fixed cost is amortized across many mutants, and only the smallest runs expose it as half their CPU.

## How to spot it

- Profile the **smallest meaningful run**, not a large one. Fixed per-process overhead is diluted in a long run; in a one-file run it shows up directly in top frames.
- Ask whether a computed value's inputs can change during the process. If they cannot, count its callers per run. A function called from the project read, reuse decision, checkpoint writer and final report is a process constant being recomputed at least once per phase.
- Treat hashing of installed or published dependencies with suspicion when it is implemented in JavaScript. Reading through the OS page cache is cheap; compressing the bytes in JavaScript is not.
- When a profile shows hash compression but the program does not hash user source on that path, look for identity or cache-key hashes over installed files.

## What would have caught it

- The smallest-run CPU profile would have named `sha256Compress` and the hash's `process` frames immediately; it is the quickest proof that a run is paying fixed engine overhead rather than mutation work.
- A single review question for any digest over process-immutable inputs — "is this computed once per process, and how many times per run is it called?" — would have exposed the repeated work before it shipped.
- A design invariant that a cache key built from installed dependency files is a process constant, not a per-call computation, would have prevented each phase from rehashing it.

## Prevention

- Treat a digest over files that cannot change during a process as a process constant: compute it once, share an in-flight computation between concurrent callers, and clear the memo when an attempt fails so a failed first attempt is never remembered as the answer.
- Use the platform's native digest implementation for large inputs. Keep a synchronous API only where callers require it, and do not pull in another hashing implementation.
- Preserve the exact byte stream when swapping hash implementations: the same file order, separators, UTF-8 encoding and lowercase hex. A faster hash is only safe if the digest value stays byte for byte the same, so cached verdicts and incremental reports remain reusable.
- Profile the smallest workload whenever adding or changing work that runs once per process. Large-run profiles systematically hide fixed overhead.
