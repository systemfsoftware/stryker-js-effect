---
title: Replace the microVM E2E lane with Istanbul-covered integration tests - Plan
type: refactor
date: 2026-12-19
topic: e2e-to-integration-coverage
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-plan-bootstrap
execution: code
---

# Replace the microVM E2E lane with Istanbul-covered integration tests - Plan

## Goal Capsule

- **Objective:** A pull request that breaks any behavior the shipped `stryker` CLI or its shipped plugins currently guarantee fails the repository's `check` status on that PR, and the run reports Istanbul coverage for the product source executed inside the CLI and every process it spawns; no contributor or CI runner needs hardware virtualization, a container runtime, nix or a telemetry stack to run it.
- **Means:** The twelve `test/e2e` journeys become host-process Gherkin Features under `test/integration`, run by `pnpm test` under `@vitest/coverage-istanbul` with child-process coverage merged into Vitest's coverage map (KTD1, KTD2, KTD6).
- **Authority:** Product Contract R-IDs win on behavior; KTDs win on mechanism. Repository boundaries in `AGENTS.md` apply; `.github/workflows/`, workspace source, tests, fixtures and docs are editable. Earlier plans stay as written.
- **Stop conditions:** Stop and report if a journey needs a genuine OS-level or kernel semantic the host cannot provide, if an authored `@stryker-expect` annotation or oracle literal would have to change, or if the built workspace composition cannot be installed from workspace artifacts without nix or the npm registry.
- **Execution profile:** One PR on `main`, units landed in dependency order U1 → U6, executed and finished by the implementing agent.
- **Who finishes:** The implementing agent lands the PR with verification, review and cleanup; the root merges.

---

## Product Contract

### Summary

The E2E lane moves off microVMs and into the normal integration-test gate. The same twelve journeys, with the same authored oracles and annotations, execute the built `stryker` CLI and its workers as local Node processes in isolated temporary workspaces. Istanbul counters instrument the built bundles in those processes and are merged into the Vitest coverage map, so coverage attributes CLI and worker execution back to `packages/*/src` files. Traces stay owned per run through `TRACEPARENT` but are collected by an in-test OTLP receiver instead of Grafana/Tempo. The microVM substrate, preparation-VM bake cache, warm snapshots, LGTM stack, postsubmit e2e workflow and `test/e2e` / `test/e2e-core` packages are removed.

### Problem Frame

The E2E lane proves real behavior of the shipped artifact, but its substrate demands read/write `/dev/kvm`, a digest-pinned guest image, a preparation microVM that bakes every fixture, a per-file warm microVM with copy-on-write forks, a mandatory Grafana LGTM/Tempo collector started through process-compose, and a five-leg postsubmit CI workflow. None of the twelve journeys exercises an OS-level or kernel contract: they drive a Node CLI, Node worker processes, the host filesystem, git and loopback HTTP. The testing pack's engine ladder puts a CLI and its scoped child processes at Tier 2 (the platform's local runtime or a scoped process), reserving Tier 3 containers and microVMs for packaged images, OS tools or kernel semantics the contract needs (pack: testing, integration-io-runs-in-the-lightest-scoped-engine.md). The lane also runs only on pushes to `main`, so a break merges before the lane reports it. Finally, when the CLI runs as a child process, ordinary in-process coverage cannot see which source lines it executed, so the local suite must instrument those processes with Istanbul and merge their counters (KTD6).

### Requirements

**Journey parity and local execution**

- R1. Every scenario and assertion in `test/e2e/tests/*.e2e.test.ts` exists as a `*.integration.test.ts` Feature under `test/integration/tests/`, with the same authored `@stryker-expect` annotations and oracle literals unchanged; no journey is deleted, skipped or weakened.
- R2. Each CLI invocation runs as a scoped child process of the built CLI on the host in a run-unique workspace, with exit code, stdout, stderr, written reports/checkpoints and signals observed through that scope; the suite needs no microVM, container, `/dev/kvm`, nix or external collector (pack: testing, integration-io-runs-in-the-lightest-scoped-engine.md).
- R3. The CLI and plugins under test are the current workspace's built packages composed the way the flake's `stryker` package composes them (`@systemfsoftware/stryker-package`: CLI, vitest runner, TypeScript checker, Svelte framework and ignorers), never a released npm version of them.
- R4. Fixtures are staged with `catalog:` manifests resolved, installed on the host from their committed lockfiles into a content-addressed cache, and each run observes only its own workspace; `fixtures:lock` still regenerates committed locks; no preparation VM, image or sandbox snapshot exists.
- R5. The journey that asserts spans keeps owning its trace id via `TRACEPARENT` and judging the same trace-spec contract; its spans are captured by an in-process OTLP receiver on an ephemeral loopback port; a failed contract names the trace id and dumps the captured spans; no Grafana, Tempo, LGTM or process-compose is required.
- R6. The integration suite runs under the Istanbul coverage provider; the CLI and every worker process it spawns instrument the built product code with Istanbul counters and contribute them to the Vitest coverage map; the report's keys are workspace source files under `packages/*/src`, never built bundles, and include hits from code executed only in a child process; disabling the child-process merge cannot leave a passing coverage check.
- R7. The integration suite runs inside `pnpm test`, therefore inside `pnpm check:ci` and `pnpm check:full`, is selected by turbo-affected when any composed package or any journey changes, and needs no KVM, collector or container.
- R8. No microVM or container substrate, preparation-VM bake cache, warm-snapshot fork, LGTM/Tempo dependency, e2e CI workflow, `test:e2e` task, `lgtm:*` script, microVM-only dependency, or trace export/import script remains reachable or referenced by live documentation; the `test/e2e` and `test/e2e-core` names are gone.

**Preserved harness laws and documentation**

- R9. The annotation parser, matcher and confirmation laws, placement check, analyzer differential and concurrency-checker suites, fixture-manifest, install-closure, fixture-lock and status-closure checks continue to run in `pnpm test` under their new home with the same test names.
- R10. `AGENTS.md`, `REVIEW.md`, `CODING_STANDARDS.md` (the end-to-end diagnostics rule), `test/integration/AGENTS.md` and its README describe the local integration suite, its coverage command and how to diagnose a failure from the test output and captured spans; the obsolete e2e runbooks are deleted; a `docs/solutions/` record captures the host-process integration and child-process Istanbul coverage pattern.

### Key Decisions

- KD1. **The journeys run in the normal test gate on pull requests, not a postsubmit lane.** (session-settled: user-directed — chosen over keeping a separate e2e workflow: a break must fail the PR's required check, and the lane's substrate cost bought no journey behavior.) Governs R1, R7, R8.
- KD2. **Host processes (Tier 2), not microVMs (Tier 3).** (session-settled: user-directed — chosen over keeping microVM isolation: the journeys need only a real Node process, filesystem, git and loopback HTTP.) Governs R2, R5.
- KD3. **Istanbul coverage of the child processes is how test execution is proven.** (session-settled: user-directed — chosen over V8 in-process coverage: the CLI and its workers execute outside the Vitest worker, so only an instrumented bundle merged into the Istanbul map shows which source lines they ran.) Governs R6.

### Scope Boundaries

- In scope: all twelve E2E journeys and their fixtures/harness, host fixture provisioning, in-process trace collection, child-process Istanbul coverage, removal of the microVM lane and its CI/docs wiring, and the harness-law suites that belong to it.
- Out of scope: changing product behavior, mutators, authored fixture expectations or report shapes; the mutation and kill-matrix lanes; releasing or publishing packages; rewriting product integration suites outside the E2E lane.
- Considered and not built: a container or virtualization fallback (the testing pack forbids runtime downgrade and the substrate is the problem); a separate `test:integration` CI workflow (repeats the postsubmit privilege problem and duplicates `test`); a per-file percentage coverage threshold (a policy choice after a baseline exists — this plan requires structural attribution, not an invented number).

### Dependencies / Assumptions

- `pnpm --filter @systemfsoftware/stryker-package deploy --prod --offline --store-dir="$(pnpm store path)" --config.node-linker=hoisted` (the command `nix/stryker.nix` runs) succeeds from a checkout after the workspace build, without nix. U2 proves it; if offline deploy cannot run inside CI, the fallback assembles the same hoisted directory from the built package directories and changes no assertion.
- The npm registry is reachable from the `check` job (it already runs `pnpm install`), so host `npm ci` for fixture locks succeeds; the content-addressed cache prevents repeats.
- The CLI's OTLP HTTP exporter can send to a plain loopback HTTP endpoint; the receiver decodes the exported trace payload (protocol confirmed in U3).
- Node's `module.register` loader hook, available on every engines-allowed Node (`^22.12.0 || ^24.13.1 || >=26.0.0`), is usable from a preload passed through `NODE_OPTIONS=--import=…`; the loader thread transforms sources while the main thread owns `globalThis.__VITEST_COVERAGE__` and writes the exit file.
- The owner's request for coverage "using istanbul" approves adding Vitest's official Istanbul coverage packages (`@vitest/coverage-istanbul`, `@vitest/istanbul-lib-instrument`, `@vitest/istanbul-lib-coverage`) to the catalog.

---

## Planning Contract

### Key Technical Decisions

- KTD1. **One private integration workspace `test/integration` replaces `test/e2e` and `test/e2e-core`.** It owns the journeys, `testResources/`, the host harness and the oracle core. Its `package.json` depends on `@systemfsoftware/stryker-package` and the contract/tooling packages via `workspace:^`, so turbo's `test` task builds the composed closure before the suite and marks the suite affected whenever a composed package or a fixture changes. Rejected: placing the journeys in `packages/stryker-js/tests` — that package's `@systemfsoftware/stryker-*` devDependencies are released npm ranges the mutation runs install, and it lacks the Svelte framework and ignorer packages the composition ships; rejected: keeping `test/e2e-core` as a second test package for one suite.
- KTD2. **The composed CLI install is produced from workspace builds with pnpm deploy.** The integration global setup runs the same `pnpm --filter @systemfsoftware/stryker-package deploy --prod --offline --store-dir="$(pnpm store path)" --config.node-linker=hoisted` command `nix/stryker.nix` runs into a content-addressed cache, keyed by digests of the composed packages' built artifacts and manifests. Each fixture links that install as `node_modules/.stryker`, with `node_modules/@systemfsoftware/stryker-js` and `node_modules/.bin/stryker` pointing into it, the exact shape `bake-fixtures.sh` produced. Rejected: `nix build .#stryker` (the `check` job has no nix); rejected: npm-installed released `stryker-*` packages (grading a release instead of the PR head).
- KTD3. **Fixture preparation is host-side and content-addressed.** The existing catalog resolution, install-closure, fixture-lock provenance, key-material, missing-fixtures and lease/prune workflows move into `test/integration/src/fixtures/`. The fixture key hashes fixture source bytes, catalog-resolved manifests, the committed lock, the Node major and the composition artifact digest; the VM base image and nix store path leave the key. Fixtures install with `npm ci` from their committed locks; run workspaces are cloned from cache entries, which stay read-only. Rejected: installing fixtures through pnpm workspace links (does not test fixture lockfiles and package installation).
- KTD4. **The host CLI runner keeps the stimulus shape.** `StrykerRun` and `StrykerGuest` remain trace-spec `Stimulus` values, `runStryker`/`runStrykerGuest` keep their input/output types, and `ExecResult`/`StrykerCliRunner` keep their contracts, implemented over `ChildProcessSpawner` in a run-scoped workspace. Process spawn, streams, signal termination and workspace cleanup are acquired in the Effect scope; a signal death is a named failure, never aliased to exit code 1. Journey bodies change imports and paths only. Rejected: driving the CLI through a new bespoke test client (the trace-spec stimulus owns trace ids and keeps the contract).
- KTD5. **Trace observation runs inside the test.** A scoped OTLP/HTTP receiver binds `127.0.0.1:0` and passes its URL to the CLI as `OTEL_EXPORTER_OTLP_ENDPOINT` with `OTEL_ENABLED=true`; it records received spans as trace-spec `SpanRecord`s and provides the `Observation` service for a trace id with a bounded settle wait. `strykerLifecycleContract` is unchanged; a Break dumps the captured spans and trace id under `test/integration/artifacts/traces/` (gitignored). Rejected: Tempo/LGTM (external container and fixed ports).
- KTD6. **Child-process coverage uses a preload and a registered loader, not a second build.** Every tsdown config emitting a CLI, plugin or worker bundle emits source maps. A new private toolchain package, `packages/toolchain/process-coverage`, exports a Node preload, a loader module, a Vitest global setup and a Vitest setup file. The preload (delivered through `NODE_OPTIONS=--import=…` to every child) registers the loader with `module.register(...)` (available on every engines-allowed Node; no reliance on `module.registerHooks`). The loader's `load` hook instruments product `dist` modules under the configured roots with `@vitest/istanbul-lib-instrument` using each bundle's source map; the instrumented code executes in the main thread into `globalThis.__VITEST_COVERAGE__`, and the preload's exit hook writes that map to `<STRYKER_COVERAGE_DIR>/<pid>-<id>.json`. The setup file merges those files into the test process's `__VITEST_COVERAGE__` after the file's processes have exited; because each coverage entry carries its input source map, the Istanbul provider remaps keys to `packages/*/src/**`. Rejected: building a coverage-only instrumented dist (two artifacts at one path, turbo cache collisions); rejected: instrumenting only the test process (CLI and worker lines invisible); rejected: reporting bundle keys under `dist/` (violates the repository's source-key coverage rule).
- KTD7. **The integration project always runs under Istanbul coverage, serialized per file.** `test/integration/vitest.config.ts` sets `coverage.provider: 'istanbul'`, `coverage.enabled: true`, includes product sources and excludes fixtures/tests; `fileParallelism: false` keeps each file's child-process coverage files with the file that ran them. A setup assertion fails the run when the merged report lacks a source entry the journeys must execute in a child process (the CLI entry and a worker entry), so a broken merge cannot silently degrade to test-file-only coverage.
- KTD8. **`test/e2e-core` dissolves into `test/integration`.** Annotation grammar, parser, matcher and confirmation workflows, closure schemas, fixture manifest/catalog/install/lock/key workflows, and the status-closure witness registry move to `test/integration/src/` with their property and integration laws; the analyzer-differential, placement and concurrency-checker suites move to `test/integration/tests/` with their fixture data. Dead modules with no consumer (`covering-test-files.workflow` and its law) are deleted. The witness registry names the new journey paths, and the no-implementation-import lint for journeys moves to `test/integration/oxlint.config.ts`. Rejected: keeping the core as a separate package.

### High-Level Technical Design

Component topology:

```mermaid
flowchart TB
  subgraph Check["check job: pnpm test (turbo test --affected)"]
    T["test/integration vitest, provider istanbul, fileParallelism false"]
  end
  subgraph Prep["globalSetup, host"]
    C["compose install: pnpm deploy @systemfsoftware/stryker-package (hoisted, offline)"]
    F["fixture cache: stage, resolve catalog, npm ci, link composition, lease/prune"]
  end
  subgraph Run["one journey run, Effect scope"]
    R["runStryker: node <workspace>/node_modules/.bin/stryker ..."]
    W["worker processes: vitest runner, TS checker, reporter, nested shards"]
    O["in-process OTLP/HTTP receiver, 127.0.0.1:0"]
  end
  P["NODE_OPTIONS --import preload: istanbul instrumentation + exit writer"]
  CD["STRYKER_COVERAGE_DIR/<pid>-<id>.json"]
  S["vitest setup file: merge files into __VITEST_COVERAGE__"]
  T --> Prep
  T --> Run
  Prep --> R
  R --> W
  R -- "TRACEPARENT, OTEL endpoint" --> O
  R -.-> P
  W -.-> P
  P --> CD
  CD --> S
  S --> T
  O --> T
```

One covered run, end to end:

```mermaid
sequenceDiagram
  participant Vitest as test/integration vitest
  participant Harness as runStryker (host harness)
  participant CLI as built stryker CLI
  participant Workers as CLI workers
  participant OTLP as in-test OTLP receiver
  participant Preload as coverage preload
  participant Files as coverage dir
  Vitest->>Harness: scenario step with fixture + args
  Harness->>Harness: clone fixture cache entry into scoped run workspace
  Harness->>CLI: spawn node .../stryker with TRACEPARENT, OTEL endpoint, NODE_OPTIONS preload, coverage dir
  CLI->>Preload: starts with --import; instruments loaded dist modules via source maps
  CLI->>Workers: spawns runner/checker/reporter with inherited env
  Workers->>Preload: instruments their dist modules
  CLI-->>OTLP: exports spans for the owned trace id
  CLI-->>Harness: stdout/stderr streams, exit code
  Harness->>Harness: read report/checkpoint in run workspace, assert authored oracle
  CLI->>Files: exit hook writes __VITEST_COVERAGE__ JSON
  Workers->>Files: exit hook writes __VITEST_COVERAGE__ JSON
  Vitest->>Files: setup afterAll merges files into __VITEST_COVERAGE__ and removes them
  Vitest->>OTLP: Observation.collect(traceId) waits bounded for the trace's spans
  Vitest->>Vitest: istanbul provider rewrites keys to packages/*/src via input source maps
```

Coverage attribution flow:

```mermaid
flowchart LR
  SRC["packages/*/src/**/*.ts"] --> BUILD["tsdown build with sourcemap: true"]
  BUILD --> DIST["dist/*.mjs + dist/*.mjs.map"]
  DIST --> LOAD["preload load hook: instrumentSync(code, distFile, sourceMap)"]
  LOAD --> RUN["child process executes counters into globalThis.__VITEST_COVERAGE__"]
  RUN --> OUT["exit hook writes <pid>-<id>.json (atomic rename)"]
  OUT --> MERGE["setup file afterAll merges files"]
  MERGE --> PROVIDER["@vitest/coverage-istanbul transformCoverage applies inputSourceMap"]
  PROVIDER --> REPORT["coverage report keys: packages/*/src files"]
```

### Assumptions

- `pnpm deploy --offline` of `@systemfsoftware/stryker-package` works in the `check` job against the pnpm store populated by `pnpm install`; U2 verifies it from a clean checkout.
- Fixture lockfiles stay valid for the current catalog; any drift is regenerated with `fixtures:lock` in the same PR and no oracle value changes.
- The CLI's exporter and a Node HTTP server on loopback exchange a decodable OTLP payload in the CI sandbox; no proxy or TLS is needed.
- The source maps tsdown emits map bundle positions back to the original `src` files closely enough for Istanbul statement attribution; U1 measures it on a real bundle before the harness depends on it.

### Sequencing

U1 (coverage toolchain) → U2 (integration workspace and host fixtures) → U3 (host runner and trace receiver) → U4 (migrate journeys and dissolve e2e-core laws) → U5 (delete the microVM lane and wiring) → U6 (documentation and solution record). U1 is independently testable with a small fixture process; U5 runs only after U4's suite is green.

---

## Implementation Units

### U1. Process-coverage toolchain and source-mapped bundles

- **Goal:** Child processes contribute Istanbul coverage of built product code to Vitest's coverage map, keyed to workspace source files.
- **Requirements:** R6; KTD6, KTD7.
- **Dependencies:** none.
- **Files:**
  - Create: `packages/toolchain/process-coverage/package.json`, `tsconfig.app.json`, `tsconfig.test.json`, `tsconfig.json`, `oxlint.config.ts`, `vitest.config.ts`, `src/mod.ts`, `src/preload.ts`, `src/loader.ts`, `src/global-setup.ts`, `src/setup.ts`, `src/coverage-files.ts`, `tests/coverage-preload.integration.test.ts`, `src/__tests__/coverage-files.property.test.ts`
  - Modify: `packages/toolchain/tsdown-config/lib/base.js` (shared source-map option), and the tsdown configs that emit CLI/plugin/worker bundles: `packages/stryker-js/tsdown.config.ts`, `packages/stryker-js-vitest-runner/tsdown.config.ts`, `packages/stryker-js-typescript-checker/tsdown.config.ts`, `packages/stryker-js-instrumenter/tsdown.config.ts`, `packages/stryker-js-html-reporter/tsdown.config.ts`, `packages/stryker-js-plugin-interface/tsdown.config.ts`, `packages/stryker-js-plugin-runtime/tsdown.config.ts`, `packages/stryker-js-cli-contract/tsdown.config.ts`, `packages/frameworks/svelte/tsdown.config.ts`, `packages/frameworks/angular/tsdown.config.ts`, `packages/ignorers/effect-schema-declarations/tsdown.config.ts`, `packages/ignorers/in-source-vitest-block/tsdown.config.ts`, `packages/ignorers/angular/tsdown.config.ts`
  - Modify: `pnpm-workspace.yaml` (catalog entries `@vitest/coverage-istanbul`, `@vitest/istanbul-lib-instrument`, `@vitest/istanbul-lib-coverage` aligned with the workspace Vitest major)
- **Approach:**
  1. Export a `preload` file path and module from the toolchain package; the preload reads `STRYKER_COVERAGE_DIR` and `STRYKER_COVERAGE_ROOTS` and does nothing when the directory is unset.
  2. With the directory set, register a loader module through `module.register` (the preload passes the coverage roots and directory as loader `data`). The loader's `load` hook instruments modules under the configured product package roots from `dist/**` (excluding tests and maps), reading the sibling `.map`, using `@vitest/istanbul-lib-instrument` configured for `globalThis.__VITEST_COVERAGE__` and `esModules: true`, and returns the instrumented source. The preload registers a `process.on('exit')` writer that atomically writes the main thread's coverage map to `<dir>/<pid>-<counter>.json`.
  3. Export a Vitest global setup that creates the coverage directory and exports it plus the root paths, and a setup file that, after a test file's children exit, reads every JSON in the directory, merges via `@vitest/istanbul-lib-coverage` into `globalThis.__VITEST_COVERAGE__`, deletes merged files, and tolerates a missing or unreadable file only by naming the file in its failure message. Never leave a half-written JSON consumed (write to temp name, rename).
  4. Add source maps to the bundle builds through the shared tsdown config helper.
- **Test scenarios:**
  - A child Node process loading an instrumented bundle writes a coverage file on exit; after the merge and Istanbul provider transform, a statement executed only in that child appears under the original TypeScript source path with a positive hit count, not under `dist/`.
  - With `STRYKER_COVERAGE_DIR` unset, the preload instruments nothing and writes no file.
  - A parent and a worker child each execute different lines of the same source; the merged map has both hits summed.
  - A child killed before writing leaves no partial JSON; a corrupt JSON file is reported with its file name and never merged silently.
  - Merging the same directory twice does not double-count (merged files are removed; unreadable files are named).
- **Verification:** The toolchain package's own test suite passes; a real built bundle's coverage keys are `packages/*/src` paths (no `dist/` keys).

### U2. Integration test workspace and host fixture provisioning

- **Goal:** A private `test/integration` workspace replaces `test/e2e`, is wired into turbo `test`/`check:ci`, and prepares the built composition and fixtures entirely on the host.
- **Requirements:** R2, R3, R4, R7; KTD1, KTD2, KTD3; pack: testing, integration-io-runs-in-the-lightest-scoped-engine.md.
- **Dependencies:** U1.
- **Files:**
  - Create: `test/integration/package.json` (private `@systemfsoftware/stryker-integration`, `test`/`lint`/`typecheck`/`fixtures:lock` scripts, workspace devDependencies on `@systemfsoftware/stryker-package`, the contract packages, `@systemfsoftware/stryker-process-coverage`, `@systemfsoftware/vitest-config`, and test tooling), `test/integration/vitest.config.ts`, `test/integration/oxlint.config.ts`, `test/integration/tsconfig*.json`, `test/integration/AGENTS.md`
  - Move and rewrite: `test/e2e/src/Harness/fixture-cache.service.ts` → `test/integration/src/fixtures/fixture-cache.service.ts`, `bake-key.schema.ts` → `key-material` schema, `harness-failure.schema.ts` (drop VM failures), `harness-layers.ts`, `tests/__fixtures__/bake-fixtures.sh` → host provisioning module or script, `test/e2e/scripts/lock-fixtures.ts` → `test/integration/scripts/lock-fixtures.ts`, `test/e2e/testResources/**` → `test/integration/testResources/**`
  - Delete/replace in U5: `test/e2e/package.json`, `test/e2e/vitest.config.ts`, `test/e2e/tsconfig*.json`, `test/e2e/README.md`
  - Modify: `test/AGENTS.md` (describes the integration workspace; rule that it declares `test` and runs in `pnpm test`), `turbo.json` (U5 removes `test:e2e`; `test` inputs cover the new package through `$TURBO_DEFAULT$`)
- **Approach:**
  1. Place `test/integration` in the pnpm workspace (`test/*` is already a workspace glob). Its devDependency on `@systemfsoftware/stryker-package` makes turbo build the composed closure before `test` and marks the package affected on any composed-package change.
  2. Global setup: assert the composed packages' `dist` outputs exist (fail naming `pnpm build`); compute the composition key from built artifact and manifest content; on a miss run `pnpm --filter @systemfsoftware/stryker-package deploy --prod --offline --config.node-linker=hoisted` into the cache entry; stage each fixture, resolve `catalog:` manifests, run `npm ci` from the committed lock, link the composition into `node_modules/.stryker`, publish atomically with a lease; prune only unleased stale entries on teardown; export cache root, fixture keys and composition root to workers.
  3. Keep the existing key, closure and lock laws; drop the guest base image, nix store path and guest copy from keys and steps. Each run clones a prepared fixture entry into a scoped temp directory; the cache entry is never written after publish.
  4. Configure vitest: spread `sharedConfig` whole (keeps the `@systemfsoftware/source` condition), include `tests/**/*.integration.test.ts` plus the moved law files, enable Istanbul coverage with product-source include and fixture/test excludes, `fileParallelism: false`, `passWithNoTests: false`, generous hook/test timeouts for the enterprise fixtures.
- **Test scenarios:**
  - A fixture's key changes when one fixture file or a catalog value changes; unchanged inputs produce the same key.
  - Every `@systemfsoftware/stryker-*` entry in each committed fixture lock resolves to the committed local file/path provenance rather than the registry (the moved lock-provenance laws).
  - Missing fixture directory fails with a named error naming the directory; missing built composition fails naming the build command; no silent fallback to npm releases.
  - Two concurrent provisioning attempts serialize on the cache lease; teardown never removes a leased entry and removes an unleased stale one.
  - After provisioning, a fixture's `node_modules/.bin/stryker` resolves into the composition, and the composition contains the CLI, runner, checker, Svelte plugin and ignorers, all from the workspace builds.
- **Verification:** `pnpm --filter @systemfsoftware/stryker-integration test` runs the provisioning laws; `pnpm --filter @systemfsoftware/stryker-integration lint && typecheck` pass; a second run reuses the cache without network for fixtures.

### U3. Local CLI runner and in-process trace observation

- **Goal:** Journeys execute the built CLI as scoped host processes and observe its spans without Tempo, while keeping the existing harness stimulus API.
- **Requirements:** R2, R5; KTD4, KTD5; pack: testing, integration-io-runs-in-the-lightest-scoped-engine.md.
- **Dependencies:** U2.
- **Files:**
  - Create: `test/integration/src/harness/stryker-cli-runner.service.ts`, `test/integration/src/harness/run-workspace.ts`, `test/integration/src/harness/workspace-clone.ts`, `test/integration/src/harness/otlp-receiver.ts`, `test/integration/tests/__fixtures__/integration-harness.fixture.ts`, `test/integration/tests/__fixtures__/trace-observation.fixture.ts`
  - Move/rewrite: `test/e2e/tests/__fixtures__/e2e-harness.fixture.ts` → `integration-harness.fixture.ts`, `test/e2e/src/Harness/stryker-cli-runner.service.ts` (replace microsandbox implementation), `harness-layers.ts`, `harness-telemetry.ts`
  - Delete in U5: `test/e2e/src/Harness/microsandbox-*.ts`, `warm-sandbox.handle.ts`, `guest-job.service.ts`, `guest-job.schema.ts`, `test/e2e/tests/__fixtures__/global-setup.ts`, `tempo-endpoint.ts`, `e2e-harness.fixture.ts`
- **Approach:**
  1. Implement the runner over `ChildProcessSpawner`: clone the fixture cache entry into a scoped run workspace, spawn `node <workspace>/node_modules/.bin/stryker <args>` with `extendEnv: true` and harness env (`STRYKER_MODE`, `NO_COLOR`, `OTEL_ENABLED`, `OTEL_SERVICE_NAME`, `OTEL_EXPORTER_OTLP_ENDPOINT`, `TRACEPARENT`, coverage preload in `NODE_OPTIONS` with root paths and directory), collect stdout/stderr, read exit code, map signal exits to a named failure, force-kill with a grace period when the scope closes. Interruptible runs stream stdout, wait until the checkpoint file in the workspace lists the observed mutant ids, then send SIGINT.
  2. `readFile` reads the run workspace directly. `runStrykerGuest` runs git or other argv in the same workspace with the same env/scope rules. No path outside the scoped workspace is written; every fixture run uses a unique workspace directory and ephemeral port.
  3. Trace receiver: start a Node HTTP server on `127.0.0.1:0`, accept `POST /v1/traces` (and discard metrics), decode spans into `SpanRecord`s, and expose trace-spec `Observation` whose `collect(traceId)` waits bounded for the trace's spans to settle and returns `EmptyObservationError` naming the id when none arrive. Replace `TraceObservationLive`'s Tempo source with this layer; on a contract Break write the captured spans JSON and trace id under `test/integration/artifacts/traces/` and annotate the Vitest test with `trace <id>`.
  4. Keep the `StrykerRun`/`StrykerGuest` stimuli, their input/output types and `runStryker`/`runStrykerGuest` helpers so journey bodies remain unchanged.
- **Test scenarios:**
  - A CLI run returns exit code, stdout and stderr; a signal-killed run fails with a named error rather than exit code 1.
  - Closing the Effect scope kills a still-running CLI and its children within the grace period; no process remains.
  - An interruptible run sends SIGINT only after the checkpoint file contains the observed mutant ids; it reports interrupted and exit code 130.
  - Guest commands run in the run workspace and write files `readFile` observes; two concurrent runs use different workspaces and ports and never see each other's reports.
  - A run with `TRACEPARENT` exports spans the receiver returns for that trace id only; an absent trace yields `EmptyObservationError` naming the id; a contract Break dumps spans and trace id under the artifacts directory.
- **Verification:** Harness-layer tests pass, and one journey file runs green with no KVM, container or LGTM.

### U4. Migrate the twelve journeys and dissolve the e2e-core laws

- **Goal:** All twelve E2E journeys run as integration Features in `test/integration` with unchanged assertions and authored oracles, and every law from `test/e2e-core` lives in `test/integration`.
- **Requirements:** R1, R9; KTD1, KTD8.
- **Dependencies:** U3.
- **Files:**
  - Move/rename with assertions preserved: `test/e2e/tests/mutation-run.e2e.test.ts` → `test/integration/tests/mutation-run.integration.test.ts`; `failing-run.e2e.test.ts` → `failing-run.integration.test.ts`; `svelte-app.e2e.test.ts` → `svelte-app.integration.test.ts`; `typescript-checker.e2e.test.ts` → `typescript-checker.integration.test.ts`; `vm-vitest.e2e.test.ts` → `vm-vitest.integration.test.ts`; `vitest-nested-describe.e2e.test.ts` → `vitest-nested-describe.integration.test.ts`; `diff-scoped-plan.e2e.test.ts` → `diff-scoped-plan.integration.test.ts`; `enterprise-composite-checker.e2e.test.ts` → `enterprise-composite-checker.integration.test.ts`; `enterprise-monorepo-sabotage.e2e.test.ts` → `enterprise-monorepo-sabotage.integration.test.ts`; `enterprise-mutation-lifecycle.e2e.test.ts` → `enterprise-mutation-lifecycle.integration.test.ts`; `enterprise-mutator-edge-cases.e2e.test.ts` → `enterprise-mutator-edge-cases.integration.test.ts`; `enterprise-runner-resilience.e2e.test.ts` → `enterprise-runner-resilience.integration.test.ts`
  - Move: `test/e2e/tests/__fixtures__/{annotation-oracle,machine-stream,run-artifacts,run-event-kinds,stryker-trace,typescript-checker}.fixture.ts` → `test/integration/tests/__fixtures__/`
  - Move: `test/e2e-core/src/{annotation.schema,parse-annotations.workflow,match-annotations.workflow,confirm-annotations.workflow,match.schema,closure.schema,placement-closure.workflow,status-closure.workflow,witness-registry,catalog-resolution,catalog-resolution.schema,closure-lock,install-closure.schema,install-closure.workflow,key-material,bake-key.schema,missing-fixtures.workflow,prune-stale-entries.workflow}.ts` → `test/integration/src/core/` (or `src/fixtures/` for fixture workflows); move `test/e2e-core/src/__tests__/*.property.test.ts` → `test/integration/src/__tests__/`; move `test/e2e-core/tests/*.{test.ts}` and `test/e2e-core/tests/__fixtures__/**` → `test/integration/tests/`
  - Delete: `test/e2e-core/src/covering-test-files.workflow.ts`, `test/e2e-core/src/__tests__/covering-test-files.workflow.property.test.ts` (no consumer remains in the repository); `test/e2e/scripts/seed-status-fault.ts` is removed with `test/e2e` in U5
  - Modify: `test/integration/tests/status-closure.integration.test.ts` (journey paths), `test/integration/src/core/witness-registry.ts` (new paths), `test/integration/oxlint.config.ts` (journey import ban names current contract packages; no implementation packages)
- **Approach:**
  1. Mechanical move: update relative imports and fixture URLs to `test/integration/testResources/...`; keep every Gherkin step, oracle literal and `@stryker-expect` annotation byte-identical.
  2. Point the witness registry at `test/integration/tests/<name>.integration.test.ts` and keep the closure gate proving every mutant status has a witness and every journey file resolves.
  3. Move the oracle/annotation core and its property laws intact; the analyzer-differential, placement and concurrency-checker suites keep their fixture data and test names. Delete dead covering-test-files code with the reason that no consumer remains in the repository.
  4. Keep the lint rule that journey files decode product output through contracts, never implementation packages. Remove `test/e2e/scripts/seed-status-fault.ts` with `test/e2e` in U5.
- **Test scenarios:**
  - Each of the twelve Features passes against the host harness with its authored annotations and oracle tallies; `mutation-run` asserts the calc verdict counts, failing-run the typed error, resilience interrupt/checkpoint, lifecycle the trace contract and annotated counts.
  - The status-closure Feature reports every status witnessed, no duplicate witness, and a missing journey path fails the closure check.
  - The annotation parser/matcher/confirmation, placement, analyzer differential, concurrency-checker and fixture-install laws pass under their new paths with their original test names.
  - The journey import lint refuses a journey importing a Stryker implementation package and accepts the contract packages.
- **Verification:** `pnpm --filter @systemfsoftware/stryker-integration test` is green end to end; the coverage report includes the CLI entry and worker source files with hits.

### U5. Remove the microVM lane and its wiring

- **Goal:** No microVM lane, LGTM stack, e2e workflow, task or dependency remains in the repository.
- **Requirements:** R7, R8; KD1.
- **Dependencies:** U4.
- **Files:**
  - Delete: `test/e2e/**` (remaining harness, lgtm, scripts, package/config/runbooks), `test/e2e-core/**` (remaining package files, `stryker.config.ts`, configs, `src/mod.ts` barrel remnants), `.github/workflows/e2e.yml`, `process-compose.yaml`
  - Modify: `package.json` (remove `test:e2e`, `lgtm:up`, `lgtm:down`), `turbo.json` (remove `test:e2e` task), `pnpm-workspace.yaml` (remove `@systemfsoftware/effect-microsandbox` and `microsandbox` catalog entries; keep `@systemfsoftware/effect-readiness` only if another package uses it), `.gitignore` (remove `e2e-telemetry/` entries), `nix/flake.nix` (remove `process-compose` from the dev shell if unused elsewhere), `pnpm-lock.yaml` (regenerated by `pnpm install`)
  - Modify: `AGENTS.md`, `REVIEW.md`, `CODING_STANDARDS.md`, `test/AGENTS.md` (remove e2e lane rows, commands and OBS trace-artifact wording; point to the integration suite; rewrite the AGENTS.md CI paragraph so the journeys run in `check` through `pnpm test` and only a lane needing KVM, a collector or a released CLI stays out)
- **Approach:**
  1. Delete only after U4's full suite is green on the host harness.
  2. Remove each substrate dependency and script that has no remaining consumer; check every catalog entry's remaining importers before removing it. Keep `nix/stryker.nix` and the flake package: they are product packaging, not test substrate. Rewrite the AGENTS.md CI paragraph: the integration journeys run inside `check` through `pnpm test`; only a lane needing KVM, a collector or a released CLI stays out of `check`.
  3. Update live documentation and standards in the same change so no paragraph still promises `pnpm lgtm:up`, `pnpm test:e2e`, `e2e-telemetry-*` artifacts or microVM diagnosis. Historical `docs/plans` and `docs/solutions` stay as written.
- **Test expectation:** none -- deletion and wiring; the repository gates and grep prove absence and the integration suite proves behavior.
- **Verification:** `git grep -nI -e 'effect-microsandbox' -e 'microsandbox' -e 'test:e2e' -e 'lgtm:up' -e 'e2e-telemetry' -e 'e2e-core' -- ':!docs/plans' ':!docs/solutions' ':!repos' ':!pnpm-lock.yaml'` returns nothing; `test/e2e` and `test/e2e-core` do not exist; `pnpm install --frozen-lockfile` succeeds; `pnpm check:ci`'s required check is green on the PR.

### U6. Documentation and solution record

- **Goal:** Contributors can run the integration suite, read its coverage, and diagnose a failing journey without the retired lane.
- **Requirements:** R10.
- **Dependencies:** U5.
- **Files:**
  - Create: `test/integration/README.md` (running the suite, viewing coverage, fixture cache and `fixtures:lock`, trace dumps and diagnosis), `docs/solutions/tooling-decisions/host-process-integration-tests-with-istanbul-child-coverage.md` (title, module, tags, problem_type frontmatter)
  - Modify: `AGENTS.md` (Layout row for `test/integration`, Commands for the integration suite and coverage, CI paragraph), `REVIEW.md` (replace the exported-trace/Tempo diagnostic rule with the local integration diagnostics rule — the captured spans and trace dump), `CODING_STANDARDS.md` (keep the e2e oracle-attribution rule, restated for the integration oracle where the atom names change; no trace-diagnostic rule lives here), `test/integration/AGENTS.md`
- **Approach:** Document only what the implementation established: commands that exist (`pnpm --filter @systemfsoftware/stryker-integration test`, coverage report location, fixture lock command), where trace dumps land, and the rule that a broken journey is diagnosed from its failing assertion, stdout/stderr, report and dumped spans. The solution record states the defect class it solves (a CLI and its worker processes run outside the Vitest worker, so in-process coverage misses them), the preload + exit-writer + setup-merge mechanism, and the verification rule (coverage keys under `packages/*/src` with child-process hits).
- **Test expectation:** none -- documentation; checked by `pnpm format:check` and `pnpm lint:conventions`.
- **Verification:** docs render, links resolve, and no private-repository name, path or link enters the public repo.

---

## Verification Contract

| Check                                   | Command                                                                                                                                                                                                                                        | Applies to |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| Coverage toolchain laws                 | `pnpm --filter @systemfsoftware/stryker-process-coverage test`                                                                                                                                                                                 | U1         |
| Integration suite (all journeys + laws) | `pnpm --filter @systemfsoftware/stryker-integration test`                                                                                                                                                                                      | U2–U4      |
| Integration package gates               | `pnpm --filter @systemfsoftware/stryker-integration lint && pnpm --filter @systemfsoftware/stryker-integration typecheck`                                                                                                                      | U2–U4      |
| Coverage attribution                    | Read `test/integration/coverage/coverage-final.json` after the suite: keys include `packages/stryker-js/src/...` and a worker package's `src/...`, no `dist/` keys, child-executed statements hit                                              | U1, U4     |
| Full suite, no cache                    | `pnpm exec turbo run test --filter @systemfsoftware/stryker-integration --force`                                                                                                                                                               | U4–U5      |
| Fixture lock regeneration               | `pnpm --filter @systemfsoftware/stryker-integration fixtures:lock` leaves the committed locks unchanged                                                                                                                                        | U2, U4     |
| Substrate absence                       | `git grep -nI -e 'effect-microsandbox' -e 'microsandbox' -e 'test:e2e' -e 'lgtm:up' -e 'e2e-telemetry' -e 'e2e-core' -- ':!docs/plans' ':!docs/solutions' ':!repos' ':!pnpm-lock.yaml'` returns nothing; `test/e2e` and `test/e2e-core` absent | U5         |
| Repository gate                         | `pnpm check:ci` on the PR, `pnpm check:full` in CI on main; required `check` status green                                                                                                                                                      | all        |
| Format and conventions                  | `pnpm format:check && pnpm lint:conventions`                                                                                                                                                                                                   | U5–U6      |

---

## Definition of Done

- All twelve journeys and every moved e2e-core law pass inside `pnpm test` / `check:ci` on a host with no `/dev/kvm`, no container runtime, no nix and no Grafana/Tempo/LGTM stack.
- The coverage report from the integration suite attributes CLI and worker execution to `packages/*/src` files, never to `dist/`, and the child-process merge is proven by hits from a process outside the Vitest worker.
- The authored `@stryker-expect` annotations and oracle literals are unchanged; the status-witness closure names the new journey paths and passes.
- `test/e2e`, `test/e2e-core`, `.github/workflows/e2e.yml`, `process-compose.yaml`, the `test:e2e` task and `lgtm:*` scripts, and the microVM-only dependencies are gone; live docs and standards describe the integration suite only.
- `AGENTS.md`, `REVIEW.md`, `CODING_STANDARDS.md`, `test/integration/AGENTS.md` and its README are updated, and the `docs/solutions/tooling-decisions/` record is added in the same PR.
- The required `check` status is green on the PR head after the final edit; no experimental loader branch, scratch script, backup fixture tree or shim remains in the diff; cleanup of temporary scripts and cache experiments is complete.
