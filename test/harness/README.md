# Integration test harness

`@systemfsoftware/stryker-test-harness` holds the machinery shared by the host-process integration journeys:

- fixture composition, installation, the content-addressed fixture cache, and once-per-bake Istanbul instrumentation of the product bundles
- the CLI process runner that gives each run its own coverage directory, loads the coverage preload from `@systemfsoftware/stryker-process-coverage` to write each child process's coverage file on exit, and merges the directory into Vitest's map after the run
- the in-process OTLP receiver and trace observation layer
- shared journey fixtures for annotations, machine streams, run artifacts and TypeScript checker runs

The package exports its fixtures from the root entry and exposes the Vitest global setup at `@systemfsoftware/stryker-test-harness/global-setup`.

Regenerate the fixture locks under `test/fixtures` with:

```bash
pnpm --filter @systemfsoftware/stryker-test-harness fixtures:lock
```
