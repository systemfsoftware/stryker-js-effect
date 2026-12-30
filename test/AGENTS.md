# test

Standalone test workspaces, outside the published packages. `test/integration` runs the shipped `stryker` package on the host against committed fixtures. `test/oracle` holds the pure laws that judge a run, `test/harness` the fixture cache and the CLI runner, `test/process-coverage` the preload that measures the coverage of spawned processes, and `test/fixtures` the sample apps.

## Rules

- **Host processes only.** No container or virtual machine is needed to run a suite here, so `pnpm test`, `pnpm check:ci` and `pnpm check:full` include it.
- **Expectations are authored.** Every mutant a run reports matches exactly one `@stryker-expect` annotation in the fixture under test. An unmatched mutant, an unclaimed annotation or a double claim at one scope fails the run. No expected value is recorded from a run. The parser, matcher, closure and confirmation laws in `test/oracle/src` enforce this.
- **Journeys import no Stryker implementation.** They decode the CLI through the contract packages. Fallow's `test-integration` boundary admits only the contract packages, the test harness and the vitest config, and a test of an implementation lives in `test/oracle/tests`. A fixture input under `test/fixtures/` may import the published contract, since a plugin cannot exist without it.
- **No print statements under `tests/`.** `test/integration/README.md` says how to diagnose a failure.
- **The fixture cache is keyed per fixture.** Editing one fixture reinstalls that fixture alone. The key and pruning laws in `test/oracle/src` enforce this.

Self-mutation lanes stay outside this folder.
