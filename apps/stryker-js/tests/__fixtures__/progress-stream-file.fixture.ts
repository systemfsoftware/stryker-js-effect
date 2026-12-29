import * as Effect from 'effect/Effect'
import * as Fiber from 'effect/Fiber'
import * as FileSystem from 'effect/FileSystem'
import * as Option from 'effect/Option'
import * as Path from 'effect/Path'
import * as ChildProcess from 'effect/process/ChildProcess'
import * as ChildProcessSpawner from 'effect/process/ChildProcessSpawner'
import * as S from 'effect/Schema'
import * as Scope from 'effect/Scope'
import * as Stream from 'effect/Stream'

import {
  copyTemplate,
  copyTemplateInto,
  firstRunMetaPath,
  firstRunProjectPath,
  type PreparedRunKey,
  preparedRunKeyOf,
  restoreFirstRunProject,
  saveFirstRunProject,
  writeFilesTo,
} from './fixture-store.js'

export const STRYKER_BIN = decodeURIComponent(new URL('../../dist/main.mjs', import.meta.url).pathname)

export const CONFIGURED_STREAM = 'out/stream.jsonl'
export const NESTED_STREAM = 'out/nested/stream.jsonl'
export const STREAM_DIRECTORY = 'out/stream'
export const DRAIN_FILE_FAILED = 'stryker.output.drain_file_failed'
export const DEV_FULL = '/dev/full'
export const DEFAULT_STREAM = 'reports/mutation-stream.jsonl'
export const JSON_REPORT = 'out/report.json'
export const CONFIG_FILE = 'stryker.config.mjs'
export const COUNT_TEST_RUN = 'echo run >> "$STRYKER_TEST_RUNS"'

const settingsOf = (streamFile: string, testCommand = COUNT_TEST_RUN): string =>
  `{
  testRunner: 'command',
  commandRunner: { command: '${testCommand}' },
  coverageAnalysis: 'off',
  mutate: ['src/**/*.ts'],
  checkers: [],
  reporters: ['json'],
  concurrency: 1,
  incremental: true,
  ignorePatterns: [],
  incrementalFile: 'out/incremental.json',
  progressStreamFile: '${streamFile}',
  jsonReporter: { fileName: '${JSON_REPORT}' },
}`

export const configNaming = (streamFile: string): string => `export default ${settingsOf(streamFile)}\n`

export const ABSOLUTE_STREAM_CONFIG = configNaming('__STREAM__').replace(
  "'__STREAM__'",
  `decodeURIComponent(new URL('${CONFIGURED_STREAM}', import.meta.url).pathname)`,
)

export const PROJECT_NOTES = 'notes.txt'
export const NOTES = 'a project file the run must not overwrite\n'
export const UTF8 = new TextEncoder()
export const CASED_DEFAULT_STREAM = 'Reports/Mutation-Stream.jsonl'
export const CASED_DEFAULT_CONFIG = `export default ${
  settingsOf(CONFIGURED_STREAM, `test -f ${CASED_DEFAULT_STREAM}`)
}\n`

const encodeJsonText = (value: S.Json): string =>
  Option.getOrThrowWith(
    S.encodeOption(S.fromJsonString(S.Json))(value),
    () => new Error('progress fixture value must encode as JSON'),
  )

export const LONG_STREAM_RECORD = `${
  encodeJsonText({ _tag: 'stream', schemaVersion: '10.0', runId: 'r', note: 'x'.repeat(5000) })
}\n`

export const OVERSIZED_STREAM_RECORD = `${
  encodeJsonText({ _tag: 'stream', schemaVersion: '10.0', runId: 'r', note: 'x'.repeat(1_100_000) })
}\n`

export const TORN_RECORD = '{"_tag":"verdict","schemaVersion":"10.0","runId":"06GK'
export const LINK_TARGET = 'linked-stream.jsonl'

export const caseSwapped = (name: string): string =>
  name.split('').map((char) => char === char.toLowerCase() ? char.toUpperCase() : char.toLowerCase()).join('')

export const FIRST_ANSWER = 'out/first.jsonl'

export const FACTORY_CONFIG = `let calls = 0
export default () => {
  calls += 1
  return ${settingsOf('__STREAM__')}
}
`.replace("'__STREAM__'", `calls === 1 ? '${FIRST_ANSWER}' : 'out/later.jsonl'`)

export const THROWING_CONFIG = "throw new Error('the config cannot be loaded')\n"
export const INVALID_STREAM_CONFIG = configNaming('__STREAM__').replace("'__STREAM__'", 'null')
export const SOURCE = 'export const add = (left: number, right: number): number => left + right\n'
export const RUN = ['run', '--json']
export const HELP = ['--help', '--json']

export const testRunsOf = (root: string): string => `${root}.test-runs`

export const prepareProject = (
  config: string,
): Effect.Effect<string, never, FileSystem.FileSystem | Path.Path | Scope.Scope> =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const root = yield* copyTemplate('progress-stream-file/base')
    yield* writeFilesTo(root, [[CONFIG_FILE, config]])
    yield* Effect.addFinalizer(() => fs.remove(testRunsOf(root), { force: true }).pipe(Effect.ignore))
    return root
  }).pipe(Effect.orDie)

export interface Invocation {
  readonly exitCode: number
  readonly stdout: string
  readonly stderr: string
  readonly defaultStreamPresent: boolean
  readonly testRuns: number
}

const invoke = (
  root: string,
  args: ReadonlyArray<string>,
  mode: 'machine' | 'human' = 'machine',
): Effect.Effect<Invocation, never, ChildProcessSpawner.ChildProcessSpawner | FileSystem.FileSystem | Path.Path> =>
  Effect.scoped(
    Effect.gen(function*() {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
      const handle = yield* spawner.spawn(
        ChildProcess.make(globalThis.process.execPath, [STRYKER_BIN, ...args], {
          cwd: root,
          stdin: 'ignore',
          stdout: 'pipe',
          stderr: 'pipe',
          env: {
            STRYKER_MODE: mode,
            NO_COLOR: '1',
            GITHUB_ACTIONS: '',
            ALLOW_LOCAL_MUTATION: '1',
            STRYKER_TEST_RUNS: testRunsOf(root),
          },
          extendEnv: true,
        }),
      )
      const stdout = yield* handle.stdout.pipe(Stream.decodeText, Stream.mkString, Effect.forkScoped)
      const stderr = yield* handle.stderr.pipe(Stream.decodeText, Stream.mkString, Effect.forkScoped)
      const exitCode = Number(yield* handle.exitCode)
      const printed = yield* Fiber.join(stdout)
      const logged = yield* Fiber.join(stderr)
      const defaultStreamPresent = yield* fs.exists(path.join(root, DEFAULT_STREAM))
      const testRunsText = yield* fs.readFileString(testRunsOf(root)).pipe(Effect.option)
      const testRuns = Option.getOrElse(testRunsText, () => '')
        .split('\n')
        .filter((line) => line.length > 0)
        .length
      return { exitCode, stdout: printed, stderr: logged, defaultStreamPresent, testRuns }
    }),
  ).pipe(Effect.orDie)

export const invokeProject = (
  input: {
    readonly root: string
    readonly args: ReadonlyArray<string>
    readonly mode?: 'machine' | 'human'
  },
): Effect.Effect<Invocation, never, ChildProcessSpawner.ChildProcessSpawner | FileSystem.FileSystem | Path.Path> =>
  invoke(input.root, input.args, input.mode ?? 'machine')

interface StreamVariant {
  readonly config: string
  readonly args: ReadonlyArray<string>
  readonly mode: 'machine' | 'human'
}

export const STREAM_VARIANTS = {
  relative: { config: configNaming(CONFIGURED_STREAM), args: RUN, mode: 'machine' },
  'dot-relative': { config: configNaming(`./${CONFIGURED_STREAM}`), args: RUN, mode: 'machine' },
  'double-slash': { config: configNaming('out//stream.jsonl'), args: RUN, mode: 'machine' },
  'trailing-slash': { config: configNaming(`${CONFIGURED_STREAM}/`), args: RUN, mode: 'machine' },
  'nested-dot': { config: configNaming(`./${NESTED_STREAM}`), args: RUN, mode: 'machine' },
  absolute: { config: ABSOLUTE_STREAM_CONFIG, args: RUN, mode: 'machine' },
  empty: { config: configNaming(''), args: RUN, mode: 'machine' },
  flag: {
    config: configNaming(CONFIGURED_STREAM),
    args: [...RUN, '--progressStreamFile', 'out/flag.jsonl'],
    mode: 'machine',
  },
  factory: { config: FACTORY_CONFIG, args: RUN, mode: 'machine' },
  human: { config: configNaming(CONFIGURED_STREAM), args: ['run'], mode: 'human' },
} as const satisfies Record<string, StreamVariant>

export type StreamVariantKey = keyof typeof STREAM_VARIANTS

export const STREAM_TEST_FILE = 'progress-stream-file.integration.test.ts' as const

export type StreamPreparedName = PreparedRunKey<typeof STREAM_TEST_FILE>

export const STREAM_BAKED_KEYS = ['relative'] as const satisfies ReadonlyArray<StreamVariantKey>

export const STREAM_BAKED_NAME = preparedRunKeyOf(STREAM_TEST_FILE, 'relative')

const BakedInvocationMeta = S.Struct({
  exitCode: S.Finite,
  defaultStreamPresent: S.Boolean,
  testRuns: S.Finite,
})

const firstRunName = (key: StreamVariantKey): StreamPreparedName => preparedRunKeyOf(STREAM_TEST_FILE, key)

export const readBakedStreamFirst = (
  name: StreamPreparedName,
): Effect.Effect<
  { readonly project: string; readonly first: Omit<Invocation, 'stdout' | 'stderr'> },
  never,
  FileSystem.FileSystem | Path.Path
> =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const project = yield* restoreFirstRunProject(name)
    const metaText = yield* fs.readFileString(firstRunMetaPath(name)).pipe(Effect.orDie)
    const meta = yield* S.decodeEffect(S.fromJsonString(BakedInvocationMeta))(metaText).pipe(Effect.orDie)
    const lines = Array.from({ length: meta.testRuns }, () => 'run\n').join('')
    yield* fs.writeFileString(testRunsOf(project), lines).pipe(Effect.orDie)
    return {
      project,
      first: {
        exitCode: meta.exitCode,
        defaultStreamPresent: meta.defaultStreamPresent,
        testRuns: meta.testRuns,
      },
    }
  }).pipe(Effect.orDie)

export const bakeProgressStreamFirstRuns = Effect.gen(function*() {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  yield* Effect.forEach(
    STREAM_BAKED_KEYS,
    (key) =>
      Effect.gen(function*() {
        const variant = STREAM_VARIANTS[key]
        const name = firstRunName(key)
        const project = firstRunProjectPath(name)
        yield* copyTemplateInto('progress-stream-file/base', project)
        yield* writeFilesTo(project, [[CONFIG_FILE, variant.config]])
        const first = yield* invoke(project, variant.args, variant.mode)
        if (first.exitCode !== 0) {
          return yield* Effect.die(
            new Error(
              `prepared progress-stream variant ${key} failed with exit code ${first.exitCode}: ${first.stderr}`,
            ),
          )
        }
        const reportPath = path.join(project, 'out', 'incremental.json')
        if (!(yield* fs.exists(reportPath))) {
          return yield* Effect.die(
            new Error(`prepared progress-stream variant ${key} wrote no incremental report at ${reportPath}`),
          )
        }
        const metaText = yield* S.encodeEffect(S.fromJsonString(BakedInvocationMeta))({
          exitCode: first.exitCode,
          defaultStreamPresent: first.defaultStreamPresent,
          testRuns: first.testRuns,
        })
        yield* fs.writeFileString(firstRunMetaPath(name), metaText)
        yield* fs.remove(testRunsOf(project), { force: true }).pipe(Effect.ignore)
        yield* saveFirstRunProject(name)
      }),
    { concurrency: 1, discard: true },
  )
}).pipe(Effect.orDie)
