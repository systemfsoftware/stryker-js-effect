import { Gherkin, Given, it, makeFeature, Then, When } from '@systemfsoftware/effect-gherkin-spec'
import { RunEvent, ShardPlan } from '@systemfsoftware/stryker-js-cli-contract'
import {
  compareVerdictReports,
  IntegrationHarnessLive,
  parseVerdictReport,
  plantReportDisagreement,
  rememberableSettledMutantIdsOfCheckpoint,
  runStryker,
  runStrykerGuest,
  type StrykerGuestOutput,
  type StrykerRunOutput,
  type VerdictDisagreement,
} from '@systemfsoftware/stryker-test-harness'
import * as Arr from 'effect/Array'
import * as Effect from 'effect/Effect'
import * as Option from 'effect/Option'
import * as Order from 'effect/Order'
import * as S from 'effect/Schema'

const Feature = makeFeature({ it })

const FIXTURE = 'run-agreement-fixture'
const FIXTURE_URL = new URL('../../fixtures/run-agreement-fixture', import.meta.url)
const ARTIFACT_DIRECTORY = 'artifacts'
const REPORT_FILE = 'reports/mutation/mutation.json'
const FEATURE_TIMEOUT_MILLIS = 600_000

const MODES_SCRIPT = `
set -u
ART=artifacts
rm -rf "$ART"
mkdir -p "$ART"

copy_if_exists() {
  if [ -f "$1" ]; then
    cp "$1" "$2"
  fi
}

rm -rf reports plan.json executions.log
: > .hold-release
node node_modules/.bin/stryker run --concurrency 2 > "$ART/clean.stdout" 2> "$ART/clean.stderr"
echo $? > "$ART/clean.exit"
copy_if_exists reports/mutation/mutation.json "$ART/clean-report.json"
node node_modules/.bin/stryker run --concurrency 2 > "$ART/warm.stdout" 2> "$ART/warm.stderr"
echo $? > "$ART/warm.exit"
copy_if_exists reports/mutation/mutation.json "$ART/warm-report.json"

rm -rf reports plan.json executions.log
: > .hold-release
node node_modules/.bin/stryker plan --target-seconds 0.001 --max-shards 2 --projects . --out plan.json > "$ART/plan.stdout" 2> "$ART/plan.stderr"
PLAN_EXIT=$?
echo "$PLAN_EXIT" > "$ART/plan.exit"
copy_if_exists plan.json "$ART/plan.json"
SHARDS=$(node -e 'try { const plan = require("./plan.json"); process.stdout.write(String(Array.isArray(plan.shards) ? plan.shards.length : 0)) } catch { process.stdout.write("0") }')
: > "$ART/shard-exits.txt"
echo 1 > "$ART/merge.exit"
if [ "$PLAN_EXIT" -eq 0 ] && [ "$SHARDS" -gt 0 ]; then
  i=1
  while [ "$i" -le "$SHARDS" ]; do
    node node_modules/.bin/stryker run --plan plan.json --shard "$i/$SHARDS" --out "reports/shard-$i" --concurrency 2 > "$ART/shard-$i.stdout" 2> "$ART/shard-$i.stderr"
    echo $? >> "$ART/shard-exits.txt"
    i=$((i + 1))
  done
  DIRS=""
  i=1
  while [ "$i" -le "$SHARDS" ]; do
    DIRS="$DIRS reports/shard-$i"
    i=$((i + 1))
  done
  node node_modules/.bin/stryker merge --plan plan.json $DIRS --out reports/mutation > "$ART/merge.stdout" 2> "$ART/merge.stderr"
  echo $? > "$ART/merge.exit"
  copy_if_exists reports/mutation/mutation.json "$ART/sharded-report.json"
fi

rm -rf reports plan.json executions.log
rm -f .hold-release
node node_modules/.bin/stryker run --concurrency 2 > "$ART/resumed-killed.stdout" 2> "$ART/resumed-killed.stderr" &
PID=$!
if ! node <<'WAIT_FOR_SETTLED'
const fs = require('node:fs')
const path = require('node:path')
const checkpoint = path.join(process.cwd(), 'reports', 'main.json')
const settled = () => {
  try {
    const report = JSON.parse(fs.readFileSync(checkpoint, 'utf8'))
    return Object.values(report.files ?? {}).some((file) =>
      (file.mutants ?? []).some((mutant) =>
        mutant.status !== 'Pending' && (mutant.subsumption === undefined || mutant.subsumption === null)
      )
    )
  } catch {
    return false
  }
}
let finished = false
let rootWatcher
let reportsWatcher
let guard
const finish = (code) => {
  if (finished) return
  finished = true
  clearTimeout(guard)
  rootWatcher?.close()
  reportsWatcher?.close()
  process.exit(code)
}
const check = () => {
  if (!finished && settled()) finish(0)
}
const watchReports = () => {
  if (reportsWatcher !== undefined) return
  try {
    reportsWatcher = fs.watch(path.dirname(checkpoint), check)
  } catch {
    return
  }
  check()
}
rootWatcher = fs.watch(process.cwd(), (_event, name) => {
  if (name == null || String(name) === 'reports') watchReports()
})
guard = setTimeout(() => finish(1), 180000)
watchReports()
check()
WAIT_FOR_SETTLED
then
  echo no > "$ART/resumed-kill-settled.txt"
else
  echo yes > "$ART/resumed-kill-settled.txt"
fi
copy_if_exists reports/main.json "$ART/resumed-checkpoint.json"
BEFORE=absent
if [ -e reports/mutation/mutation.json ]; then
  BEFORE=present
fi
echo "$BEFORE" > "$ART/resumed-report-before-kill.txt"
kill -9 "$PID" 2>/dev/null || true
wait "$PID" 2>/dev/null || true
: > .hold-release
node node_modules/.bin/stryker run --concurrency 2 > "$ART/resumed.stdout" 2> "$ART/resumed.stderr"
echo $? > "$ART/resumed.exit"
copy_if_exists reports/mutation/mutation.json "$ART/resumed-report.json"
exit 0
`

const artifactOf = (name: string): string => `${ARTIFACT_DIRECTORY}/${name}`

const readArtifact = (output: StrykerGuestOutput, name: string) => output.readFile(artifactOf(name)).pipe(Effect.orDie)

const readOptionalArtifact = (output: StrykerGuestOutput, name: string) =>
  output.readFile(artifactOf(name)).pipe(Effect.orElseSucceed(() => ''))

const requireExitCode = (
  label: string,
  exitCode: number,
  stdout: string,
  stderr: string,
): Effect.Effect<number, never> =>
  exitCode === 0
    ? Effect.succeed(exitCode)
    : Effect.die(new Error(`${label} exited ${exitCode}: ${(stdout + stderr).slice(-4000)}`))

const requireExitText = (
  label: string,
  exitText: string,
  stdout: string,
  stderr: string,
): Effect.Effect<number, never> => requireExitCode(label, Number.parseInt(exitText.trim(), 10), stdout, stderr)

const decodeEvent = S.decodeOption(S.fromJsonString(RunEvent.RunEvent))

const eventsOf = (text: string): readonly RunEvent.RunEvent[] =>
  text.split('\n').flatMap((line) => Option.toArray(decodeEvent(line.trim())))

const reuseOf = (text: string): RunEvent.ReuseReported | undefined =>
  Option.getOrUndefined(
    Arr.head(
      eventsOf(text).flatMap((event) => S.is(RunEvent.ReuseReported)(event) ? [event] : []),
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

interface ModeCheck {
  readonly label: string
  readonly count: number
  readonly disagreements: readonly VerdictDisagreement[]
}

const checkMode = (label: string, cleanText: string, candidateText: string): ModeCheck => {
  const parsed = parseVerdictReport(candidateText)
  const disagreements = compareVerdictReports(cleanText, candidateText)
  return { label, count: parsed.verdicts.length, disagreements }
}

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
}

const observeAllModes = (output: StrykerGuestOutput): Effect.Effect<AgreementObservation, never> =>
  Effect.gen(function*() {
    const cleanStdout = yield* readArtifact(output, 'clean.stdout')
    const cleanStderr = yield* readArtifact(output, 'clean.stderr')
    yield* requireExitText('clean', yield* readArtifact(output, 'clean.exit'), cleanStdout, cleanStderr)
    const cleanText = yield* readArtifact(output, 'clean-report.json')
    const clean = parseVerdictReport(cleanText)

    const planStdout = yield* readArtifact(output, 'plan.stdout')
    const planStderr = yield* readArtifact(output, 'plan.stderr')
    const planExit = yield* requireExitText('plan', yield* readArtifact(output, 'plan.exit'), planStdout, planStderr)
    const plan = Option.getOrThrowWith(
      S.decodeOption(S.fromJsonString(ShardPlan))(yield* readArtifact(output, 'plan.json')),
      () => new Error('plan.json is not a shard plan'),
    )
    const shardExitTexts = (yield* readArtifact(output, 'shard-exits.txt'))
      .split('\n')
      .filter((line) => line.trim().length > 0)
    const shardExitCodes: number[] = []
    for (const [index, exitText] of shardExitTexts.entries()) {
      const shard = plan.shards[index]
      if (shard === undefined) {
        return yield* Effect.die(new Error(`shard exit ${index + 1} has no matching shard in plan.json`))
      }
      const shardStdout = yield* readArtifact(output, `shard-${shard.index}.stdout`)
      const shardStderr = yield* readArtifact(output, `shard-${shard.index}.stderr`)
      shardExitCodes.push(
        yield* requireExitText(`shard ${shard.index}/${shard.count}`, exitText, shardStdout, shardStderr),
      )
    }
    const mergeStdout = yield* readArtifact(output, 'merge.stdout')
    const mergeStderr = yield* readArtifact(output, 'merge.stderr')
    const mergeExit = yield* requireExitText(
      'merge',
      yield* readArtifact(output, 'merge.exit'),
      mergeStdout,
      mergeStderr,
    )
    const sharded = checkMode('sharded', cleanText, yield* readArtifact(output, 'sharded-report.json'))

    const killSettled = (yield* readArtifact(output, 'resumed-kill-settled.txt')).trim()
    const beforeKill = (yield* readArtifact(output, 'resumed-report-before-kill.txt')).trim()
    const checkpointText = yield* readOptionalArtifact(output, 'resumed-checkpoint.json')
    const settledBeforeKill = rememberableSettledMutantIdsOfCheckpoint(checkpointText)
    const finishedBeforeKill = beforeKill === 'present'
    const resumedStdout = yield* readArtifact(output, 'resumed.stdout')
    const resumedStderr = yield* readArtifact(output, 'resumed.stderr')
    yield* requireExitText('resumed', yield* readArtifact(output, 'resumed.exit'), resumedStdout, resumedStderr)
    const resumed = checkMode('resumed', cleanText, yield* readArtifact(output, 'resumed-report.json'))
    const resumedReuse = reuseOf(resumedStdout)
    const resumedRefusals = refusalEntriesOf(resumedReuse)

    const warmStdout = yield* readArtifact(output, 'warm.stdout')
    const warmStderr = yield* readArtifact(output, 'warm.stderr')
    yield* requireExitText('warm run', yield* readArtifact(output, 'warm.exit'), warmStdout, warmStderr)
    const warm = checkMode('warm', cleanText, yield* readArtifact(output, 'warm-report.json'))
    const warmReuse = reuseOf(warmStdout)
    const warmRefusals = refusalEntriesOf(warmReuse)

    return {
      cleanStatuses: Arr.sort(Arr.dedupe(clean.verdicts.map((verdict) => verdict.status)), Order.String),
      cleanMutantCount: clean.verdicts.length,
      cleanDuplicateIds: clean.duplicateIds,
      shardCount: plan.shards.length,
      planExitCode: planExit,
      shardExitCodes,
      mergeExitCode: mergeExit,
      sharded,
      resumed,
      warm,
      resumedKilledAfterSettled: killSettled === 'yes' && !finishedBeforeKill && settledBeforeKill.length > 0,
      resumedSettledMutants: settledBeforeKill.length,
      resumedReusedCount: resumedReuse?.reused ?? -1,
      resumedRefusals,
      warmReused: warmReuse?.reused ?? -1,
      warmRan: warmReuse?.ran ?? -1,
      warmRefusedTotal: warmRefusals.reduce((total, [, count]) => total + count, 0),
      warmRefusals,
    }
  })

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

const observePlanted = (output: StrykerRunOutput): Effect.Effect<PlantedObservation, never> =>
  Effect.gen(function*() {
    const result = output.result
    yield* requireExitCode('clean', result.exitCode, result.stdout, result.stderr)
    const cleanText = yield* output.readFile(REPORT_FILE).pipe(Effect.orDie)
    const parsed = parseVerdictReport(cleanText)
    const target = Option.getOrThrowWith(
      Arr.head(parsed.verdicts),
      () => new Error('the clean report holds no mutant to plant a disagreement against'),
    )
    const kinds = ['changed', 'missing', 'extra', 'duplicate'] as const
    const cases: PlantedCase[] = []
    for (const kind of kinds) {
      const planted = yield* plantReportDisagreement({ reportText: cleanText, kind, targetId: target.id })
      cases.push({
        kind,
        id: planted.id,
        disagreements: compareVerdictReports(cleanText, planted.text),
      })
    }
    return {
      cleanAgrees: compareVerdictReports(cleanText, cleanText).length === 0,
      cleanDuplicates: parsed.duplicateIds,
      cases,
    }
  })

Feature('Run-agreement across clean, sharded, resumed and warm runs', { timeout: FEATURE_TIMEOUT_MILLIS })
  .withLayer(IntegrationHarnessLive)
  .live('runs the packed CLI as a host process over one cloned fixture workspace')
  .body(({ scenario }) => {
    scenario(
      'Sharded, resumed and warm runs report the same mutant ids and verdicts as a clean run',
      Gherkin.Do.pipe(
        Given('the run-agreement fixture starts with no prior state')('fixture', () => Effect.succeed(FIXTURE_URL)),
        When('clean, sharded, resumed and warm runs execute in one cloned fixture workspace')(
          'observed',
          (s) =>
            Effect.gen(function*() {
              const session = yield* runStrykerGuest({
                fixture: s.fixture,
                label: FIXTURE,
                argv: ['sh', '-c', MODES_SCRIPT],
              })
              return yield* observeAllModes(session.output)
            }),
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
        Given('the run-agreement fixture starts with no prior state')('fixture', () => Effect.succeed(FIXTURE_URL)),
        When('a clean run writes a report and each disagreement is planted against a copy')(
          'observed',
          (s) =>
            Effect.gen(function*() {
              const session = yield* runStryker({
                fixture: s.fixture,
                label: FIXTURE,
                args: ['run'],
              })
              return yield* observePlanted(session.output)
            }),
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
