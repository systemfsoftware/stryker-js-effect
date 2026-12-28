# Integration test harness

`@systemfsoftware/stryker-test-harness` holds the machinery shared by the host-process integration journeys:

- fixture composition, installation and the content-addressed fixture cache
- the CLI process runner that loads the Istanbul child-process coverage preload from `@systemfsoftware/stryker-process-coverage`
- the in-process OTLP receiver and trace observation layer
- shared journey fixtures for annotations, machine streams, run artifacts and TypeScript checker runs

The package exports its fixtures from the root entry and exposes the Vitest global setup at `@systemfsoftware/stryker-test-harness/global-setup`.

Regenerate the fixture locks under `test/fixtures` with:

```bash
pnpm --filter @systemfsoftware/stryker-test-harness fixtures:lock
```
