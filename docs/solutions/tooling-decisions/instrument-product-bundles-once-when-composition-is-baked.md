---
title: Instrument product bundles once when the fixture composition is baked
date: 2026-12-28
category: tooling-decisions
problem_type: performance_issue
module: test-integration
component: testing_framework
severity: high
applies_when:
  - "Integration journeys spawn the built CLI and worker processes under Istanbul coverage"
  - "A per-process module hook instruments the same unchanged product bundles in every child process"
  - "Instrumented product bundles are cached alongside a built fixture composition"
tags: [coverage, istanbul, child-processes, fixture-composition, worker-threads, performance]
---

# Instrument product bundles once when the fixture composition is baked

## Context

**Wrong assumption:** each spawned CLI or worker process need not instrument the product bundles it loads; the bundle instrumentation depends only on the build and coverage configuration. The integration journeys spawn several processes per journey under Istanbul coverage. A preload registered a module load hook, so every child instrumented every bundle it loaded. The instrumented CLI bundle was 37.9 MB from a 5.1 MB build and took about 23 seconds to produce per process; running an already-instrumented file took about 3 seconds. The repeated work consumed the runner's cores and pushed an unrelated incremental-reuse check past its time limit.

## Guidance

**How to spot it:** every child process pays a large startup cost under coverage that grows with bundle size, while the same process starts quickly without the coverage preload or when loading a file instrumented earlier. A module load hook that transforms files from the built product is a red flag: its input is the build artifact, not the process.

**What would have caught it:** measure process startup with the coverage preload on against an already-instrumented bundle; the gap shows work repeated per process. Also assert that the coverage report keeps workspace source keys and child-process hits when only the preload's write-on-exit job is disabled, so moving instrumentation into setup cannot silently drop coverage.

**What to do instead:** bake the fixture composition once, then instrument the composed product bundles in place before marking it ready. The bake runs in the Vitest global setup, uses worker threads bounded by CPU count, and rewrites source maps the same way the report expects. Include the instrumenter version and coverage options in the composition cache key so an uninstrumented entry can never be reused; a ready marker is written only after instrumentation completes. Keep the child preload limited to writing its process coverage file on exit and merging that file into Vitest's map.

A bundle that declares a `sourceMappingURL` must have its adjacent map; a re-export bundle without that comment is left untouched. The build-once rule applies to every path whose output depends only on the build or fixture: such work belongs in fixture composition and global setup, not in each child process or journey.

```ts
// Before: every spawned process instruments the same bundles again.
register(preload, loaderUrl, { data: { roots, packages, coverageVariable } })

// After: bake the composition once, validate it, then spawn processes with a dump-only preload.
await instrumentProduct({ packages: productPackages })
writeReadyMarker(compositionDir, coverageInstrumentationKey)
spawn(child, { env: { ...baseEnv, NODE_OPTIONS: preloadOnly } })
```

## Why This Matters

Moving a build-dependent transformation into a per-process hook turns one unit of work into one unit per spawned process. On a shared CI runner that is not just slower; it steals cores from unrelated checks and produces timeouts that look like flaky failures. Caching the result beside the content-addressed build artifact and keying on the transform's inputs makes the cost proportional to the build, not to the number of processes.

## When to Apply

- A test suite spawns the built CLI, a worker, or shards under coverage or another per-file transform.
- A load hook transforms files whose contents were fixed at build time.
- A cached composition or build directory is reused across test runs and must not reuse a partially transformed artifact.
