---
title: Native paths and canonical file names are different values, and append handles cannot truncate
date: 2026-12-30
category: runtime-errors
module: stryker-js
problem_type: runtime_error
component: engine
severity: high
applies_when:
  - matching project files, mutants, reports, or sandbox entries by file name
  - adding or changing file-name conversion at an instrumenter, rerun, dry-run, or mutation-test-plan boundary
  - opening a progress stream file that may be rewritten
symptoms:
  - A Windows project misses mutated files, drops source text, or resolves the wrong sandbox path while every mutant still receives a status
  - A POSIX file name holding a backslash is refused at one boundary and silently folded into another path at another
  - A progress stream file opens but cannot be truncated, or a second run cannot replace the first run's records
root_cause: logic_error
resolution_type: code_fix
tags: [windows, paths, native-file-name, canonical-file-name, stream, append, truncate, effect]
---

# Native paths and canonical file names are different values, and append handles cannot truncate

## Wrong assumption: a file name is just a string

The project index stores a native path as its key, exactly as the directory crawl
read it. Mutants, reports, and sandbox lookups use `Mutant.CanonicalFileName`,
which replaces backslashes with slashes. Those are two different identities.

Decoding a native value into `Mutant.CanonicalFileName` at a boundary looks
harmless until the host is POSIX. A backslash is then a legal file-name
character, not a separator. Folding it into `/` turns one real file into the
name of another path; the project entry is not found and its mutants are dropped
or reported without their source. On Windows the inverse mistake has the same
shape: a map is filled with native keys and read with canonical keys, so the
lookup misses.

## How to spot it

- One side of a lookup or comparison comes from the project crawl
  (`ProjectFile.name` or a project map key) and the other comes from
  `Mutant.fileName`, report keys, or sandbox file names.
- A local `replaceAll('/', separator)` or a backslash-to-slash transform sits
  beside a `Map` or `Record` lookup instead of using the shared conversion.
- A file name crosses a public boundary through a plain `string` field, so a
  POSIX backslash name and a Windows path are indistinguishable to the callee.
- The lookup has a fallback that silently returns the original map or skips the
  file when the key is absent.

## Architectural invariant

Native project maps stay native; canonical values stay canonical. Conversion
happens only at a boundary through one function that receives the platform
separator and returns a typed result. `canonicalFileNameOf` refuses a POSIX name
holding a backslash instead of rewriting it; `nativeFileNameOf` is its inverse
for lookups back into project maps. Boundaries map the refusal to their own
typed failure (`InstrumentError` from the instrumenter, `RerunRefused` from
rerun admission) and never continue with a missing entry.

## What would have caught it

- Pass a POSIX file name holding a backslash to the instrumenter and rerun
  boundaries and require a typed refusal, not a folded name.
- Exercise the conversion with the Windows separator in a property or example,
  independent of the host running the suite, and check that the native project
  key and the canonical mutant name meet at the same lookup.
- Search every `replaceAll` or separator fold that feeds a project map and
  delete it in favour of the shared conversion.

## Wrong assumption: an opened file handle can always truncate

A handle opened for append is not a handle that can be rewritten from byte
zero. On Windows, an `a+` open can succeed while `truncate` and the subsequent
write cannot clear the previous contents. On POSIX the same code looks correct,
so a replacement test that only takes the POSIX branch stays green and hides
the Windows failure.

## How to spot it

- A stream or report rewrite opens with `a+` and later calls `truncate(0)`
  followed by a write.
- The only test for replacement runs the host's normal path separator, so the
  Windows branch is never selected.
- An open succeeds but the first bytes of the previous run remain after the
  write, or the open handle rejects truncation.

## Architectural invariant

A file that is meant to be replaced opens with a handle that can truncate before
the first write. On Windows, `openStreamFile` opens an existing file with `r+`
and falls back to exclusive `wx+` only when `r+` reports `NotFound`; on POSIX it
keeps `a+`. `claimHandle` reads and admits the overwrite before `truncate` and
`writeAll`, and the exclusive create prevents a concurrent writer from being
clobbered.

## What would have caught it

- Run the replacement scenario with a `Path` service whose separator is a
  backslash while the real file system stays, and assert the observed
  `FileSystem.open` flags are `r+`, `wx+`, then `r+`. Reverting the Windows
  branch to `a+` fails that assertion even on POSIX.
- A file-system double that refuses truncation through an append handle would
  fail the old code for the same reason Windows does.
