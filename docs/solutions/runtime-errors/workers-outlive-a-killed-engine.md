---
title: Workers outlive an engine that was killed
module: stryker-js-vitest-runner
date: 2026-12-30
problem_type: runtime_error
tags: [worker, orphan-process, sigkill, stdin, node-socket-server]
---

# Workers outlive an engine that was killed

## Problem

After a run was ended with `SIGKILL`, its vitest-runner workers stayed alive for hours. Each was idle, its sandbox was
already deleted, and it held memory until someone killed it by hand. The integration scenario that kills a run at its
first mutant left one worker per slot behind on every test run and still passed.

## Root cause

The engine stops its workers in a finalizer, and a killed process runs no finalizer. A worker serves RPC on a socket it
listens on itself, so losing its only client looks like any other disconnect: the server goes back to waiting for the
next one. Nothing told the worker that its owner was gone.

## Fix

Each worker races its layer against the end of its stdin. The engine spawns a worker with a piped stdin that it never
writes to or closes, so the pipe ends when the engine exits, whatever ended it. A read error is not that signal, and the
worker keeps serving. The killed-run scenario now counts the run's workers just before the kill, requires at least one, and
expects none after it.

## Prevention

A child process that must not outlive its parent needs a signal the kernel sends, such as the end of an inherited pipe.
A finalizer in the parent covers only an orderly exit. A test that kills a process checks what the kill left behind.

When checking a worker change by hand, read the worker's command line first. The CLI resolves the `vitest` runner to the
released package it installs for its own mutation runs; the workspace build answers to `testRunner: 'vm'`.
