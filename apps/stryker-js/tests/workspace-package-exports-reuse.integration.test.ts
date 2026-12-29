import { NodeServices } from '@effect/platform-node'
import { Gherkin, Given, it, makeFeature, Then, When } from '@systemfsoftware/effect-gherkin-spec'
import * as Effect from 'effect/Effect'
import type * as Scope from 'effect/Scope'

import {
  type BakedWorkspaceKey,
  countsOf,
  makeWorkspaceProject,
  readBakedWorkspaceFirst,
  REQUIRE_EDIT,
  type RunOutcome,
  type RunPair,
  RUNTIME_EDIT,
  type Services,
  spawnRun,
  UNRELATED_EDIT,
  WORKSPACE_BAKED_KEYS,
  type WorkspaceVariantKey,
  writeWorkspaceFile,
} from './__fixtures__/workspace-package-exports-reuse.fixture.js'

const writeFile = (root: string, relative: string, content: string) => writeWorkspaceFile({ root, relative, content })

const isBakedWorkspaceKey = (key: WorkspaceVariantKey): key is BakedWorkspaceKey =>
  WORKSPACE_BAKED_KEYS.some((baked) => baked === key)

const firstWorkspaceOf = (
  key: WorkspaceVariantKey,
): Effect.Effect<
  { readonly root: string; readonly first: RunOutcome | undefined },
  never,
  Services | Scope.Scope
> =>
  isBakedWorkspaceKey(key)
    ? readBakedWorkspaceFirst(key).pipe(
      Effect.map(({ root, first }) => ({ root, first })),
    )
    : Effect.map(makeWorkspaceProject(key), (root) => ({ root, first: undefined }))

const Feature = makeFeature({ it })

const runTwiceAround = (
  root: string,
  edit: { readonly file: string; readonly content: string },
  first: RunOutcome | undefined,
): Effect.Effect<RunPair, never, Services> =>
  Effect.gen(function*() {
    if (first !== undefined) {
      yield* writeFile(root, edit.file, edit.content)
      return { first, second: yield* spawnRun(root) }
    }
    const firstLive = yield* spawnRun(root)
    yield* writeFile(root, edit.file, edit.content)
    const secondLive = yield* spawnRun(root)
    return { first: firstLive, second: secondLive }
  })

Feature('Reusing verdicts for tests that import a linked workspace package', { timeout: 600_000 })
  .withLayer(NodeServices.layer)
  .live('the built stryker binary runs a project twice around an edit')
  .body(({ scenario, scenarioOutline }) => {
    scenarioOutline(
      'A linked package whose exports use <shape> keeps every verdict on <runner> across an edit no test reaches',
      [
        {
          runner: 'a runner that reports the modules each test loaded',
          shape: 'a flat string root',
          variant: 'module-flat',
        },
        {
          runner: 'a runner that reports the modules each test loaded',
          shape: 'nested conditions with types first',
          variant: 'module-types-first',
        },
        {
          runner: 'a runner that reports the modules each test loaded',
          shape: 'an array fallback',
          variant: 'module-array',
        },
        {
          runner: 'a runner that reports the modules each test loaded',
          shape: 'a top-level array',
          variant: 'module-top-array',
        },
        {
          runner: 'a runner that reports the modules each test loaded',
          shape: 'a null subpath beside the root',
          variant: 'module-null-subpath',
        },
        {
          runner: 'a runner that reports no loaded modules',
          shape: 'flat conditions with types first',
          variant: 'closure-flat-types',
        },
        {
          runner: 'a runner that reports no loaded modules',
          shape: 'root conditions without a "." key',
          variant: 'closure-bare',
        },
      ] as const,
      (row) =>
        Gherkin.Do.pipe(
          Given(`a project whose test imports a linked package with ${row.shape} in its exports`)(
            'root',
            () => firstWorkspaceOf(row.variant),
          ),
          When('the binary runs the project, a file no test imports changes, and it runs again')(
            'runs',
            (s) => runTwiceAround(s.root.root, UNRELATED_EDIT, s.root.first),
          ),
          Then('both runs exit 0 and the second reuses every verdict the first one tested')((s, expect) => {
            const firstRan = countsOf(s.runs.first.reuse).ran
            return expect({
              firstExitCode: s.runs.first.exitCode,
              firstTestedMutants: firstRan > 0,
              secondExitCode: s.runs.second.exitCode,
              second: countsOf(s.runs.second.reuse),
            }).toEqual({
              firstExitCode: 0,
              firstTestedMutants: true,
              secondExitCode: 0,
              second: { reused: firstRan, ran: 0, refusedFor: [] },
            })
          }),
        ),
    )

    scenarioOutline(
      'A linked package whose types come first still re-tests its importers on <runner> when only its runtime file changes',
      [
        {
          runner: 'a runner that reports the modules each test loaded',
          shape: 'nested conditions',
          variant: 'module-types-first',
        },
        {
          runner: 'a runner that reports no loaded modules',
          shape: 'nested conditions',
          variant: 'closure-types-first',
        },
        {
          runner: 'a runner that reports no loaded modules',
          shape: 'flat conditions',
          variant: 'closure-flat-types',
        },
        {
          runner: 'a runner that reports no loaded modules',
          shape: 'root conditions without a "." key',
          variant: 'closure-bare',
        },
      ] as const,
      (row) =>
        Gherkin.Do.pipe(
          Given(
            `a project whose test imports a linked package that lists its types before its runtime file in ${row.shape}`,
          )(
            'root',
            () => firstWorkspaceOf(row.variant),
          ),
          When('the binary runs the project, only the package runtime file changes, and it runs again')(
            'runs',
            (s) => runTwiceAround(s.root.root, RUNTIME_EDIT, s.root.first),
          ),
          Then('both runs exit 0 and the second tests again every mutant the first one tested')((s, expect) => {
            const firstRan = countsOf(s.runs.first.reuse).ran
            return expect({
              firstExitCode: s.runs.first.exitCode,
              firstTestedMutants: firstRan > 0,
              secondExitCode: s.runs.second.exitCode,
              second: countsOf(s.runs.second.reuse),
            }).toEqual({
              firstExitCode: 0,
              firstTestedMutants: true,
              secondExitCode: 0,
              second: { reused: 0, ran: firstRan, refusedFor: ['closureChanged'] },
            })
          }),
        ),
    )

    scenario(
      'A linked package with import and require branches still re-tests its CommonJS importer on a runner that reports no loaded modules when only its require file changes',
      Gherkin.Do.pipe(
        Given('a project whose test requires a linked package that lists an import branch before a require branch')(
          'root',
          () =>
            Effect.map(
              makeWorkspaceProject('closure-dual-cjs'),
              (root): { root: string; first: RunOutcome | undefined } => ({
                root,
                first: undefined,
              }),
            ),
        ),
        When('the binary runs the project, only the package require file changes, and it runs again')(
          'runs',
          (s) => runTwiceAround(s.root.root, REQUIRE_EDIT, s.root.first),
        ),
        Then('both runs exit 0 and the second tests again every mutant the first one tested')((s, expect) => {
          const firstRan = countsOf(s.runs.first.reuse).ran
          return expect({
            firstExitCode: s.runs.first.exitCode,
            firstTestedMutants: firstRan > 0,
            secondExitCode: s.runs.second.exitCode,
            second: countsOf(s.runs.second.reuse),
          }).toEqual({
            firstExitCode: 0,
            firstTestedMutants: true,
            secondExitCode: 0,
            second: { reused: 0, ran: firstRan, refusedFor: ['closureChanged'] },
          })
        }),
      ),
    )
  })
