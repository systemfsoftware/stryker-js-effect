import { NodeFileSystem, NodePath } from '@effect/platform-node'
import { Engine } from '@systemfsoftware/stryker-js'
import { RunEvent } from '@systemfsoftware/stryker-js-cli-contract'
import { type Options } from '@systemfsoftware/stryker-js-plugin-interface'
import * as Cause from 'effect/Cause'
import * as Effect from 'effect/Effect'
import * as Exit from 'effect/Exit'
import * as FileSystem from 'effect/FileSystem'
import * as Layer from 'effect/Layer'
import * as Logger from 'effect/Logger'
import * as Match from 'effect/Match'
import * as Option from 'effect/Option'
import * as Path from 'effect/Path'
import type { PlatformError } from 'effect/PlatformError'
import type * as ChildProcessSpawner from 'effect/process/ChildProcessSpawner'
import * as Queue from 'effect/Queue'
import * as S from 'effect/Schema'

import { childEventsOf, childFailureDetailOf, runBuiltCli, withTemporaryConfig } from './child-cli.js'
import {
  copyTemplate,
  copyTemplateInto,
  firstRunMetaPath,
  firstRunProjectPath,
  PreparedRunError,
  type PreparedRunKey,
  preparedRunKeyOf,
  restoreFirstRunProject,
  saveFirstRunProject,
  writeFilesTo,
} from './fixture-store.js'
import { type ReusableReport, reusableReportOf } from './reusable-report.schema.js'

export const SOURCE = [
  'export const add = (left: number, right: number): number => left + right',
  'export const label = (): string => "value"',
  '',
].join('\n')

export const LOGGING_SOURCE = "export const log = (value: number): void => console.log('value', value)\n"

export interface ReasonedMutant {
  readonly status: string
  readonly statusReason?: string | null | undefined
}

export const ignoredReasonsOf = (mutants: ReadonlyArray<ReasonedMutant>): readonly string[] =>
  mutants.filter((mutant) => mutant.status === 'Ignored').map((mutant) => mutant.statusReason ?? '').sort()

const environmentFor = (directory: string): Engine.RunEnvironmentShape => ({
  runId: '01ARZ3NDEKTSV4RRFFQ69G5FAV',
  resolvedMode: { mode: 'machine', signal: 'flag', stdoutIsTTY: false },
  runStartedAt: 0,
  basePath: directory,
  builtinReporters: {},
  allowConsoleColors: false,
})

export interface RecordedMutant {
  readonly id: string
  readonly status: string
  readonly statusReason?: string | undefined
  readonly remembered?: boolean | undefined
}

export const mutantsOf = (text: string): readonly RecordedMutant[] =>
  Option.match(S.decodeOption(S.fromJsonString(Engine.IncrementalReportSchema))(text), {
    onNone: () => [],
    onSome: (value) => Object.values(value.files).flatMap((file) => file.mutants),
  })

const mutantIdsInOf = (report: ReusableReport, file: string): readonly string[] =>
  (report.files[file]?.mutants ?? []).map((mutant) => mutant.id)

export const staticIdsOf = (report: ReusableReport): ReadonlySet<string> =>
  new Set(
    Object.entries(report.dryRunCoverage?.mutantCoverage?.static ?? {})
      .filter(([, count]) => count > 0)
      .map(([id]) => id),
  )

export const fileOfCoverageKey = (key: string): string => key.split('#', 1)[0] ?? key

const coveringFilesOf = (report: ReusableReport, mutantId: string): ReadonlySet<string> =>
  new Set(
    Object.entries(report.dryRunCoverage?.mutantCoverage?.perTest ?? {})
      .filter(([, coverage]) => (coverage[mutantId] ?? 0) > 0)
      .map(([testId]) => fileOfCoverageKey(testId)),
  )

interface ObservationBase {
  readonly events: ReadonlyArray<RunEvent.RunEvent>
  readonly reuse: RunEvent.ReuseReported | undefined
  readonly verdict: RunEvent.VerdictReached | undefined
  readonly mutants: readonly RecordedMutant[]
}

export interface PreparedRunObservation extends ObservationBase {
  readonly incrementalText: string
}

export interface RunObservation extends ObservationBase {
  readonly exitSuccess: boolean
  readonly incrementalText: Option.Option<string>
}

interface RunAttempt {
  readonly exit: Exit.Exit<Engine.MutationTestDone, Engine.StageError>
  readonly events: ReadonlyArray<RunEvent.RunEvent>
  readonly reuse: RunEvent.ReuseReported | undefined
  readonly verdict: RunEvent.VerdictReached | undefined
  readonly incrementalText: Option.Option<string>
}

const readIncrementalText = (
  file: string,
): Effect.Effect<Option.Option<string>, PlatformError, FileSystem.FileSystem> =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    return yield* fs.readFileString(file).pipe(
      Effect.asSome,
      Effect.catchTag('PlatformError', (error) =>
        Match.value(error.reason).pipe(
          Match.tag('NotFound', () => Effect.succeedNone),
          Match.orElse(() => Effect.fail(error)),
        )),
    )
  })

export const filePorts = Layer.mergeAll(NodeFileSystem.layer, NodePath.layer)

export const lineCountOf = (file: string): Effect.Effect<number, never, FileSystem.FileSystem> =>
  FileSystem.FileSystem.pipe(
    Effect.flatMap((fs) => fs.readFileString(file)),
    Effect.map((text) => text.split('\n').filter((line) => line.length > 0).length),
    Effect.orElseSucceed(() => 0),
  )

export const writeFixture = (
  files: ReadonlyArray<readonly [string, string]>,
): Effect.Effect<string, never, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function*() {
    const root = yield* copyTemplate('base/empty')
    yield* writeFilesTo(root, files)
    return root
  })

export const removeFixture = (root: string): Effect.Effect<void, never, never> =>
  Effect.provide(
    Effect.orDie(
      Effect.flatMap(FileSystem.FileSystem, (fs) => fs.remove(root, { recursive: true, force: true })),
    ),
    filePorts,
  )

const attemptRun = (
  root: string,
  options: Options.PartialStrykerOptions,
): Effect.Effect<RunAttempt, never, never> =>
  Effect.gen(function*() {
    const path = yield* Path.Path
    const queue = yield* Queue.bounded<RunEvent.RunEvent, Cause.Done>(RunEvent.RunEvent.QUEUE_BOUND)
    const ports = Engine.nodePlatformLayer
    const runLayer = Layer.merge(
      Layer.provide(Engine.RunEnvironment.layerStage(environmentFor(root), queue), ports),
      ports,
    )
    const exit = yield* Engine.mutationTestCell
      .run({ cliOptions: options, targetMutatePatterns: undefined })
      .pipe(Effect.provide(runLayer), Effect.scoped, Effect.exit)
    const events = [
      ...(yield* Queue.end(queue).pipe(
        Effect.andThen(Queue.takeAll(queue)),
        Effect.orElseSucceed((): ReadonlyArray<RunEvent.RunEvent> => []),
      )),
    ]
    const incrementalText = yield* readIncrementalText(path.join(root, 'reports', 'main.json'))
    const reuse = events.find((event): event is RunEvent.ReuseReported => S.is(RunEvent.ReuseReported)(event))
    const verdict = events.find((event): event is RunEvent.VerdictReached => S.is(RunEvent.VerdictReached)(event))
    return { exit, events, reuse, verdict, incrementalText }
  }).pipe(Effect.provide(filePorts), Effect.orDie)

const observationOf = (attempt: RunAttempt): RunObservation => ({
  exitSuccess: Exit.isSuccess(attempt.exit),
  events: attempt.events,
  reuse: attempt.reuse,
  verdict: attempt.verdict,
  mutants: Option.match(attempt.incrementalText, { onNone: (): readonly RecordedMutant[] => [], onSome: mutantsOf }),
  incrementalText: attempt.incrementalText,
})

const runOnce = (
  root: string,
  options: Options.PartialStrykerOptions,
): Effect.Effect<RunObservation, never, never> => attemptRun(root, options).pipe(Effect.map(observationOf))

const preparedRunOf = (
  key: IncrementalVariantKey,
  root: string,
  options: Options.PartialStrykerOptions,
): Effect.Effect<
  PreparedRunObservation,
  never,
  FileSystem.FileSystem | Path.Path | ChildProcessSpawner.ChildProcessSpawner
> =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const result = yield* withTemporaryConfig(root, options, (configFile) =>
      runBuiltCli({ root, args: ['run', configFile] }))
    if (result.exitCode !== 0) {
      return yield* Effect.die(
        new Error(
          `prepared incremental variant ${key} failed with exit code ${result.exitCode}: ${
            childFailureDetailOf(result)
          }`,
        ),
      )
    }
    const events = yield* childEventsOf(result, `prepared incremental variant ${key}`)
    const reportPath = path.join(root, 'reports', 'main.json')
    if (!(yield* fs.exists(reportPath))) {
      return yield* Effect.die(
        new Error(`prepared incremental variant ${key} wrote no incremental report at ${reportPath}`),
      )
    }
    const incrementalText = yield* fs.readFileString(reportPath).pipe(Effect.orDie)
    const reuse = events.find((event): event is RunEvent.ReuseReported => S.is(RunEvent.ReuseReported)(event))
    const verdict = events.find((event): event is RunEvent.VerdictReached => S.is(RunEvent.VerdictReached)(event))
    return {
      events,
      reuse,
      verdict,
      mutants: mutantsOf(incrementalText),
      incrementalText,
    }
  }).pipe(Effect.orDie)

const optionsOf = (
  root: string,
  extras: Partial<Options.PartialStrykerOptions> = {},
): Options.PartialStrykerOptions => ({
  testRunner: 'command',
  commandRunner: { command: 'true' },
  coverageAnalysis: 'off',
  reporters: [],
  mutate: ['src/**/*.ts'],
  checkers: [],
  cleanTempDir: 'always',
  incremental: true,
  incrementalFile: `${root}/reports/main.json`,
  ...extras,
})

export const ZERO_REFUSALS = {
  semanticsChanged: 0,
  policyChanged: 0,
  runInputsChanged: 0,
  closureChanged: 0,
  closureAnalysisFailed: 0,
  programChanged: 0,
  flakyDependency: 0,
  timeoutUnreproduced: 0,
  noPriorRecord: 0,
  decidedPerRun: 0,
}

export const VM_PACKAGE_SOURCE = '{ "type": "commonjs" }\n'

export const VM_MATH_SOURCE = [
  'function add(left, right) {',
  '  return left + right;',
  '}',
  '',
  'module.exports = { add };',
  '',
].join('\n')

export const VM_OTHER_SOURCE = [
  'function label() {',
  "  return 'left' + 'right';",
  '}',
  '',
  'module.exports = { label };',
  '',
].join('\n')

export const VM_PASSING_TEST = [
  "import { test } from 'vitest'",
  "import math from '../src/math.js'",
  '',
  "test('executes add without asserting on its result', () => {",
  '  math.add(1, 2)',
  '})',
  '',
].join('\n')

export const VM_KILLING_TEST = [
  "import { expect, test } from 'vitest'",
  "import math from '../src/math.js'",
  '',
  "test('adds two numbers', () => {",
  '  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50)',
  '  expect(math.add(1, 2)).toBe(3)',
  '})',
  '',
].join('\n')

export const VM_OTHER_TEST = [
  "import { test } from 'vitest'",
  "import other from '../src/other.js'",
  '',
  "test('touches label', () => {",
  '  other.label()',
  '})',
  '',
].join('\n')

export const VM_LEFT_TEST = [
  "import { expect, test } from 'vitest'",
  "import { add } from '../src/left.mjs'",
  "import { offset } from './left-helper.mjs'",
  '',
  "test('adds two numbers', () => {",
  '  expect(add(1, 2) + offset()).toBe(3)',
  '})',
  '',
].join('\n')

export const VM_LEFT_SOURCE = [
  'export function add(left, right) {',
  '  return left + right',
  '}',
  '',
].join('\n')

export const VM_LEFT_HELPER_SOURCE = 'export const offset = () => 0\n'

export const VM_RIGHT_TEST = [
  "import { expect, test } from 'vitest'",
  "import { label } from '../src/right.mjs'",
  '',
  "test('labels', () => {",
  "  expect(label()).toBe('leftright')",
  '})',
  '',
].join('\n')

export const VM_RIGHT_SOURCE = [
  'export function label() {',
  "  return 'left' + 'right'",
  '}',
  '',
].join('\n')

export const VM_TOUCHING_TEST = [
  "import { test } from 'vitest'",
  "import { add } from '../src/target.mjs'",
  '',
  "test('touches add', () => {",
  '  add(1, 2)',
  '})',
  '',
].join('\n')

export const VM_ADDING_TEST = [
  "import { expect, test } from 'vitest'",
  "import { add } from '../src/target.mjs'",
  '',
  "test('adds two numbers', () => {",
  '  expect(add(1, 2)).toBe(3)',
  '})',
  '',
].join('\n')

export const VM_REACH_LEFT_SOURCE = [
  "import { offset } from './left-helper.mjs'",
  '',
  'export const base = 1 + 1',
  'export const shifted = () => base + offset()',
  '',
].join('\n')

export const VM_REACH_LEFT_HELPER_SOURCE = 'export const offset = () => 0\n'

export const VM_REACH_LEFT_TEST = [
  "import { expect, test } from 'vitest'",
  "import { base } from '../src/left.mjs'",
  '',
  "test('the module-level base is two', () => {",
  '  expect(base).toBe(2)',
  '})',
  '',
].join('\n')

export const VM_REACH_RIGHT_SOURCE = [
  'export function label() {',
  "  return 'left' + 'right'",
  '}',
  '',
].join('\n')

export const VM_REACH_RIGHT_TEST = [
  "import { expect, test } from 'vitest'",
  "import { label } from '../src/right.mjs'",
  '',
  "test('labels', () => {",
  "  expect(label()).toBe('leftright')",
  '})',
  '',
].join('\n')

export const VM_REACH_LOADER_TEST = [
  "import { expect, test } from 'vitest'",
  '',
  'const load = (name) => import(name)',
  '',
  "test('loads a module whose address only exists at runtime', async () => {",
  "  const loaded = await load('data:text/javascript,export default 1')",
  '  expect(loaded.default).toBe(1)',
  '})',
  '',
].join('\n')

export const VM_WIRE_LEFT_SOURCE = [
  'export const base = 1 + 1',
  'export const add = (left, right) => left + right',
  '',
].join('\n')

export const VM_WIRE_PLUGIN_SOURCE = 'export const plugin = 1\n'
export const VM_WIRE_UNRELATED_SOURCE = 'export const untouched = () => 0\n'

export const VM_WIRE_LOADER_TEST = [
  "import { expect, test } from 'vitest'",
  "import { add, base } from '../src/left.mjs'",
  '',
  'const load = (name) => import(name)',
  '',
  "test('the module-level base is two and the runtime plugin loads', async () => {",
  '  expect(base).toBe(2)',
  '  expect(add(1, 2)).toBe(3)',
  "  const plugin = await load(new URL('../src/plugin.mjs', import.meta.url).href)",
  '  expect(plugin.plugin).toBe(1)',
  '})',
  '',
].join('\n')

export const VM_WIRE_DATA_LOADER_TEST = [
  "import { expect, test } from 'vitest'",
  "import { add, base } from '../src/left.mjs'",
  '',
  'const load = (name) => import(name)',
  '',
  "test('the module-level base is two and the runtime module loads', async () => {",
  '  expect(base).toBe(2)',
  '  expect(add(1, 2)).toBe(3)',
  "  const loaded = await load('data:text/javascript,export default 1')",
  '  expect(loaded.default).toBe(1)',
  '})',
  '',
].join('\n')

export const VM_UNREACHED_SOURCE = 'export const untouched = () => 0\n'

export const writeVmFixture = (
  files: ReadonlyArray<readonly [string, string]>,
): Effect.Effect<string, never, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function*() {
    const root = yield* copyTemplate('base/modules-entries-link')
    yield* writeFilesTo(root, files)
    return root
  })

const vmOptionsOf = (
  root: string,
  extras: Partial<Options.PartialStrykerOptions> = {},
): Options.PartialStrykerOptions => ({
  testRunner: 'vm',
  testFiles: ['test/**/*.mjs'],
  mutate: ['src/**/*.js'],
  reporters: [],
  checkers: [],
  concurrency: 1,
  cleanTempDir: 'always',
  incremental: true,
  incrementalFile: `${root}/reports/main.json`,
  ...extras,
})

export interface CostedMutant {
  readonly id: string
  readonly status: string
  readonly static: boolean
  readonly testsExecuted: number
}

export const costedMutantsOf = (events: ReadonlyArray<RunEvent.RunEvent>): readonly CostedMutant[] =>
  events.flatMap((event) =>
    S.is(RunEvent.RunMutantTested)(event)
      ? [{
        id: event.id,
        status: event.status,
        static: event.static,
        testsExecuted: event.cost?.testsExecuted ?? 0,
      }]
      : []
  )

export const asWrittenByAnotherEngine = (text: string): string =>
  Option.getOrElse(
    Option.flatMap(
      S.decodeOption(S.fromJsonString(S.Record(S.String, S.Unknown)))(text),
      (report) =>
        S.encodeOption(S.fromJsonString(S.Record(S.String, S.Unknown)))({
          ...report,
          engineDigest: 'a-digest-no-installed-engine-has',
        }),
    ),
    () => text,
  )

export const asWrittenUnderOlderLayout = (text: string): string =>
  Option.getOrElse(
    Option.flatMap(
      S.decodeOption(S.fromJsonString(S.Record(S.String, S.Unknown)))(text),
      (report) =>
        S.encodeOption(S.fromJsonString(S.Record(S.String, S.Unknown)))({
          ...report,
          incrementalVersion: '4',
        }),
    ),
    () => text,
  )

export interface LogEntry {
  readonly level: string
  readonly text: string
}

export const capturingLogger = (logs: Array<LogEntry>): Layer.Layer<never> =>
  Logger.layer([
    Logger.make((entry) => {
      logs.push({ level: entry.logLevel, text: [entry.message].flat().map(String).join(' ') })
    }),
  ])

const killerNamesOf = (text: string, mutantIds: ReadonlySet<string>): readonly string[] =>
  Option.getOrElse(
    Option.map(S.decodeOption(S.fromJsonString(Engine.IncrementalReportSchema))(text), (report) => {
      const testFiles = report.testFiles ?? {}
      const runnerIdByPosition = Object.fromEntries(
        Object.entries(testFiles).flatMap(([file, entry]) =>
          entry.tests.map((test) => [test.id, `${file}#${test.name}`] as const)
        ),
      )
      return Object.values(report.files)
        .flatMap((file) => file.mutants)
        .filter((mutant) => mutantIds.has(mutant.id))
        .flatMap((mutant) => [...(mutant.killedBy ?? [])])
        .map((id) => runnerIdByPosition[id] ?? id)
    }),
    (): readonly string[] => [],
  )

export const statusesOf = (mutants: readonly RecordedMutant[]): readonly string[] =>
  [...mutants].sort((left, right) => left.id.localeCompare(right.id)).map((mutant) => `${mutant.id}:${mutant.status}`)

export const reportKeysOf = <A>(record: Readonly<Record<string, A>> | undefined): readonly string[] =>
  Option.match(Option.fromNullishOr(record), {
    onNone: (): readonly string[] => [],
    onSome: (present) => Object.keys(present),
  })

export const statusMapOf = (mutants: readonly RecordedMutant[]): ReadonlyMap<string, string> =>
  new Map(mutants.map((mutant) => [mutant.id, mutant.status]))

const flippedToKilled = (
  firstStatuses: ReadonlyMap<string, string>,
  secondStatuses: ReadonlyMap<string, string>,
): boolean => [...firstStatuses].some(([id, status]) => status === 'Survived' && secondStatuses.get(id) === 'Killed')

const survivedAfterKilled = (
  firstStatuses: ReadonlyMap<string, string>,
  secondStatuses: ReadonlyMap<string, string>,
): boolean => [...secondStatuses].some(([id, status]) => status === 'Survived' && firstStatuses.get(id) === 'Killed')

export interface ReuseVariation {
  readonly first: PreparedRunObservation
  readonly second: RunObservation
}

export const NEW_TEST_MEASURED = {
  newTestDiscovered: true,
  newTestCovered: true,
  dryRunDigestMoved: true,
  flippedToKilled: true,
  noVerdictRegressed: true,
}

const requiredIncrementalText = (
  observation: RunObservation | PreparedRunObservation,
  what: string,
): string =>
  typeof observation.incrementalText === 'string'
    ? observation.incrementalText
    : Option.getOrThrowWith(
      observation.incrementalText,
      () => new Error(`the ${what} run produced no incremental report`),
    )

export const newTestOutcomeOf = (variation: ReuseVariation) => {
  const report = reusableReportOf(requiredIncrementalText(variation.second, 'second'))
  const firstReport = reusableReportOf(requiredIncrementalText(variation.first, 'first'))
  const coverageFiles = reportKeysOf(report?.dryRunCoverage?.mutantCoverage?.perTest).map(fileOfCoverageKey)
  const firstStatuses = statusMapOf(variation.first.mutants)
  const secondStatuses = statusMapOf(variation.second.mutants)
  return {
    newTestDiscovered: reportKeysOf(report?.testFiles).includes('test/second.test.mjs'),
    newTestCovered: coverageFiles.includes('test/second.test.mjs'),
    dryRunDigestMoved: firstReport?.dryRunCoverage?.testClosureDigest !== undefined &&
      firstReport.dryRunCoverage.testClosureDigest !== report?.dryRunCoverage?.testClosureDigest,
    flippedToKilled: flippedToKilled(firstStatuses, secondStatuses),
    noVerdictRegressed: !survivedAfterKilled(firstStatuses, secondStatuses),
  }
}

export const mutantIdsInReport = (
  input: { readonly report: ReusableReport; readonly file: string },
): readonly string[] => mutantIdsInOf(input.report, input.file)

export const coveringFilesOfMutant = (
  input: { readonly report: ReusableReport; readonly mutantId: string },
): ReadonlySet<string> => coveringFilesOf(input.report, input.mutantId)

export const killerNamesIn = (
  input: { readonly text: string; readonly mutantIds: ReadonlySet<string> },
): readonly string[] => killerNamesOf(input.text, input.mutantIds)

export const incrementalOptionsOf = (
  input: { readonly root: string; readonly extras?: Partial<Options.PartialStrykerOptions> | undefined },
): Options.PartialStrykerOptions => optionsOf(input.root, input.extras)

export const incrementalVmOptionsOf = (
  input: { readonly root: string; readonly extras?: Partial<Options.PartialStrykerOptions> | undefined },
): Options.PartialStrykerOptions => vmOptionsOf(input.root, input.extras)

export const runIncrementalProject = (
  input: { readonly root: string; readonly options: Options.PartialStrykerOptions },
): Effect.Effect<RunObservation, never, never> => runOnce(input.root, input.options)

const EMPTY_VM_FILES = [
  ['package.json', '{ "type": "module" }\n'],
] as const

export const INCREMENTAL_VARIANTS = {
  'default-source': { base: 'base/empty', files: [['src/math.ts', SOURCE]], options: optionsOf },
  logging: { base: 'base/empty', files: [['src/math.ts', `${SOURCE}${LOGGING_SOURCE}`]], options: optionsOf },
  'no-ignore': {
    base: 'base/empty',
    files: [['src/math.ts', SOURCE]],
    options: (root: string) => optionsOf(root, { ignorePatterns: [] }),
  },
  'incremental-sources': {
    base: 'base/empty',
    files: [['src/math.ts', SOURCE]],
    options: (root: string) => optionsOf(root, { incrementalSources: ['reports/shard-*.json'] }),
  },
  'types-edit': {
    base: 'base/empty',
    files: [['src/math.ts', SOURCE], ['src/types.ts', 'export type Thing = { readonly name: string }\n']],
    options: optionsOf,
  },
  'vm-killer': {
    base: 'base/modules-entries-link',
    files: [
      ['package.json', VM_PACKAGE_SOURCE],
      ['src/math.js', VM_MATH_SOURCE],
      ['src/other.js', VM_OTHER_SOURCE],
      ['test/passing.test.mjs', VM_PASSING_TEST],
      ['test/killing.test.mjs', VM_KILLING_TEST],
    ],
    options: vmOptionsOf,
  },
  'vm-helper': {
    base: 'base/modules-entries-link',
    files: [
      ...EMPTY_VM_FILES,
      ['src/left.mjs', VM_LEFT_SOURCE],
      ['src/right.mjs', VM_RIGHT_SOURCE],
      ['test/left-helper.mjs', VM_LEFT_HELPER_SOURCE],
      ['test/left.test.mjs', VM_LEFT_TEST],
      ['test/right.test.mjs', VM_RIGHT_TEST],
    ],
    options: (root: string) => vmOptionsOf(root, { testFiles: [], mutate: ['src/**/*.mjs'] }),
  },
  'vm-glob': {
    base: 'base/modules-entries-link',
    files: [
      ...EMPTY_VM_FILES,
      ['src/target.mjs', VM_LEFT_SOURCE],
      ['test/first.test.mjs', VM_TOUCHING_TEST],
    ],
    options: (root: string) => vmOptionsOf(root, { mutate: ['src/**/*.mjs'] }),
  },
  'vm-discover': {
    base: 'base/modules-entries-link',
    files: [
      ...EMPTY_VM_FILES,
      ['src/target.mjs', VM_LEFT_SOURCE],
      ['test/first.test.mjs', VM_TOUCHING_TEST],
    ],
    options: (root: string) => vmOptionsOf(root, { testFiles: [], mutate: ['src/**/*.mjs'] }),
  },
  'vm-reach': {
    base: 'base/modules-entries-link',
    files: [
      ...EMPTY_VM_FILES,
      ['src/left.mjs', VM_REACH_LEFT_SOURCE],
      ['src/left-helper.mjs', VM_REACH_LEFT_HELPER_SOURCE],
      ['src/right.mjs', VM_REACH_RIGHT_SOURCE],
      ['src/unreached.mjs', VM_UNREACHED_SOURCE],
      ['test/left.test.mjs', VM_REACH_LEFT_TEST],
      ['test/right.test.mjs', VM_REACH_RIGHT_TEST],
    ],
    options: (root: string) => vmOptionsOf(root, { mutate: ['src/**/*.mjs'] }),
  },
  'vm-reach-loader': {
    base: 'base/modules-entries-link',
    files: [
      ...EMPTY_VM_FILES,
      ['src/left.mjs', VM_REACH_LEFT_SOURCE],
      ['src/left-helper.mjs', VM_REACH_LEFT_HELPER_SOURCE],
      ['src/right.mjs', VM_REACH_RIGHT_SOURCE],
      ['src/unreached.mjs', VM_UNREACHED_SOURCE],
      ['test/left.test.mjs', VM_REACH_LEFT_TEST],
      ['test/right.test.mjs', VM_REACH_RIGHT_TEST],
      ['test/loader.test.mjs', VM_REACH_LOADER_TEST],
    ],
    options: (root: string) => vmOptionsOf(root, { mutate: ['src/**/*.mjs'] }),
  },
  'wire-loader': {
    base: 'base/modules-entries-link',
    files: [
      ...EMPTY_VM_FILES,
      ['src/left.mjs', VM_WIRE_LEFT_SOURCE],
      ['src/plugin.mjs', VM_WIRE_PLUGIN_SOURCE],
      ['src/unrelated.mjs', VM_WIRE_UNRELATED_SOURCE],
      ['test/loader.test.mjs', VM_WIRE_LOADER_TEST],
    ],
    options: (root: string) => vmOptionsOf(root, { mutate: ['src/**/*.mjs'] }),
  },
  'wire-data': {
    base: 'base/modules-entries-link',
    files: [
      ...EMPTY_VM_FILES,
      ['src/left.mjs', VM_WIRE_LEFT_SOURCE],
      ['src/plugin.mjs', VM_WIRE_PLUGIN_SOURCE],
      ['src/unrelated.mjs', VM_WIRE_UNRELATED_SOURCE],
      ['test/loader.test.mjs', VM_WIRE_DATA_LOADER_TEST],
    ],
    options: (root: string) => vmOptionsOf(root, { mutate: ['src/**/*.mjs'] }),
  },
} as const satisfies Record<
  string,
  {
    readonly base: string
    readonly files: ReadonlyArray<readonly [string, string]>
    readonly options: (root: string) => Options.PartialStrykerOptions
  }
>

export type IncrementalVariantKey = keyof typeof INCREMENTAL_VARIANTS

export const INCREMENTAL_TEST_FILE = 'incremental-reuse.integration.test.ts' as const

export type IncrementalPreparedName = PreparedRunKey<typeof INCREMENTAL_TEST_FILE>

export const INCREMENTAL_BAKED_KEYS = [
  'incremental-sources',
  'vm-killer',
  'wire-loader',
] as const satisfies ReadonlyArray<IncrementalVariantKey>

export type BakedIncrementalKey = (typeof INCREMENTAL_BAKED_KEYS)[number]

const BakedIncrementalMeta = S.Struct({
  eventsJson: S.String,
})

const firstRunName = (key: IncrementalVariantKey): IncrementalPreparedName =>
  preparedRunKeyOf(INCREMENTAL_TEST_FILE, key)

const RunEventsJson = S.Array(RunEvent.RunEvent).pipe(S.fromJsonString)

const eventsJsonOf = S.encodeEffect(RunEventsJson)

export const readBakedIncrementalFirstRun = (
  key: BakedIncrementalKey,
): Effect.Effect<{ readonly root: string; readonly first: PreparedRunObservation }, never, never> =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const name = firstRunName(key)
    const root = yield* restoreFirstRunProject(name)
    const metaText = yield* fs.readFileString(firstRunMetaPath(name)).pipe(Effect.orDie)
    const meta = yield* S.decodeEffect(S.fromJsonString(BakedIncrementalMeta))(metaText).pipe(Effect.orDie)
    const incrementalText = yield* fs.readFileString(path.join(root, 'reports', 'main.json')).pipe(Effect.orDie)
    const events = yield* S.decodeEffect(RunEventsJson)(meta.eventsJson).pipe(Effect.orDie)
    const reuse = events.find((event): event is RunEvent.ReuseReported => S.is(RunEvent.ReuseReported)(event))
    const verdict = events.find((event): event is RunEvent.VerdictReached => S.is(RunEvent.VerdictReached)(event))
    return {
      root,
      first: {
        events,
        reuse,
        verdict,
        mutants: mutantsOf(incrementalText),
        incrementalText,
      },
    }
  }).pipe(Effect.orDie, Effect.provide(filePorts))

export const bakeIncrementalFirstRuns = Effect.gen(function*() {
  const fs = yield* FileSystem.FileSystem
  yield* Effect.forEach(
    INCREMENTAL_BAKED_KEYS as ReadonlyArray<IncrementalVariantKey>,
    (key) =>
      Effect.gen(function*() {
        const variant = INCREMENTAL_VARIANTS[key]
        const name = firstRunName(key)
        const root = firstRunProjectPath(name)
        yield* fs.remove(root, { recursive: true, force: true })
        yield* copyTemplateInto(variant.base, root)
        yield* writeFilesTo(root, variant.files)
        const options = variant.options(root)
        const first = yield* preparedRunOf(key, root, options)
        const eventsJson = yield* eventsJsonOf(first.events)
        const metaText = yield* S.encodeEffect(S.fromJsonString(BakedIncrementalMeta))({ eventsJson })
        yield* fs.writeFileString(firstRunMetaPath(name), metaText)
        yield* saveFirstRunProject(name)
      }),
    { concurrency: 2, discard: true },
  )
}).pipe(Effect.orDie)

export const liveIncrementalFirstRun = (
  key: IncrementalVariantKey,
): Effect.Effect<{ readonly root: string; readonly first: PreparedRunObservation }, PreparedRunError, never> =>
  Effect.gen(function*() {
    const variant = INCREMENTAL_VARIANTS[key]
    const root = yield* copyTemplate(variant.base)
    yield* writeFilesTo(root, variant.files)
    const first = yield* runOnce(root, variant.options(root))
    if (!first.exitSuccess) {
      return yield* PreparedRunError.make({ message: `live incremental variant ${key} failed its first run` })
    }
    const incrementalText = yield* Effect.fromOption(
      first.incrementalText,
      () => PreparedRunError.make({ message: `live incremental variant ${key} wrote no incremental report` }),
    )
    return {
      root,
      first: {
        events: first.events,
        reuse: first.reuse,
        verdict: first.verdict,
        mutants: first.mutants,
        incrementalText,
      },
    }
  }).pipe(Effect.provide(filePorts))
