# test

Standalone test workspaces, outside the published packages: `test/integration`, which runs the shipped `stryker` package on the host against committed fixtures.

## Rules

- **Host processes only.** No container, virtual machine or trace collector is needed to run a suite here, so `pnpm test`, `pnpm check:ci` and `pnpm check:full` include it.
- **Expectations are authored.** Every mutant a run reports matches exactly one `@stryker-expect` annotation in the fixture under test. An unmatched mutant, an unclaimed annotation or a double claim at one scope fails the run. No expected value is recorded from a run. The parser, matcher, closure and confirmation laws in `test/integration/src/core` enforce this.
- **Journeys import no Stryker implementation.** They decode the CLI through the contract packages. `pnpm lint:depcruise` enforces this with `integration-reaches-no-stryker-implementation`; the files that test an implementation directly are named in that rule. A fixture input under `testResources/` may import the published contract, since a plugin cannot exist without it.
- **No print statements under `tests/`.** `test/integration/README.md` says how to diagnose a failure.
- **The fixture cache is keyed per fixture.** Editing one fixture reinstalls that fixture alone. The key and pruning laws in `test/integration/src` enforce this.

Self-mutation lanes stay outside this folder.
