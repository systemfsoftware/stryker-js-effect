---
title: Unmapped token lookups aliased domain values to token zero
date: 2026-12-30
category: logic-errors
module: stryker-js
problem_type: logic_error
component: token_mapping
severity: high
symptoms:
  - "An unknown mutant, test or reason value mapped to token 0 instead of failing."
root_cause: logic_error
resolution_type: code_fix
tags: [bend-core, token-mapping, boundary, silent-default]
---

# Unmapped token lookups aliased domain values to token zero

## Problem

The host maps string and numeric domain values to Bend Nat tokens before calling the compiled mutant core. Mapping sites used `?? 0` or a `0` fallback on token-map lookups. When a value was absent from the table, it became token 0 instead of raising, so an unrelated mutant, test or reason could look like the first sorted token.

```typescript
id: tokens.tests.tokens.get(testId) ?? 0
```

Token 0 is a valid token. A default of 0 is indistinguishable from a real mapping, so the compiled core can accept the call and return a result for the wrong domain value.

## Cause

The mapping code assumed every lookup key had already been inserted into its token table. The tables were built from one collection while lookup sites read another: covering tests, global filters, prior killers, checked outcomes and result reasons could drift apart. A missing key is an absent value, not a value with token 0; using a valid token as a sentinel hides the missing mapping.

## Fix

Use strict lookup helpers (`tokenOfText`, `tokenOfNumber`) at the host boundary. They throw an explicit `Error` naming the missing text or number instead of returning a default. Apply them at every token lookup in planning, checked-plan partitioning and settlement counting.

```typescript
id: tokenOfText(tokens.tests, testId)
time_rank: tokenOfNumber(tokens.timeRanks, timeOfTestOf(command, testId))
```

Keep the hand-written declaration file in step with every definition in the core so callers cannot compile against a contract that omits a core function.

## Why This Works

The boundary fails before the core is called, and the error names the missing key (`No token for text "..."` or `No token for number ...`). No valid token is used as an absence marker, so an unmapped value cannot silently alias another domain value. Core laws remain about tokens; the host guarantees a total, injective mapping or stops.

## Prevention

- Never use `?? 0`, `?? ''` or `Record.get(..., () => 0)` for a token-table lookup; call the strict lookup helper.
- Build each token table from the same values its lookup sites use, or fail explicitly at the first missing key.
- Grep token-map call sites for `.get(` and `?? 0` when adding a mapping; assert that an unknown key throws an error containing the key.
- Audit the hand-written declaration file against the core definitions whenever a core function is added or changed.
