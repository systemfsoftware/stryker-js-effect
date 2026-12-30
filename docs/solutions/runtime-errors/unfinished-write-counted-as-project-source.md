---
title: An unfinished write was counted as project source
module: stryker-js
date: 2026-12-30
problem_type: runtime_error
tags: [incremental, atomic-write, sigkill, project-discovery, closure-digest]
---

# An unfinished write was counted as project source

## Problem

A run killed while it saved its incremental file sometimes made the next run repeat the initial test run, refusing the
saved coverage with `closureChanged` although no project file had changed. The killed-run scenario failed the same way, now
and then.

## Root cause

`writeFileAtomic` writes a temporary file beside its target and renames it. A kill before the rename leaves
`main.json.<random>/<random>.tmp` in the project. Discovery excluded the incremental file by its exact name, so it took the
temporary for a source file, and the closure digest changed. A finished write also left its empty temporary folder behind.

## Fix

The unfinished write is listed with Stryker's own output files, so discovery skips it, and the temporary folder is scoped
to the write.

## Prevention

Anything the engine writes inside the project belongs in `stryker-outputs.ts`, including the intermediate files of an
atomic write. The report scenario takes the temporary's real path from the recorded rename and puts it back before a second
run, so it reproduces the kill every time without killing anything and fails if the two names drift apart.
