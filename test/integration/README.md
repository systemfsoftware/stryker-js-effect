# Integration tests

Host-process integration suite for the shipped `stryker` CLI and its plugins. It runs the built workspace composition (`@systemfsoftware/stryker-package`) directly on the host.

The test tree is split by responsibility:

- `test/integration` (`@systemfsoftware/stryker-integration`): the twelve Gherkin journeys and their Vitest/Istanbul configuration.
- `test/harness` (`@systemfsoftware/stryker-test-harness`): fixture composition and caching, the CLI process runner, the in-process OTLP receiver and shared journey fixtures.
- `test/oracle` (`@systemfsoftware/stryker-oracle`): the pure laws and implementation-level oracle tests.
- `test/process-coverage` (`@systemfsoftware/stryker-process-coverage`): the child-process Istanbul preload, coverage merge setup, and the once-per-bake product bundle instrumentation.
- `test/fixtures` (`@systemfsoftware/stryker-fixtures`): sample apps that Stryker runs against.

## Running

```bash
pnpm --filter @systemfsoftware/stryker-integration test
pnpm --filter @systemfsoftware/stryker-integration lint
pnpm --filter @systemfsoftware/stryker-integration typecheck
pnpm --filter @systemfsoftware/stryker-oracle test
```

The suite runs with the Istanbul coverage provider. During global setup the harness instruments the composed product bundles once, in place, before the composition is marked ready; the composition cache key includes the instrumenter version and coverage options. The CLI and every worker process it spawns load the `@systemfsoftware/stryker-process-coverage` preload through `NODE_OPTIONS` only to write the process's coverage map on exit. Each run owns its coverage directory, and the harness merges it into Vitest's map once the run's processes have exited, so test files can run in parallel. The report is written to `test/integration/coverage/coverage-final.json` and its keys are workspace source files under `packages/*/src`.

The package is part of `test/*`, so `pnpm test`, `pnpm check:ci` and `pnpm check:full` include it. Turbo builds the composed workspace packages before the suite runs. The package's `test` script then checks that the merged report retains product source keys with child-process hits for the CLI and a worker, and contains no built bundle keys.

## Fixtures

The Vitest global setup in `@systemfsoftware/stryker-test-harness/global-setup` composes the workspace with `pnpm --filter @systemfsoftware/stryker-package deploy`, instruments the composed product bundles in place, installs each fixture from its committed `package-lock.json` under `test/fixtures`, links the composition into the fixture workspace, and caches entries by content digest under `test/harness/node_modules/.cache/stryker-integration`. Each test run clones its fixture into a fresh scoped temporary workspace, so runs never share reports, checkpoints or state.

After changing a fixture's dependencies or the workspace catalog, regenerate the committed locks:

```bash
pnpm --filter @systemfsoftware/stryker-test-harness fixtures:lock
```

## Diagnosing a failure

Each CLI run owns its trace id through `TRACEPARENT`. The in-test OTLP receiver in `@systemfsoftware/stryker-test-harness` captures the run's spans on an ephemeral loopback port and annotates the test with `trace <id>`. A broken trace contract fails with the trace id and the broken conjunct.

Diagnose a failure from its failing assertion, the CLI's stdout/stderr, the report or checkpoint files read from the run workspace, and the captured spans. Never diagnose by adding print statements or retrying until it passes.
