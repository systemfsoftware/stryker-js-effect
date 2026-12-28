# Integration tests

Host-process integration suite for the shipped `stryker` CLI and its plugins. It runs the built workspace composition (`@systemfsoftware/stryker-package`) directly on the host.

## Running

```bash
pnpm --filter @systemfsoftware/stryker-integration test
pnpm --filter @systemfsoftware/stryker-integration lint
pnpm --filter @systemfsoftware/stryker-integration typecheck
```

The suite runs with the Istanbul coverage provider. The CLI and every worker process it spawns load the `@systemfsoftware/stryker-process-coverage` preload through `NODE_OPTIONS`; the setup file merges their coverage files into Vitest's map after each test file. The report is written to `test/integration/coverage/coverage-final.json` and its keys are workspace source files under `packages/*/src`.

The package is part of `test/*`, so `pnpm test`, `pnpm check:ci` and `pnpm check:full` include it. Turbo builds the composed workspace packages before the suite runs. The package's `test` script then checks that the merged report retains product source keys with child-process hits for the CLI and a worker, and contains no built bundle keys.

## Fixtures

Global setup composes the workspace with `pnpm --filter @systemfsoftware/stryker-package deploy`, installs each fixture from its committed `package-lock.json`, links the composition into the fixture workspace, and caches entries by content digest under `node_modules/.cache/stryker-integration`. Each test run clones its fixture into a fresh scoped temporary workspace, so runs never share reports, checkpoints or state.

After changing a fixture's dependencies or the workspace catalog, regenerate the committed locks:

```bash
pnpm --filter @systemfsoftware/stryker-integration fixtures:lock
```

## Diagnosing a failure

Each CLI run owns its trace id through `TRACEPARENT`. The in-test OTLP receiver captures the run's spans on an ephemeral loopback port and annotates the test with `trace <id>`. A broken trace contract writes the captured spans under `test/integration/artifacts/traces/` (gitignored) and names the trace id and broken conjunct in the failure.

Diagnose a failure from its failing assertion, the CLI's stdout/stderr, the report or checkpoint files read from the run workspace, and the captured spans or trace dump. Never diagnose by adding print statements or retrying until it passes.
