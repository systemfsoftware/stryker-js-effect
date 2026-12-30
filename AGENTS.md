# stryker-js-effect

An Effect-based fork of StrykerJS: mutation testing for TypeScript, shipped as a command and as libraries. The `stryker` command our own repositories run is the flake's `stryker` package, built by Nix with its own Node; the `@systemfsoftware/stryker-*` npm packages are for projects that install them. Every mutant verdict this tool prints is a claim a consumer acts on, so a wrong verdict is the worst defect this repository can ship.

`AGENTS.md` is the canonical instruction file; `CLAUDE.md` includes it, `subtrees.toml` and `repos/constitution/WORKING.md`. Subtrees add their own `AGENTS.md` (`packages/`, `packages/frameworks/`, `packages/ignorers/`, `packages/toolchain/`, `test/`); the nearest one to a file applies on top of this one.

- `repos/constitution/CODING_STANDARDS.md` holds the org-wide coding standards (impossible states first, then code shape and proof); read it before you plan or write a change.
- `CODING_STANDARDS.md` (with `packages/ignorers/CODING_STANDARDS.md` for its subtree) holds the defect classes code here must avoid. Read it before writing or reviewing code, and update it in the same change when a fix establishes or retires a rule.
- `REVIEW.md` holds how review behaves here: severities and the evidence a finding needs. Read it before reviewing.

## Layout

| Path                                               | What it holds                                                                                          |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `apps/stryker-js`                                  | The engine and the `stryker` CLI: plan, run, gate, merge, audit                                        |
| `apps/stryker-package`                             | What the flake's `stryker` package installs: the CLI and its plugins, deployed together                |
| `packages/stryker-js-instrumenter`                 | Parsing, mutators and mutant placement                                                                 |
| `packages/stryker-js-vitest-runner`                | The Vitest test runner plugin (worker process)                                                         |
| `packages/stryker-js-typescript-checker`           | The TypeScript checker plugin (worker process)                                                         |
| `packages/stryker-js-cli-contract`                 | The machine stream, span taxonomy and CLI wire contract consumers decode                               |
| `packages/stryker-js-plugin-interface`, `-runtime` | What a plugin implements, and the runtime that hosts it                                                |
| `packages/stryker-js-html-reporter`                | The HTML report                                                                                        |
| `packages/frameworks/*`, `packages/ignorers/*`     | Framework format plugins (Angular, Svelte) and ignorers that drop equivalent mutants                   |
| `packages/toolchain/*`                             | Shared tsdown, vitest, oxlint and Stryker presets                                                      |
| `test/integration`                                 | The integration suite: the shipped `stryker` package run on the host against fixtures                  |
| `repos/`                                           | Vendored reference subtrees (`subtrees.toml`); read them for upstream source, never edit or build them |
| `docs/plans`, `docs/solutions`                     | Plans (point-in-time records and decisions), solved problems                                           |

## Commands

The dev shell (`nix develop`, or direnv) provides Node, pnpm, dprint, gritlint and Deno at the pinned versions.

```bash
pnpm install --frozen-lockfile
pnpm check:ci        # local gate before opening a pull request: format, conventions, then build, api:check, lint, typecheck and test of what changed since origin/main
pnpm check:full      # the same over every package, as the merge queue and main run
pnpm exec turbo run test --filter <package>   # one package's suite, after building what it depends on
pnpm --filter <package> api:update            # regenerate etc/*.api.md after a change to a published surface
pnpm format          # dprint fmt
pnpm exec turbo run test --filter @systemfsoftware/stryker-integration   # the shipped CLI against fixtures; see test/integration/README.md
```

A check that fails prints what failed and the command that reproduces it locally; run that command before changing anything. Everything above runs inside the dev shell.

## Boundaries

| Surface  | Target                                                                     | Rule                                                                                                                     |
| -------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Dogfood  | The `@systemfsoftware/stryker-*` devDependencies the mutation runs install | Caret ranges on released npm versions, never `workspace:^`: those runs test the released CLI; a release moves the ranges |
| Release  | Versions, changelogs and publishing                                        | The release workflow opens a pull request; it is reviewed and merged like any other, and the merge publishes             |
| Editable | Workspace source, tests, fixtures, workflows, documentation                | Edit freely; see "CI" below before changing a workflow                                                                   |

## Locked surfaces

- `subtrees.toml`, `repos/**`: code vendored from other repositories; a subtree update moves it
- `commitlint.config.ts`: judges commit messages
- Credentials, and `minimumReleaseAgeExclude` in `pnpm-workspace.yaml`: protect what gets installed and published

A change to anything listed here is denied by default, and no approval is coming. If your work seems to need one, do not edit it, open a pull request for it, ask for it or wait. Finish everything else, then report `denied: <path>` with the change it would have needed. That part is then closed, not pending: name no approver and leave no step for after it changes. Only a task that asks for that change by name lifts this; make that change on its own.

This repository is public. Nothing from a private repository enters it: no private repository, package or product name, host, path, person, private link or issue id, in files, commit messages or PR text (pack: public-repository).

## Process

- Work follows the compound-engineering loop: brainstorm, plan, work, simplify, review, compound. The repository enrolls every systemfsoftware compound pack in `.compound-engineering/config.yaml`; planning and review cite a pack rule as `(pack: <id>, <file>)`.
- A plan lives in `docs/plans/<yyyy-mm-dd-hhmm>-<type>-<slug>-plan.md`. A plan from an earlier change stays as written.
- A solved problem worth knowing next time becomes a `docs/solutions/<category>/<slug>.md` record with `title`, `module`, `tags` and `problem_type` frontmatter, in the same change as its fix. Categories: `architecture-patterns`, `best-practices`, `build-errors`, `performance-issues`, `runtime-errors`, `security-issues`, `test-failures`, `tooling-decisions`, `workflow-issues`.
- A change to a publishable package carries a change intent in `.changeset/` (`pnpm change`); a break bumps `major`, or `minor` while the package is `0.x`. Never hand-edit versions, `CHANGELOG.md` or `.changeset/ledger.yaml`; the release workflow owns them.
- A pull request title is a conventional commit typed by intent, with the narrowest useful scope.
- Diagnose an integration or mutation failure from its exported traces, never by adding print statements or retrying until it passes: a broken trace contract writes the captured spans under `test/integration/artifacts/traces/`. `test/integration/README.md` has the runbook.
- A failure whose cause lies in a library this repository depends on from systemfsoftware (effect-gherkin-spec, trace-spec, the vitest, tsdown and oxlint presets, effect-cell-types) is fixed in that library's repository, not worked around here.

## CI

- `ci.yml` calls the organization's shared CI workflow; its `checks / check` job runs `pnpm check:full` on a Mergify queue draft (`mergify/merge-queue/*`) and on a push to main, and is the required status check. A pull request head runs no checks: review alone admits a pull request to the queue, whose draft must pass `check` before merge. Renaming or splitting that job renames the required check in the same change.
- `check:full` ends with `pnpm check:nix`, which builds the flake's `stryker` and runs it on a small project: a change that breaks the command our repositories run cannot merge.
- The integration suite runs inside `check` as its package's `test` script. The mutation lane runs in its own workflow and never inside `check`: it needs a released CLI that `check` does not have.
- What a CI job may check follows the ci-workflows pack.
