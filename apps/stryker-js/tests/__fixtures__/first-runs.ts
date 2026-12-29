import { Engine } from '@systemfsoftware/stryker-js'
import { RunEvent } from '@systemfsoftware/stryker-js-cli-contract'
import type { Options } from '@systemfsoftware/stryker-js-plugin-interface'
import * as Cause from 'effect/Cause'
import * as Effect from 'effect/Effect'
import * as Exit from 'effect/Exit'
import * as FileSystem from 'effect/FileSystem'
import * as Layer from 'effect/Layer'
import * as Path from 'effect/Path'
import type * as ChildProcessSpawner from 'effect/process/ChildProcessSpawner'
import * as Queue from 'effect/Queue'
import * as S from 'effect/Schema'

import {
  BakedCompileFirstRunMeta,
  COMPILE_BAKED_NAMES,
  COMPILE_BASE_TSCONFIG_FILE,
  COMPILE_BASE_TSCONFIG_SOURCE,
  COMPILE_CHECKER_PLUGIN,
  COMPILE_EXTENDS_TSCONFIG_SOURCE,
  COMPILE_OTHER_FILE,
  COMPILE_OTHER_SOURCE,
  COMPILE_OTHER_TEST_SOURCE,
  compileConfigSourceOf,
  compileTwoModuleConfigSourceOf,
} from './compile-error-reuse.fixture.js'
import { copyTemplateInto, firstRunMetaPath, firstRunProjectPath, writeFilesTo } from './fixture-store.js'
import { bakeIncrementalFirstRuns } from './incremental-reuse.fixture.js'
import { bakeLockfileFirstRuns } from './lockfile-closure.fixture.js'
import { bakeProgressStreamFirstRuns } from './progress-stream-file.fixture.js'
import { bakeWorkspaceFirstRuns } from './workspace-package-exports-reuse.fixture.js'

const compileEnvironment = (directory: string): Engine.RunEnvironmentShape => ({
  runId: '01ARZ3NDEKTSV4RRFFQ69G5FAX',
  resolvedMode: { mode: 'machine', signal: 'flag', stdoutIsTTY: false },
  runStartedAt: 0,
  basePath: directory,
  builtinReporters: {},
  allowConsoleColors: false,
})

const startupsOf = (events: ReadonlyArray<RunEvent.RunEvent>, role: RunEvent.WorkerRole): number =>
  events.filter((event) => S.is(RunEvent.WorkerReported)(event) && event.role === role).length

const beforeMutationTesting = (events: ReadonlyArray<RunEvent.RunEvent>): ReadonlyArray<RunEvent.RunEvent> => {
  const entered = events.findIndex((event) => S.is(RunEvent.PhaseEntered)(event) && event.phase === 'mutation-test')
  return entered === -1 ? events : events.slice(0, entered)
}

const withChdir = <A, E, R>(directory: string, effect: Effect.Effect<A, E, R>): Effect.Effect<A, E, R> =>
  Effect.acquireUseRelease(
    Effect.sync(() => {
      const previous = globalThis.process.cwd()
      globalThis.process.chdir(directory)
      return previous
    }),
    () => effect,
    (previous) => Effect.sync(() => globalThis.process.chdir(previous)),
  )

const runCompileProject = (
  name: string,
  project: string,
  cliOptions: Options.PartialStrykerOptions,
  configured: boolean,
): Effect.Effect<typeof BakedCompileFirstRunMeta.Type, never, never> =>
  Effect.gen(function*() {
    const queue = yield* Queue.bounded<RunEvent.RunEvent, Cause.Done>(RunEvent.RunEvent.QUEUE_BOUND)
    const runLayer = Layer.merge(
      Layer.provide(Engine.RunEnvironment.layerStage(compileEnvironment(project), queue), Engine.nodePlatformLayer),
      Engine.nodePlatformLayer,
    )
    const run = Engine.mutationTestCell
      .run({ cliOptions, targetMutatePatterns: undefined })
      .pipe(Effect.provide(runLayer), Effect.scoped, Effect.exit)
    const exit = yield* configured ? withChdir(project, run) : run
    const failure = Exit.match(exit, {
      onFailure: (cause) => cause,
      onSuccess: () => undefined,
    })
    if (failure !== undefined) {
      return yield* Effect.die(new Error(`prepared compile-error variant ${name} failed: ${Cause.pretty(failure)}`))
    }
    const events = [
      ...(yield* Queue.end(queue).pipe(
        Effect.andThen(Queue.takeAll(queue)),
        Effect.orElseSucceed((): ReadonlyArray<RunEvent.RunEvent> => []),
      )),
    ]
    const reuse = events.find((event): event is RunEvent.ReuseReported => S.is(RunEvent.ReuseReported)(event))
    const reuseJson = reuse === undefined
      ? null
      : yield* S.encodeEffect(S.fromJsonString(RunEvent.ReuseReported))(reuse)
    return {
      reuseJson,
      testRunnerStartups: startupsOf(events, 'testRunner'),
      dryRunTestRunners: startupsOf(beforeMutationTesting(events), 'testRunner'),
    }
  }).pipe(Effect.orDie)

const bakeCompileProject = (
  name: string,
  build: (project: string) => Effect.Effect<void, never, FileSystem.FileSystem | Path.Path>,
  cliOptions: (project: string) => Options.PartialStrykerOptions,
  configured: boolean,
): Effect.Effect<void, never, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const project = firstRunProjectPath(name)
    yield* fs.remove(project, { recursive: true, force: true })
    yield* copyTemplateInto('compile-error-reuse/base', project)
    yield* build(project)
    const meta = yield* runCompileProject(name, project, cliOptions(project), configured)
    const reportPath = path.join(project, 'reports', 'main.json')
    if (!(yield* fs.exists(reportPath))) {
      return yield* Effect.die(
        new Error(`prepared compile-error variant ${name} wrote no incremental report at ${reportPath}`),
      )
    }
    const metaText = yield* S.encodeEffect(S.fromJsonString(BakedCompileFirstRunMeta))(meta)
    yield* fs.writeFileString(firstRunMetaPath(name), metaText)
  }).pipe(Effect.orDie)

const defaultRunCliOptions = (project: string): Options.PartialStrykerOptions => ({
  testRunner: 'vm',
  plugins: [],
  reporters: [],
  checkers: [{ plugin: COMPILE_CHECKER_PLUGIN }],
  testFiles: ['test/**/*.mjs'],
  mutate: ['src/lib/subject.ts'],
  coverageAnalysis: 'perTest',
  cleanTempDir: 'always',
  incremental: true,
  incrementalFile: `${project}/reports/main.json`,
})

const bakeCompileErrorFirstRuns = Effect.gen(function*() {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  yield* bakeCompileProject(COMPILE_BAKED_NAMES.default, () => Effect.void, defaultRunCliOptions, false)
  yield* bakeCompileProject(
    COMPILE_BAKED_NAMES.extends,
    (project) =>
      writeFilesTo(project, [
        [COMPILE_BASE_TSCONFIG_FILE, COMPILE_BASE_TSCONFIG_SOURCE],
        ['tsconfig.json', COMPILE_EXTENDS_TSCONFIG_SOURCE],
      ]),
    defaultRunCliOptions,
    false,
  )
  yield* bakeCompileProject(
    COMPILE_BAKED_NAMES.configured,
    (project) =>
      fs.writeFileString(path.join(project, 'stryker.config.mjs'), compileConfigSourceOf(project)).pipe(Effect.orDie),
    () => ({}),
    true,
  )
  yield* bakeCompileProject(
    COMPILE_BAKED_NAMES.twoModule,
    (project) =>
      Effect.gen(function*() {
        yield* writeFilesTo(project, [
          [COMPILE_OTHER_FILE, COMPILE_OTHER_SOURCE],
          ['test/other.test.mjs', COMPILE_OTHER_TEST_SOURCE],
        ])
        yield* fs.writeFileString(path.join(project, 'stryker.config.mjs'), compileTwoModuleConfigSourceOf(project))
          .pipe(
            Effect.orDie,
          )
      }),
    () => ({}),
    true,
  )
}).pipe(Effect.orDie)

export const bakeFirstRuns: Effect.Effect<
  void,
  never,
  FileSystem.FileSystem | Path.Path | ChildProcessSpawner.ChildProcessSpawner
> = Effect.gen(function*() {
  yield* bakeCompileErrorFirstRuns
  yield* bakeWorkspaceFirstRuns
  yield* bakeProgressStreamFirstRuns
  yield* bakeLockfileFirstRuns
  yield* bakeIncrementalFirstRuns
})
