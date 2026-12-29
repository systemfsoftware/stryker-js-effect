import { Gherkin, Given, it, makeFeature, Then } from '@systemfsoftware/effect-gherkin-spec'
import { RunEvent } from '@systemfsoftware/stryker-js-cli-contract'
import { type Options } from '@systemfsoftware/stryker-js-plugin-interface'
import * as Effect from 'effect/Effect'
import * as FileSystem from 'effect/FileSystem'
import * as Layer from 'effect/Layer'
import * as Option from 'effect/Option'
import * as Path from 'effect/Path'
import type { PlatformError } from 'effect/PlatformError'
import * as S from 'effect/Schema'

import type { PreparedRunError } from './__fixtures__/fixture-store.js'
import {
  asWrittenByAnotherEngine,
  asWrittenUnderOlderLayout,
  type BakedIncrementalKey,
  capturingLogger,
  costedMutantsOf,
  coveringFilesOfMutant,
  filePorts,
  ignoredReasonsOf,
  INCREMENTAL_BAKED_KEYS,
  incrementalOptionsOf,
  type IncrementalVariantKey,
  incrementalVmOptionsOf,
  killerNamesIn,
  lineCountOf,
  liveIncrementalFirstRun,
  type LogEntry,
  mutantIdsInReport,
  NEW_TEST_MEASURED,
  newTestOutcomeOf,
  type PreparedRunObservation,
  readBakedIncrementalFirstRun,
  type RecordedMutant,
  removeFixture,
  type ReuseVariation,
  runIncrementalProject,
  type RunObservation,
  SOURCE,
  staticIdsOf,
  statusesOf,
  statusMapOf,
  VM_ADDING_TEST,
  VM_LEFT_HELPER_SOURCE,
  VM_OTHER_TEST,
  VM_REACH_LEFT_HELPER_SOURCE,
  VM_UNREACHED_SOURCE,
  VM_WIRE_PLUGIN_SOURCE,
  VM_WIRE_UNRELATED_SOURCE,
  writeFixture,
  ZERO_REFUSALS,
} from './__fixtures__/incremental-reuse.fixture.js'
import { type ReusableReport, reusableReportOf } from './__fixtures__/reusable-report.schema.js'

const Feature = makeFeature({ it })

interface FirstSecond {
  readonly first: PreparedRunObservation
  readonly second: RunObservation
}

interface FirstAfter {
  readonly first: PreparedRunObservation
  readonly after: RunObservation
}

interface FirstAfterAddedTest {
  readonly first: PreparedRunObservation
  readonly afterAddedTest: RunObservation
}

interface FirstAfterUnrelated {
  readonly first: PreparedRunObservation
  readonly afterUnrelatedEdit: RunObservation
}

interface FirstAfterReaching extends FirstAfterUnrelated {
  readonly afterReachingEdit: RunObservation
}

const coveringFilesOf = (report: ReusableReport, mutantId: string) => coveringFilesOfMutant({ report, mutantId })

const killerNamesOf = (text: string, mutantIds: ReadonlySet<string>) => killerNamesIn({ text, mutantIds })

const mutantIdsInOf = (report: ReusableReport, file: string) => mutantIdsInReport({ report, file })

const optionsOf = (root: string, extras?: Partial<Options.PartialStrykerOptions>) =>
  incrementalOptionsOf({ root, extras })

const vmOptionsOf = (root: string, extras?: Partial<Options.PartialStrykerOptions>) =>
  incrementalVmOptionsOf({ root, extras })

const runOnce = (root: string, options: Options.PartialStrykerOptions) => runIncrementalProject({ root, options })

const incrementalTextOf = (
  observation: RunObservation | PreparedRunObservation,
  what: string,
): string =>
  typeof observation.incrementalText === 'string'
    ? observation.incrementalText
    : Option.getOrThrowWith(
      observation.incrementalText,
      () => new Error(`the ${what} run produced no incremental report`),
    )

const isBakedIncrementalKey = (key: IncrementalVariantKey): key is BakedIncrementalKey =>
  INCREMENTAL_BAKED_KEYS.some((baked) => baked === key)

const withFirstRun = <A>(
  key: IncrementalVariantKey,
  use: (
    root: string,
    first: PreparedRunObservation,
  ) => Effect.Effect<A, PlatformError, FileSystem.FileSystem | Path.Path>,
): Effect.Effect<A, PreparedRunError | PlatformError, never> =>
  Effect.gen(function*() {
    const firstRun = isBakedIncrementalKey(key)
      ? readBakedIncrementalFirstRun(key)
      : liveIncrementalFirstRun(key)
    const { root, first } = yield* firstRun
    return yield* use(root, first).pipe(Effect.ensuring(removeFixture(root)))
  }).pipe(Effect.provide(filePorts))

Feature('Content-keyed reuse across incremental reports')
  .withLayer(Layer.empty)
  .live('the scenarios drive the real engine over the host filesystem, so report I/O is the real one')
  .body(({ scenario }) => {
    scenario(
      'A second run with no change reuses every verdict and reports zero refusals',
      Gherkin.Do.pipe(
        Given('a workspace whose source file is mutated by a command runner')(
          'fixture',
          () =>
            Effect.gen(function*() {
              const root = yield* writeFixture([['src/math.ts', SOURCE]])
              return yield* Effect.ensuring(
                Effect.gen(function*() {
                  const options = optionsOf(root)
                  const first = yield* runOnce(root, options)
                  const second = yield* runOnce(root, options)
                  return { first, second }
                }),
                removeFixture(root),
              )
            }).pipe(Effect.provide(filePorts)),
        ),
        Then('the first run runs everything and the second reuses everything with no refusal')((s, expect) => {
          const planned = s.fixture.first.mutants.length
          return expect({
            runSucceeded: s.fixture.second.exitSuccess,
            plannedNonZero: planned > 0,
            first: {
              reused: s.fixture.first.reuse?.reused,
              ran: s.fixture.first.reuse?.ran,
              refused: s.fixture.first.reuse?.refused,
            },
            second: {
              reused: s.fixture.second.reuse?.reused,
              ran: s.fixture.second.reuse?.ran,
              refused: s.fixture.second.reuse?.refused,
            },
            statusesStable: statusesOf(s.fixture.first.mutants).join(',') ===
              statusesOf(s.fixture.second.mutants).join(','),
            everyMutantCarriesAClosureDigest:
              incrementalTextOf(s.fixture.first, 'first').split('"closureDigest"').length - 1 === planned,
          }).toEqual({
            runSucceeded: true,
            plannedNonZero: true,
            first: { reused: 0, ran: planned, refused: { ...ZERO_REFUSALS, noPriorRecord: planned } },
            second: { reused: planned, ran: 0, refused: ZERO_REFUSALS },
            statusesStable: true,
            everyMutantCarriesAClosureDigest: true,
          })
        }),
      ),
    )

    scenario(
      'A reused Ignored mutant keeps its ignore rule, and the record marks it as remembered in a field of its own',
      Gherkin.Do.pipe(
        Given('a workspace whose logging call yields an arid-logging mutant, run twice without change')(
          'fixture',
          () =>
            withFirstRun<FirstSecond>('logging', (root, first) =>
              Effect.gen(function*() {
                const second = yield* runOnce(root, optionsOf(root))
                return { first, second }
              })),
        ),
        Then(
          'the second run names the same rule on the stream and in the record, and marks exactly its reused verdicts',
        )(
          (s, expect) => {
            const firstReasons = ignoredReasonsOf(s.fixture.first.mutants)
            const secondLines = s.fixture.second.events.filter((event): event is RunEvent.RunMutantTested =>
              S.is(RunEvent.RunMutantTested)(event)
            )
            return expect({
              firstRuleNamed: firstReasons.length > 0 &&
                firstReasons.every((reason) => reason.startsWith('arid-logging: ')),
              secondRecord: ignoredReasonsOf(s.fixture.second.mutants),
              secondStream: ignoredReasonsOf(secondLines),
              firstRemembered: s.fixture.first.mutants.filter((mutant) => mutant.remembered === true).length,
              secondRemembered: s.fixture.second.mutants.filter((mutant) => mutant.remembered === true).length,
              everyLineMarked: s.fixture.second.mutants.every((mutant) => typeof mutant.remembered === 'boolean'),
            }).toEqual({
              firstRuleNamed: true,
              secondRecord: firstReasons,
              secondStream: firstReasons,
              firstRemembered: 0,
              secondRemembered: s.fixture.second.reuse?.reused,
              everyLineMarked: true,
            })
          },
        ),
      ),
    )

    scenario(
      'A first repeat run under default ignore patterns reuses every verdict',
      Gherkin.Do.pipe(
        Given('a workspace configured with no ignore patterns of its own')(
          'fixture',
          () =>
            withFirstRun<FirstSecond>('no-ignore', (root, first) =>
              Effect.gen(function*() {
                const second = yield* runOnce(root, optionsOf(root, { ignorePatterns: [] }))
                return { first, second }
              })),
        ),
        Then('the second run reuses every verdict although the first run wrote reports into the project')(
          (s, expect) => {
            const planned = s.fixture.first.mutants.length
            return expect({
              runSucceeded: s.fixture.second.exitSuccess,
              plannedNonZero: planned > 0,
              second: {
                reused: s.fixture.second.reuse?.reused,
                ran: s.fixture.second.reuse?.ran,
                refused: s.fixture.second.reuse?.refused,
              },
            }).toEqual({
              runSucceeded: true,
              plannedNonZero: true,
              second: { reused: planned, ran: 0, refused: ZERO_REFUSALS },
            })
          },
        ),
      ),
    )

    scenario(
      'A second run with no change skips the dry run instead of spawning the test runner again',
      Gherkin.Do.pipe(
        Given('a workspace whose command runner appends every spawn to a log file')(
          'fixture',
          () =>
            Effect.gen(function*() {
              const fs = yield* FileSystem.FileSystem
              const root = yield* writeFixture([['src/math.ts', SOURCE]])
              const spawnLog = yield* fs.makeTempFile({ prefix: 'runner-spawns', suffix: '.txt' })
              return yield* Effect.ensuring(
                Effect.gen(function*() {
                  const options = optionsOf(root, {
                    commandRunner: { command: `echo spawned >> ${spawnLog}` },
                  })
                  const first = yield* runOnce(root, options)
                  const spawnsAfterFirst = yield* lineCountOf(spawnLog)
                  const second = yield* runOnce(root, options)
                  const spawnsAfterSecond = yield* lineCountOf(spawnLog)
                  return {
                    planned: first.mutants.length,
                    first,
                    second,
                    spawnsInFirstRun: spawnsAfterFirst,
                    spawnsInSecondRun: spawnsAfterSecond - spawnsAfterFirst,
                  }
                }),
                Effect.andThen(removeFixture(root), Effect.orDie(fs.remove(spawnLog, { force: true }))),
              )
            }).pipe(Effect.orDie, Effect.provide(filePorts)),
        ),
        Then('the second run spawns no test runner and still reports every phase duration')((s, expect) =>
          expect({
            plannedNonZero: s.fixture.planned > 0,
            firstRunSpawned: s.fixture.spawnsInFirstRun > 0,
            second: {
              reused: s.fixture.second.reuse?.reused,
              ran: s.fixture.second.reuse?.ran,
              refused: s.fixture.second.reuse?.refused,
            },
            spawnsInSecondRun: s.fixture.spawnsInSecondRun,
            secondRunDryRunPhase: typeof s.fixture.second.verdict?.phaseDurations?.['dry-run'],
          }).toEqual({
            plannedNonZero: true,
            firstRunSpawned: true,
            second: { reused: s.fixture.planned, ran: 0, refused: ZERO_REFUSALS },
            spawnsInSecondRun: 0,
            secondRunDryRunPhase: 'number',
          })
        ),
      ),
    )

    scenario(
      'A dry-run-only preflight publishes its coverage, and a run reading it through incrementalSources skips its own dry run',
      Gherkin.Do.pipe(
        Given('a workspace whose command runner appends every spawn to a log file')(
          'fixture',
          () =>
            Effect.gen(function*() {
              const fs = yield* FileSystem.FileSystem
              const root = yield* writeFixture([['src/math.ts', SOURCE]])
              const spawnLog = yield* fs.makeTempFile({ prefix: 'runner-spawns', suffix: '.txt' })
              const commandRunner = { command: `echo spawned >> ${spawnLog}` }
              return yield* Effect.ensuring(
                Effect.gen(function*() {
                  const cold = yield* runOnce(
                    root,
                    optionsOf(root, { commandRunner, incrementalFile: `${root}/reports/cold.json` }),
                  )
                  const spawnsInColdRun = yield* lineCountOf(spawnLog)
                  yield* runOnce(
                    root,
                    optionsOf(root, {
                      commandRunner,
                      dryRunOnly: true,
                      incrementalFile: `${root}/reports/preflight.json`,
                    }),
                  )
                  const spawnsAfterPreflight = yield* lineCountOf(spawnLog)
                  const preflighted = yield* runOnce(
                    root,
                    optionsOf(root, { commandRunner, incrementalSources: ['reports/preflight.json'] }),
                  )
                  const spawnsAfterPreflighted = yield* lineCountOf(spawnLog)
                  return {
                    cold,
                    preflighted,
                    spawnsInColdRun,
                    spawnsInPreflight: spawnsAfterPreflight - spawnsInColdRun,
                    spawnsInPreflightedRun: spawnsAfterPreflighted - spawnsAfterPreflight,
                  }
                }),
                Effect.andThen(removeFixture(root), Effect.orDie(fs.remove(spawnLog, { force: true }))),
              )
            }).pipe(Effect.orDie, Effect.provide(filePorts)),
        ),
        Then(
          'the preflight spawns exactly the dry run a cold run spawns, and the preflighted run spawns only its mutants',
        )((s, expect) => {
          const coldDryRunSpawns = s.fixture.spawnsInColdRun - (s.fixture.cold.reuse?.ran ?? 0)
          return expect({
            coldRanMutants: (s.fixture.cold.reuse?.ran ?? 0) > 0,
            coldDryRunSpawned: coldDryRunSpawns > 0,
            preflightSpawns: s.fixture.spawnsInPreflight,
            preflightedRan: s.fixture.preflighted.reuse?.ran,
            preflightedDryRunSpawns: s.fixture.spawnsInPreflightedRun - (s.fixture.preflighted.reuse?.ran ?? 0),
          }).toEqual({
            coldRanMutants: true,
            coldDryRunSpawned: true,
            preflightSpawns: coldDryRunSpawns,
            preflightedRan: s.fixture.cold.reuse?.ran,
            preflightedDryRunSpawns: 0,
          })
        }),
      ),
    )

    scenario(
      'A dry-run-only run into an existing incremental file keeps the verdicts it holds',
      Gherkin.Do.pipe(
        Given('a workspace whose incremental file already holds every verdict')(
          'fixture',
          () =>
            withFirstRun<FirstAfter>('default-source', (root, first) =>
              Effect.gen(function*() {
                yield* runOnce(root, optionsOf(root, { dryRunOnly: true }))
                const after = yield* runOnce(root, optionsOf(root))
                return { first, after }
              })),
        ),
        Then('the run after the dry-run-only run reuses every verdict the first run wrote')((s, expect) =>
          expect({
            plannedNonZero: s.fixture.first.mutants.length > 0,
            after: {
              reused: s.fixture.after.reuse?.reused,
              ran: s.fixture.after.reuse?.ran,
              refused: s.fixture.after.reuse?.refused,
            },
          }).toEqual({
            plannedNonZero: true,
            after: { reused: s.fixture.first.mutants.length, ran: 0, refused: ZERO_REFUSALS },
          })
        ),
      ),
    )

    scenario(
      'A verdict written under another report path is reused through the incrementalSources globs',
      Gherkin.Do.pipe(
        Given('a workspace whose incremental report has been relocated to a shard path')(
          'fixture',
          () =>
            withFirstRun<FirstSecond>('incremental-sources', (root, first) =>
              Effect.gen(function*() {
                const fs = yield* FileSystem.FileSystem
                const path = yield* Path.Path
                const options = optionsOf(root, { incrementalSources: ['reports/shard-*.json'] })
                yield* fs.rename(
                  path.join(root, 'reports', 'main.json'),
                  path.join(root, 'reports', 'shard-1.json'),
                )
                const second = yield* runOnce(root, options)
                return { first, second }
              })),
        ),
        Then('the second run reuses the relocated shard report instead of running the mutants again')((s, expect) =>
          expect({
            second: {
              reused: s.fixture.second.reuse?.reused,
              ran: s.fixture.second.reuse?.ran,
              refused: s.fixture.second.reuse?.refused,
            },
            relocatedReportReused: (s.fixture.second.reuse?.reused ?? 0) > 0,
            firstRanEverything: s.fixture.first.reuse?.reused === 0,
          }).toEqual({
            second: { reused: s.fixture.second.mutants.length, ran: 0, refused: ZERO_REFUSALS },
            relocatedReportReused: true,
            firstRanEverything: true,
          })
        ),
      ),
    )

    scenario(
      'An incrementalSources record written under an older cache layout is reported as discarded and re-runs its mutants',
      Gherkin.Do.pipe(
        Given('a workspace whose relocated shard report predates the current cache layout')(
          'fixture',
          () =>
            withFirstRun<FirstSecond & { readonly logs: ReadonlyArray<LogEntry> }>(
              'incremental-sources',
              (root, first) =>
                Effect.gen(function*() {
                  const fs = yield* FileSystem.FileSystem
                  const path = yield* Path.Path
                  const options = optionsOf(root, { incrementalSources: ['reports/shard-*.json'] })
                  const mainPath = path.join(root, 'reports', 'main.json')
                  const shardPath = path.join(root, 'reports', 'shard-old.json')
                  yield* fs.writeFileString(shardPath, asWrittenUnderOlderLayout(yield* fs.readFileString(mainPath)))
                  yield* fs.remove(mainPath, { force: true })
                  const logs: Array<LogEntry> = []
                  const second = yield* runOnce(root, options).pipe(Effect.provide(capturingLogger(logs)))
                  return { first, second, logs }
                }),
            ),
        ),
        Then('the second run reports the stale shard as discarded with its cache layout reason and runs its mutants')(
          (s, expect) => {
            const discardLines = s.fixture.logs
              .map((entry) => entry.text)
              .filter((text) => text.includes('shard-old.json'))
            return expect({
              runSucceeded: s.fixture.second.exitSuccess,
              firstRanEverything: s.fixture.first.reuse?.reused === 0,
              second: {
                reused: s.fixture.second.reuse?.reused,
                ran: s.fixture.second.reuse?.ran,
              },
              discardLineCount: discardLines.length,
              namesTheReason: discardLines.some((text) => text.includes('has cache layout version 4, expected 6')),
            }).toEqual({
              runSucceeded: true,
              firstRanEverything: true,
              second: { reused: 0, ran: s.fixture.second.mutants.length },
              discardLineCount: 1,
              namesTheReason: true,
            })
          },
        ),
      ),
    )

    scenario(
      'A whole-suite mutant is refused when a project file outside its covering set changes',
      Gherkin.Do.pipe(
        Given('a workspace whose mutants run the whole suite and a type-only project file changes in place')(
          'fixture',
          () =>
            withFirstRun<FirstSecond>('types-edit', (root, first) =>
              Effect.gen(function*() {
                const fs = yield* FileSystem.FileSystem
                const path = yield* Path.Path
                const options = optionsOf(root)
                yield* fs.writeFileString(
                  path.join(root, 'src', 'types.ts'),
                  'export type Thing = { readonly label: string }\n',
                )
                const second = yield* runOnce(root, options)
                return { first, second }
              })),
        ),
        Then('the second run refuses every prior verdict with closureChanged instead of reusing it')((s, expect) => {
          const planned = s.fixture.first.mutants.length
          return expect({
            plannedNonZero: planned > 0,
            mutantSetUnchanged: statusesOf(s.fixture.first.mutants).join(',') ===
              statusesOf(s.fixture.second.mutants).join(','),
            second: {
              reused: s.fixture.second.reuse?.reused,
              ran: s.fixture.second.reuse?.ran,
              refused: s.fixture.second.reuse?.refused,
            },
          }).toEqual({
            plannedNonZero: true,
            mutantSetUnchanged: true,
            second: { reused: 0, ran: planned, refused: { ...ZERO_REFUSALS, closureChanged: planned } },
          })
        }),
      ),
    )

    scenario(
      'A refused re-run starts a mutant with its previous killing test',
      Gherkin.Do.pipe(
        Given('a workspace whose mutant is covered by a passing test and killed by a slower one')(
          'fixture',
          () =>
            withFirstRun<FirstSecond>('vm-killer', (root, first) =>
              Effect.gen(function*() {
                const fs = yield* FileSystem.FileSystem
                const path = yield* Path.Path
                const options = vmOptionsOf(root)
                const incrementalFile = path.join(root, 'reports', 'main.json')
                yield* fs.writeFileString(
                  incrementalFile,
                  asWrittenByAnotherEngine(yield* fs.readFileString(incrementalFile)),
                )
                const second = yield* runOnce(root, options)
                return { first, second }
              })),
        ),
        Then('the second run runs the previous killer first')((s, expect) => {
          const planned = s.fixture.first.mutants.length
          const performedTestsOf = (events: ReadonlyArray<RunEvent.RunEvent>) =>
            Object.fromEntries(
              costedMutantsOf(events)
                .filter((mutant) => mutant.status === 'Killed' && !mutant.static)
                .map((mutant) => [mutant.id, mutant.testsExecuted] as const),
            )
          const firstPerformed = performedTestsOf(s.fixture.first.events)
          const secondPerformed = performedTestsOf(s.fixture.second.events)
          const coveredByMoreThanOneTest = Object.keys(firstPerformed).filter(
            (id) => (firstPerformed[id] ?? 0) > 1,
          )
          return expect({
            runSucceeded: s.fixture.second.exitSuccess,
            plannedNonZero: planned > 0,
            someKilledMutantCoveredByMoreThanOneTest: coveredByMoreThanOneTest.length > 0,
            second: {
              reused: s.fixture.second.reuse?.reused,
              ran: s.fixture.second.reuse?.ran,
              refused: s.fixture.second.reuse?.refused,
            },
            secondRunPlannedTheKillerFirst: coveredByMoreThanOneTest.every(
              (id) => secondPerformed[id] === 1,
            ),
          }).toEqual({
            runSucceeded: true,
            plannedNonZero: true,
            someKilledMutantCoveredByMoreThanOneTest: true,
            second: { reused: 0, ran: planned, refused: { ...ZERO_REFUSALS, semanticsChanged: planned } },
            secondRunPlannedTheKillerFirst: true,
          })
        }),
      ),
    )

    scenario(
      'A previous killer stays named after a test is added',
      Gherkin.Do.pipe(
        Given('a workspace whose killed mutants have a recorded killer and a test is added')(
          'fixture',
          () =>
            withFirstRun<FirstAfterAddedTest>('vm-killer', (root, first) =>
              Effect.gen(function*() {
                const fs = yield* FileSystem.FileSystem
                const path = yield* Path.Path
                const options = vmOptionsOf(root)
                yield* fs.writeFileString(path.join(root, 'test', 'aaa-other.test.mjs'), VM_OTHER_TEST)
                const afterAddedTest = yield* runOnce(root, options)
                return { first, afterAddedTest }
              })),
        ),
        Then('the killed verdicts stay stable and every reported killer is the killing test')((s, expect) => {
          const planned = s.fixture.first.mutants.length
          const killedIds = new Set(
            s.fixture.first.mutants.filter((mutant) => mutant.status === 'Killed').map((mutant) => mutant.id),
          )
          const statusesOfKilled = (mutants: readonly RecordedMutant[]) =>
            statusesOf(mutants.filter((mutant) => killedIds.has(mutant.id)))
          const killerNames = killerNamesOf(
            incrementalTextOf(s.fixture.afterAddedTest, 'after-added-test'),
            killedIds,
          )
          return expect({
            thirdRunSucceeded: s.fixture.afterAddedTest.exitSuccess,
            plannedNonZero: planned > 0,
            killedVerdictsStableAcrossAddedTests: killedIds.size > 0 &&
              statusesOfKilled(s.fixture.first.mutants).join(',') ===
                statusesOfKilled(s.fixture.afterAddedTest.mutants).join(','),
            thirdRunReusedAVerdict: (s.fixture.afterAddedTest.reuse?.reused ?? 0) > 0,
            everyReportedKillerIsTheKillingTest: killerNames.length === killedIds.size &&
              killerNames.every((name) => name.endsWith('#adds two numbers')),
          }).toEqual({
            thirdRunSucceeded: true,
            plannedNonZero: true,
            killedVerdictsStableAcrossAddedTests: true,
            thirdRunReusedAVerdict: true,
            everyReportedKillerIsTheKillingTest: true,
          })
        }),
      ),
    )

    scenario(
      'A change to a helper only one covering test reaches re-runs only that test set',
      Gherkin.Do.pipe(
        Given('a workspace whose two mutated files are covered by different test files')(
          'fixture',
          () =>
            withFirstRun<FirstSecond>('vm-helper', (root, first) =>
              Effect.gen(function*() {
                const fs = yield* FileSystem.FileSystem
                const path = yield* Path.Path
                const options = vmOptionsOf(root, { testFiles: [], mutate: ['src/**/*.mjs'] })
                yield* fs.writeFileString(
                  path.join(root, 'test', 'left-helper.mjs'),
                  `${VM_LEFT_HELPER_SOURCE}// a comment\n`,
                )
                const second = yield* runOnce(root, options)
                return { first, second }
              })),
        ),
        Then('only mutants whose covering tests reach the changed helper are refused')((s, expect) => {
          const firstReport = reusableReportOf(incrementalTextOf(s.fixture.first, 'first'))
          const secondReport = reusableReportOf(incrementalTextOf(s.fixture.second, 'second'))
          const secondMutants = secondReport === undefined
            ? []
            : Object.values(secondReport.files).flatMap((file) => file.mutants)
          const firstById = new Map(s.fixture.first.mutants.map((mutant) => [mutant.id, mutant.status]))
          const secondById = new Map(secondMutants.map((mutant) => [mutant.id, mutant.status]))
          const mutantIds = firstReport === undefined
            ? []
            : [...mutantIdsInOf(firstReport, 'src/left.mjs'), ...mutantIdsInOf(firstReport, 'src/right.mjs')]
          const staticIds = firstReport === undefined ? new Set<string>() : staticIdsOf(firstReport)
          const changed = (mutantId: string): boolean =>
            firstReport !== undefined &&
            (staticIds.has(mutantId) || coveringFilesOf(firstReport, mutantId).has('test/left.test.mjs'))
          const expectedReused = mutantIds.filter((mutantId) => !changed(mutantId))
          const expectedRefused = mutantIds.filter(changed)
          const reuse = s.fixture.second.reuse
          const closureRefused = reuse?.refused.closureChanged ?? 0
          const keptOrUnremembered = (reuse?.reused ?? 0) + (reuse?.refused.noPriorRecord ?? 0)
          const refusedForOtherReasons = [
            reuse?.refused.semanticsChanged,
            reuse?.refused.policyChanged,
            reuse?.refused.runInputsChanged,
            reuse?.refused.flakyDependency,
            reuse?.refused.timeoutUnreproduced,
          ].reduce<number>((total, count) => total + (count ?? 0), 0)
          return expect({
            runSucceeded: s.fixture.second.exitSuccess,
            secondRunSucceeded: s.fixture.second.exitSuccess,
            plannedNonZero: mutantIds.length > 0,
            bothOutcomesPresent: expectedReused.length > 0 && expectedRefused.length > 0,
            closureRefused,
            keptOrUnremembered,
            refusedForOtherReasons,
            statusesStable: mutantIds.length === secondById.size &&
              mutantIds.every((mutantId) => firstById.get(mutantId) === secondById.get(mutantId)),
          }).toEqual({
            runSucceeded: true,
            secondRunSucceeded: true,
            plannedNonZero: true,
            bothOutcomesPresent: true,
            closureRefused: expectedRefused.length,
            keptOrUnremembered: expectedReused.length,
            refusedForOtherReasons: 0,
            statusesStable: true,
          })
        }),
      ),
    )

    scenario(
      'A test file the runner discovers under a configured test glob is measured before any verdict is reused',
      Gherkin.Do.pipe(
        Given('a workspace whose test glob will match a test file added between two runs')(
          'fixture',
          () =>
            withFirstRun<FirstSecond>('vm-glob', (root, first) =>
              Effect.gen(function*() {
                const fs = yield* FileSystem.FileSystem
                const path = yield* Path.Path
                const options = vmOptionsOf(root, { mutate: ['src/**/*.mjs'] })
                yield* fs.writeFileString(path.join(root, 'test', 'second.test.mjs'), VM_ADDING_TEST)
                const second = yield* runOnce(root, options)
                return { first, second }
              })),
        ),
        Then('the second run measures the discovered test and reaches its verdicts')((s, expect) =>
          expect({
            runSucceeded: s.fixture.second.exitSuccess,
            measured: newTestOutcomeOf(s.fixture),
          }).toEqual({ runSucceeded: true, measured: NEW_TEST_MEASURED })
        ),
      ),
    )

    scenario(
      'A test file the runner discovers without a configured test list is measured before any verdict is reused',
      Gherkin.Do.pipe(
        Given('a workspace that lets the runner discover every test file')(
          'fixture',
          () =>
            withFirstRun<FirstSecond>('vm-discover', (root, first) =>
              Effect.gen(function*() {
                const fs = yield* FileSystem.FileSystem
                const path = yield* Path.Path
                const options = vmOptionsOf(root, { testFiles: [], mutate: ['src/**/*.mjs'] })
                yield* fs.writeFileString(path.join(root, 'test', 'second.test.mjs'), VM_ADDING_TEST)
                const second = yield* runOnce(root, options)
                return { first, second }
              })),
        ),
        Then('the second run measures the discovered test and reaches its verdicts')((s, expect) =>
          expect({
            runSucceeded: s.fixture.second.exitSuccess,
            measured: newTestOutcomeOf(s.fixture),
          }).toEqual({ runSucceeded: true, measured: NEW_TEST_MEASURED })
        ),
      ),
    )

    scenario(
      'A module-level mutant keeps its verdict while an edit stays outside every test closure',
      Gherkin.Do.pipe(
        Given('a workspace whose module-level mutant sits beside a source file no test imports')(
          'fixture',
          () =>
            withFirstRun<FirstAfterReaching>('vm-reach', (root, first) =>
              Effect.gen(function*() {
                const fs = yield* FileSystem.FileSystem
                const path = yield* Path.Path
                const options = vmOptionsOf(root, { mutate: ['src/**/*.mjs'] })
                yield* fs.writeFileString(
                  path.join(root, 'src', 'unreached.mjs'),
                  `${VM_UNREACHED_SOURCE}// an edit no test closure reaches\n`,
                )
                const afterUnrelatedEdit = yield* runOnce(root, options)
                yield* fs.writeFileString(
                  path.join(root, 'src', 'left-helper.mjs'),
                  `${VM_REACH_LEFT_HELPER_SOURCE}// an edit inside the reaching closure\n`,
                )
                const afterReachingEdit = yield* runOnce(root, options)
                return { first, afterUnrelatedEdit, afterReachingEdit }
              })),
        ),
        Then('the module-level mutants survive the unreached edit and re-run when their reaching closure changes')(
          (s, expect) => {
            const firstReport = reusableReportOf(incrementalTextOf(s.fixture.first, 'first'))
            const staticIds = firstReport === undefined ? new Set<string>() : staticIdsOf(firstReport)
            const leftStaticIds = firstReport === undefined
              ? []
              : mutantIdsInOf(firstReport, 'src/left.mjs').filter((id) => staticIds.has(id))
            const reusedIdsOf = (observation: RunObservation): ReadonlySet<string> =>
              new Set(
                observation.mutants
                  .filter((mutant) => mutant.remembered === true)
                  .map((mutant) => mutant.id),
              )
            const firstStatuses = statusMapOf(s.fixture.first.mutants)
            const unrelatedReused = reusedIdsOf(s.fixture.afterUnrelatedEdit)
            const unrelatedStatuses = statusMapOf(s.fixture.afterUnrelatedEdit.mutants)
            const reachingReused = reusedIdsOf(s.fixture.afterReachingEdit)
            const reachingStatuses = statusMapOf(s.fixture.afterReachingEdit.mutants)
            return expect({
              runSucceeded: [s.fixture.afterUnrelatedEdit, s.fixture.afterReachingEdit]
                .every((observation) => observation.exitSuccess),
              leftStaticMutantsPositive: leftStaticIds.length > 0,
              keptOnUnreachedEdit: leftStaticIds.length > 0 &&
                leftStaticIds.every((id) =>
                  unrelatedReused.has(id) && unrelatedStatuses.get(id) === firstStatuses.get(id)
                ),
              reranOnReachingEdit: leftStaticIds.length > 0 &&
                leftStaticIds.every((id) =>
                  !reachingReused.has(id) && reachingStatuses.get(id) === firstStatuses.get(id)
                ),
            }).toEqual({
              runSucceeded: true,
              leftStaticMutantsPositive: true,
              keptOnUnreachedEdit: true,
              reranOnReachingEdit: true,
            })
          },
        ),
      ),
    )

    scenario(
      'An edit outside every closed closure re-runs a module-level mutant when a test file cannot trace all of its imports',
      Gherkin.Do.pipe(
        Given('a workspace whose untraceable loader test sits beside two independent source and test pairs')(
          'fixture',
          () =>
            withFirstRun<FirstAfterUnrelated>('vm-reach-loader', (root, first) =>
              Effect.gen(function*() {
                const fs = yield* FileSystem.FileSystem
                const path = yield* Path.Path
                const options = vmOptionsOf(root, { mutate: ['src/**/*.mjs'] })
                yield* fs.writeFileString(
                  path.join(root, 'src', 'unreached.mjs'),
                  `${VM_UNREACHED_SOURCE}// an edit no closed closure reaches\n`,
                )
                const afterUnrelatedEdit = yield* runOnce(root, options)
                return { first, afterUnrelatedEdit }
              })),
        ),
        Then('the module-level mutants re-run because the untraceable test could load their file')(
          (s, expect) => {
            const firstReport = reusableReportOf(incrementalTextOf(s.fixture.first, 'first'))
            const staticIds = firstReport === undefined ? new Set<string>() : staticIdsOf(firstReport)
            const leftStaticIds = firstReport === undefined
              ? []
              : mutantIdsInOf(firstReport, 'src/left.mjs').filter((id) => staticIds.has(id))
            const reusedIdsOf = (observation: RunObservation): ReadonlySet<string> =>
              new Set(
                observation.mutants
                  .filter((mutant) => mutant.remembered === true)
                  .map((mutant) => mutant.id),
              )
            const firstStatuses = statusMapOf(s.fixture.first.mutants)
            const reusedAfterUnrelatedEdit = reusedIdsOf(s.fixture.afterUnrelatedEdit)
            const statusesAfterUnrelatedEdit = statusMapOf(s.fixture.afterUnrelatedEdit.mutants)
            return expect({
              runSucceeded: s.fixture.afterUnrelatedEdit.exitSuccess,
              leftStaticMutantsPositive: leftStaticIds.length > 0,
              reranOnUnrelatedEdit: leftStaticIds.length > 0 &&
                leftStaticIds.every((id) =>
                  !reusedAfterUnrelatedEdit.has(id) &&
                  statusesAfterUnrelatedEdit.get(id) === firstStatuses.get(id)
                ),
            }).toEqual({
              runSucceeded: true,
              leftStaticMutantsPositive: true,
              reranOnUnrelatedEdit: true,
            })
          },
        ),
      ),
    )

    const wireObservationOf = (
      variant: 'wire-loader' | 'wire-data',
      edit: 'plugin' | 'unrelated',
    ): Effect.Effect<ReuseVariation, PreparedRunError | PlatformError, never> =>
      withFirstRun<ReuseVariation>(variant, (root, first) =>
        Effect.gen(function*() {
          const fs = yield* FileSystem.FileSystem
          const path = yield* Path.Path
          const options = vmOptionsOf(root, { mutate: ['src/**/*.mjs'] })
          if (edit === 'plugin') {
            yield* fs.writeFileString(
              path.join(root, 'src', 'plugin.mjs'),
              `${VM_WIRE_PLUGIN_SOURCE}// a changed plugin\n`,
            )
          } else {
            yield* fs.writeFileString(
              path.join(root, 'src', 'unrelated.mjs'),
              `${VM_WIRE_UNRELATED_SOURCE}// an edit no closure reaches\n`,
            )
          }
          const second = yield* runOnce(root, options)
          return { first, second }
        }))

    const leftMutantVerdictOf = (variation: ReuseVariation) => {
      const firstReport = reusableReportOf(incrementalTextOf(variation.first, 'first'))
      const leftIds = firstReport === undefined ? [] : mutantIdsInOf(firstReport, 'src/left.mjs')
      const reusedIds = new Set(
        variation.second.mutants
          .filter((mutant) => mutant.remembered === true)
          .map((mutant) => mutant.id),
      )
      const firstStatuses = statusMapOf(variation.first.mutants)
      const secondStatuses = statusMapOf(variation.second.mutants)
      return {
        runSucceeded: variation.second.exitSuccess,
        leftMutantsPositive: leftIds.length > 0,
        kept: leftIds.length > 0 &&
          leftIds.every((id) => reusedIds.has(id) && secondStatuses.get(id) === firstStatuses.get(id)),
        reran: leftIds.length > 0 &&
          leftIds.every((id) => !reusedIds.has(id) && secondStatuses.get(id) === firstStatuses.get(id)),
      }
    }

    scenario(
      'A runtime module a test file loads keeps the closure closed around an unreached edit',
      Gherkin.Do.pipe(
        Given('a workspace whose loader test imports its source statically and a plugin at runtime')(
          'variation',
          () => wireObservationOf('wire-loader', 'unrelated'),
        ),
        Then('the mutants covered by that test file are remembered across the unreached edit')((s, expect) =>
          expect(leftMutantVerdictOf(s.variation)).toEqual({
            runSucceeded: true,
            leftMutantsPositive: true,
            kept: true,
            reran: false,
          })
        ),
      ),
    )

    scenario(
      'A change to the runtime module a test file loads re-runs the mutants it covers',
      Gherkin.Do.pipe(
        Given('a workspace whose loader test imports its source statically and a plugin at runtime')(
          'variation',
          () => wireObservationOf('wire-loader', 'plugin'),
        ),
        Then('the mutants covered by that test file re-run when its runtime target changes')((s, expect) =>
          expect(leftMutantVerdictOf(s.variation)).toEqual({
            runSucceeded: true,
            leftMutantsPositive: true,
            kept: false,
            reran: true,
          })
        ),
      ),
    )

    scenario(
      'A runtime module behind a data url keeps the closure open around an unreached edit',
      Gherkin.Do.pipe(
        Given('a workspace whose loader test loads a module addressed by a data url')(
          'variation',
          () => wireObservationOf('wire-data', 'unrelated'),
        ),
        Then('the mutants covered by that test file re-run because the closure stayed open')((s, expect) =>
          expect(leftMutantVerdictOf(s.variation)).toEqual({
            runSucceeded: true,
            leftMutantsPositive: true,
            kept: false,
            reran: true,
          })
        ),
      ),
    )
  })
