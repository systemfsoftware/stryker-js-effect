import { Gherkin, Given, it, makeFeature, Then, When } from '@systemfsoftware/effect-gherkin-spec'
import { Engine } from '@systemfsoftware/stryker-js'
import { RunEvent, ShardPlan } from '@systemfsoftware/stryker-js-cli-contract'
import * as Arr from 'effect/Array'
import * as Effect from 'effect/Effect'
import * as FileSystem from 'effect/FileSystem'
import * as Option from 'effect/Option'
import * as Order from 'effect/Order'
import * as Path from 'effect/Path'
import * as ChildProcessSpawner from 'effect/process/ChildProcessSpawner'
import * as S from 'effect/Schema'
import * as Scope from 'effect/Scope'

import {
  type CliOutcome,
  INCREMENTAL_FILE,
  logFile,
  rememberableSettledMutantIdsOfCheckpoint,
  REPORT_FILE,
  runCli,
  runCliKilledAtSettledMutant,
  writeFiles,
  writeProject,
} from './__fixtures__/cli-project.fixture.js'
import {
  agreementProjectFiles,
  compareVerdictReports,
  parseVerdictReport,
  plantReportDisagreement,
  type VerdictDisagreement,
} from './__fixtures__/run-agreement.fixture.js'

const Feature = makeFeature({ it })

const decodeEvent = S.decodeOption(S.fromJsonString(RunEvent.RunEvent))

const eventsOf = (text: string): readonly RunEvent.RunEvent[] =>
  text.split('\n').flatMap((line) => Option.toArray(decodeEvent(line.trim())))

const reuseOf = (text: string): RunEvent.ReuseReported | undefined =>
  Option.getOrUndefined(
    Arr.head(
      eventsOf(text).flatMap((event) => S.is(RunEvent.ReuseReported)(event) ? [event] : []),
    ),
  )

const detailStatusOf = (text: string, id: string): string | undefined =>
  Option.getOrUndefined(
    Arr.head(
      eventsOf(text).flatMap((event) =>
        S.is(RunEvent.MutantDetailReported)(event) && event.id === id ? [event.status] : []
      ),
    ),
  )

const countOf = (value: number | undefined): number => value ?? 0

const refusalEntriesOf = (
  reuse: RunEvent.ReuseReported | undefined,
): readonly (readonly [string, number])[] =>
  reuse === undefined
    ? []
    : Object.entries(reuse.refused).flatMap(([reason, count]): readonly (readonly [string, number])[] => {
      const total = countOf(count)
      return total > 0 ? [[reason, total] as const] : []
    }).sort(([left], [right]) => left.localeCompare(right))

const requireSuccess = (label: string, outcome: CliOutcome): Effect.Effect<CliOutcome, never> =>
  Effect.when(
    Effect.die(new Error(`${label} exited ${outcome.exitCode}: ${outcome.output.slice(-4000)}`)),
    Effect.succeed(outcome.exitCode !== 0),
  ).pipe(Effect.as(outcome))

interface AgreementRoot {
  readonly root: string
  readonly initialEntries: readonly string[]
  readonly release: string
}

const prepareRoot = (): Effect.Effect<AgreementRoot, never, FileSystem.FileSystem | Path.Path | Scope.Scope> =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const log = yield* logFile
    const release = `${log}.release`
    const root = yield* writeProject([])
    yield* writeFiles(
      root,
      agreementProjectFiles({ log, checkpoint: path.join(root, INCREMENTAL_FILE), release }),
    )
    const initialEntries = yield* fs.readDirectory(root)
    yield* fs.writeFileString(release, '')
    return { root, initialEntries, release }
  }).pipe(Effect.orDie)

const setRelease = (release: string, present: boolean): Effect.Effect<void, never, FileSystem.FileSystem> =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    if (present) {
      yield* fs.writeFileString(release, '')
    } else {
      yield* Effect.ignore(fs.remove(release, { force: true }))
    }
  }).pipe(Effect.orDie)

const resetState = (fixture: AgreementRoot): Effect.Effect<void, never, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const entries = yield* fs.readDirectory(fixture.root)
    yield* Effect.forEach(
      entries.filter((entry) => !fixture.initialEntries.includes(entry)),
      (entry) => fs.remove(path.join(fixture.root, entry), { recursive: true, force: true }),
      { discard: true },
    )
  }).pipe(Effect.orDie)

const requireReportText = (root: string): Effect.Effect<string, never, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    return yield* fs.readFileString(path.join(root, REPORT_FILE))
  }).pipe(Effect.orDie)

const isolatedRerunStatus = (
  root: string,
  id: string,
): Effect.Effect<string, never, ChildProcessSpawner.ChildProcessSpawner | FileSystem.FileSystem> =>
  Effect.gen(function*() {
    const outcome = yield* runCli({ root, args: ['run', '--mutant', id, '--full'] })
    yield* requireSuccess(`isolated rerun of ${id}`, outcome)
    const status = detailStatusOf(outcome.stdout, id)
    if (status === undefined) {
      return yield* Effect.die(
        new Error(`isolated rerun of ${id} emitted no mutant-detail: ${outcome.output.slice(-4000)}`),
      )
    }
    return status
  })

interface ModeCheck {
  readonly label: string
  readonly count: number
  readonly disagreements: readonly VerdictDisagreement[]
  readonly isolatedTimeoutReruns: number
}

const checkMode = (
  label: string,
  root: string,
  cleanText: string,
  candidateText: string,
): Effect.Effect<
  ModeCheck,
  never,
  ChildProcessSpawner.ChildProcessSpawner | FileSystem.FileSystem
> =>
  Effect.gen(function*() {
    const parsed = parseVerdictReport(candidateText)
    const disagreements = compareVerdictReports(cleanText, candidateText)
    const unresolved: VerdictDisagreement[] = []
    let isolatedTimeoutReruns = 0
    for (const disagreement of disagreements) {
      if (disagreement.kind === 'changed') {
        const referenceStatus = disagreement.referenceStatus
        const candidateStatus = disagreement.candidateStatus
        if (
          referenceStatus !== undefined &&
          candidateStatus !== undefined &&
          (referenceStatus === 'Timeout' || candidateStatus === 'Timeout')
        ) {
          const settled = yield* isolatedRerunStatus(root, disagreement.id)
          isolatedTimeoutReruns += 1
          const expected = referenceStatus === 'Timeout' ? candidateStatus : referenceStatus
          if (settled === expected) {
            continue
          }
          unresolved.push({
            ...disagreement,
            message: `${disagreement.message}; isolated rerun settled on ${settled}`,
          })
          continue
        }
      }
      unresolved.push(disagreement)
    }
    return { label, count: parsed.verdicts.length, disagreements: unresolved, isolatedTimeoutReruns }
  })

interface AgreementObservation {
  readonly cleanStatuses: readonly string[]
  readonly cleanMutantCount: number
  readonly cleanDuplicateIds: readonly string[]
  readonly shardCount: number
  readonly planExitCode: number
  readonly shardExitCodes: readonly number[]
  readonly mergeExitCode: number
  readonly sharded: ModeCheck
  readonly resumed: ModeCheck
  readonly warm: ModeCheck
  readonly resumedKilledAfterSettled: boolean
  readonly resumedSettledMutants: number
  readonly resumedReusedCount: number
  readonly resumedRefusals: readonly (readonly [string, number])[]
  readonly warmReused: number
  readonly warmRan: number
  readonly warmRefusedTotal: number
  readonly warmRefusals: readonly (readonly [string, number])[]
  readonly isolatedTimeoutReruns: number
}

const observeAllModes = (
  fixture: AgreementRoot,
): Effect.Effect<
  AgreementObservation,
  never,
  ChildProcessSpawner.ChildProcessSpawner | FileSystem.FileSystem | Path.Path
> =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const { root } = fixture

    yield* resetState(fixture)
    yield* setRelease(fixture.release, true)
    yield* requireSuccess('clean', yield* runCli({ root, args: ['run'] }))
    const cleanText = yield* requireReportText(root)
    const clean = parseVerdictReport(cleanText)

    yield* resetState(fixture)
    const planOutcome = yield* requireSuccess(
      'plan',
      yield* runCli({
        root,
        args: [
          'plan',
          '--target-seconds',
          '0.001',
          '--max-shards',
          '2',
          '--projects',
          '.',
          '--out',
          'plan.json',
        ],
      }),
    )
    const plan = Option.getOrThrowWith(
      S.decodeOption(S.fromJsonString(ShardPlan))(yield* fs.readFileString(path.join(root, 'plan.json'))),
      () => new Error('plan.json is not a shard plan'),
    )
    const shardOutcomes = yield* Effect.forEach(
      plan.shards,
      (shard) =>
        Effect.gen(function*() {
          const outcome = yield* runCli({
            root,
            args: [
              'run',
              '--plan',
              'plan.json',
              '--shard',
              `${shard.index}/${shard.count}`,
              '--out',
              `reports/shard-${shard.index}`,
            ],
          })
          return yield* requireSuccess(`shard ${shard.index}/${shard.count}`, outcome)
        }),
      { concurrency: 1 },
    )
    const shardDirs = plan.shards.map((shard) => `reports/shard-${shard.index}`)
    const mergeOutcome = yield* requireSuccess(
      'merge',
      yield* runCli({
        root,
        args: ['merge', '--plan', 'plan.json', ...shardDirs, '--out', 'reports/mutation'],
      }),
    )
    const sharded = yield* checkMode('sharded', root, cleanText, yield* requireReportText(root))

    yield* resetState(fixture)
    yield* setRelease(fixture.release, false)
    const killedMidRun = yield* runCliKilledAtSettledMutant({ root, args: ['run'] })
    const checkpointText = yield* fs.readFileString(path.join(root, INCREMENTAL_FILE)).pipe(
      Effect.orElseSucceed(() => ''),
    )
    const settledBeforeKill = rememberableSettledMutantIdsOfCheckpoint(checkpointText)
    const finishedBeforeKill = yield* fs.exists(path.join(root, REPORT_FILE))
    yield* setRelease(fixture.release, true)
    const resumedOutcome = yield* requireSuccess('resumed', yield* runCli({ root, args: ['run'] }))
    const resumed = yield* checkMode('resumed', root, cleanText, yield* requireReportText(root))
    const resumedReuse = reuseOf(resumedOutcome.stdout)
    const resumedRefusals = refusalEntriesOf(resumedReuse)

    yield* resetState(fixture)
    yield* setRelease(fixture.release, true)
    yield* requireSuccess('warm first run', yield* runCli({ root, args: ['run'] }))
    const warmOutcome = yield* requireSuccess('warm second run', yield* runCli({ root, args: ['run'] }))
    const warm = yield* checkMode('warm', root, cleanText, yield* requireReportText(root))
    const warmReuse = reuseOf(warmOutcome.stdout)
    const warmRefusals = refusalEntriesOf(warmReuse)

    return {
      cleanStatuses: Arr.sort(Arr.dedupe(clean.verdicts.map((verdict) => verdict.status)), Order.String),
      cleanMutantCount: clean.verdicts.length,
      cleanDuplicateIds: clean.duplicateIds,
      shardCount: plan.shards.length,
      planExitCode: planOutcome.exitCode,
      shardExitCodes: shardOutcomes.map((outcome) => outcome.exitCode),
      mergeExitCode: mergeOutcome.exitCode,
      sharded,
      resumed,
      warm,
      resumedKilledAfterSettled: killedMidRun && !finishedBeforeKill && settledBeforeKill.length > 0,
      resumedSettledMutants: settledBeforeKill.length,
      resumedReusedCount: resumedReuse?.reused ?? -1,
      resumedRefusals,
      warmReused: warmReuse?.reused ?? -1,
      warmRan: warmReuse?.ran ?? -1,
      warmRefusedTotal: warmRefusals.reduce((total, [, count]) => total + count, 0),
      warmRefusals,
      isolatedTimeoutReruns: sharded.isolatedTimeoutReruns + resumed.isolatedTimeoutReruns +
        warm.isolatedTimeoutReruns,
    }
  }).pipe(Effect.orDie)

interface PlantedCase {
  readonly kind: string
  readonly id: string
  readonly disagreements: readonly VerdictDisagreement[]
}

interface PlantedObservation {
  readonly cleanAgrees: boolean
  readonly cleanDuplicates: readonly string[]
  readonly cases: readonly PlantedCase[]
}

const observePlanted = (
  fixture: AgreementRoot,
): Effect.Effect<
  PlantedObservation,
  never,
  ChildProcessSpawner.ChildProcessSpawner | FileSystem.FileSystem | Path.Path
> =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    yield* resetState(fixture)
    yield* setRelease(fixture.release, true)
    yield* requireSuccess('clean', yield* runCli({ root: fixture.root, args: ['run'] }))
    const cleanText = yield* requireReportText(fixture.root)
    const parsed = parseVerdictReport(cleanText)
    const target = Option.getOrThrowWith(
      Arr.head(parsed.verdicts),
      () => new Error('the clean report holds no mutant to plant a disagreement against'),
    )
    const kinds = ['changed', 'missing', 'extra', 'duplicate'] as const
    const cases: PlantedCase[] = []
    for (const kind of kinds) {
      const planted = yield* plantReportDisagreement({ reportText: cleanText, kind, targetId: target.id })
      const copy = path.join(fixture.root, 'reports', `planted-${kind}.json`)
      yield* fs.writeFileString(copy, planted.text)
      const copiedText = yield* fs.readFileString(copy)
      cases.push({
        kind,
        id: planted.id,
        disagreements: compareVerdictReports(cleanText, copiedText),
      })
    }
    return {
      cleanAgrees: compareVerdictReports(cleanText, cleanText).length === 0,
      cleanDuplicates: parsed.duplicateIds,
      cases,
    }
  }).pipe(Effect.orDie)

Feature('Run-agreement across clean, sharded, resumed and warm runs', { timeout: 600_000 })
  .withLayer(Engine.nodePlatformLayer)
  .live('the built stryker binary runs every mode over one pinned project root')
  .body(({ scenario }) => {
    scenario(
      'Sharded, resumed and warm runs report the same mutant ids and verdicts as a clean run',
      Gherkin.Do.pipe(
        Given('a fixed project with a killed, a survived and an uncovered mutant')(
          'fixture',
          () => prepareRoot(),
        ),
        When('clean, sharded, resumed and warm runs execute on the same root with state reset between modes')(
          'observed',
          (s) => observeAllModes(s.fixture),
        ),
        Then(
          'every mode agrees with the clean report, and the warm run reuses or lists a reason for every settled mutant',
        )((s, expect) => {
          const observed = s.observed
          const cleanCount = observed.cleanMutantCount
          const resumedUnsettled = cleanCount - 1 - observed.resumedSettledMutants
          const expectedResumedRefusals: readonly (readonly [string, number])[] = resumedUnsettled > 0
            ? [['decidedPerRun', 1], ['noPriorRecord', resumedUnsettled]]
            : [['decidedPerRun', 1]]
          return expect({
            cleanStatusesPresent: {
              killed: observed.cleanStatuses.includes('Killed'),
              survived: observed.cleanStatuses.includes('Survived'),
              noCoverage: observed.cleanStatuses.includes('NoCoverage'),
            },
            cleanHasMutants: cleanCount > 0,
            cleanDuplicateIds: observed.cleanDuplicateIds,
            shardCount: observed.shardCount,
            planExitCode: observed.planExitCode,
            shardExitCodes: observed.shardExitCodes,
            mergeExitCode: observed.mergeExitCode,
            disagreements: [observed.sharded, observed.resumed, observed.warm].map((check) =>
              check.disagreements.map((disagreement) => disagreement.message)
            ),
            mutantCounts: [observed.sharded, observed.resumed, observed.warm].map((check) => check.count),
            resumedKilledAfterSettled: observed.resumedKilledAfterSettled,
            resumedSettledMutantsPositive: observed.resumedSettledMutants > 0,
            resumedReusedSettled: observed.resumedReusedCount > 0,
            resumedReusedAllSettled: observed.resumedReusedCount === observed.resumedSettledMutants,
            resumedRefusals: observed.resumedRefusals,
            warmReused: observed.warmReused,
            warmRan: observed.warmRan,
            warmPartition: observed.warmReused + observed.warmRan,
            warmRefusals: observed.warmRefusals,
          }).toEqual({
            cleanStatusesPresent: { killed: true, survived: true, noCoverage: true },
            cleanHasMutants: true,
            cleanDuplicateIds: [],
            shardCount: 2,
            planExitCode: 0,
            shardExitCodes: [0, 0],
            mergeExitCode: 0,
            disagreements: [[], [], []],
            mutantCounts: [cleanCount, cleanCount, cleanCount],
            resumedKilledAfterSettled: true,
            resumedSettledMutantsPositive: true,
            resumedReusedSettled: true,
            resumedReusedAllSettled: true,
            resumedRefusals: expectedResumedRefusals,
            warmReused: cleanCount - observed.warmRan,
            warmRan: observed.warmRefusedTotal,
            warmPartition: cleanCount,
            warmRefusals: [['decidedPerRun', 1]],
          })
        }),
      ),
    )

    scenario(
      'The suite refuses a changed verdict, a missing id, an extra id and a doubled id by name',
      Gherkin.Do.pipe(
        Given('a fixed project with no prior state')('fixture', () => prepareRoot()),
        When('a clean run writes a report and each disagreement is planted in a copied report')(
          'observed',
          (s) => observePlanted(s.fixture),
        ),
        Then('the comparison accepts the clean report and refuses every planted copy, naming the mutant')((
          s,
          expect,
        ) => {
          const observed = s.observed
          return expect({
            cleanAgrees: observed.cleanAgrees,
            cleanDuplicates: observed.cleanDuplicates,
            cases: observed.cases.map((entry) => ({
              kind: entry.kind,
              refused: entry.disagreements.length > 0,
              kinds: entry.disagreements.map((disagreement) => disagreement.kind),
              namesMutant: entry.disagreements.every((disagreement) => disagreement.message.includes(entry.id)),
            })),
          }).toEqual({
            cleanAgrees: true,
            cleanDuplicates: [],
            cases: [
              { kind: 'changed', refused: true, kinds: ['changed'], namesMutant: true },
              { kind: 'missing', refused: true, kinds: ['missing'], namesMutant: true },
              { kind: 'extra', refused: true, kinds: ['extra'], namesMutant: true },
              { kind: 'duplicate', refused: true, kinds: ['duplicate'], namesMutant: true },
            ],
          })
        }),
      ),
    )
  })
