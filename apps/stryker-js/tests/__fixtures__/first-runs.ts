import { Engine } from '@systemfsoftware/stryker-js'
import { RunEvent } from '@systemfsoftware/stryker-js-cli-contract'
import type * as Cause from 'effect/Cause'
import * as Effect from 'effect/Effect'
import * as Exit from 'effect/Exit'
import * as FileSystem from 'effect/FileSystem'
import * as Layer from 'effect/Layer'
import * as Path from 'effect/Path'
import * as Queue from 'effect/Queue'
import * as S from 'effect/Schema'

import { copyTemplateInto, firstRunProjectPath, firstRunRootPath } from './fixture-store.js'

const COMPILE_CHECKER = new URL('./program-digesting-checker/index.mjs', import.meta.url).href

const compileEnvironment = (directory: string): Engine.RunEnvironmentShape => ({
  runId: '01ARZ3NDEKTSV4RRFFQ69G5FAX',
  resolvedMode: { mode: 'machine', signal: 'flag', stdoutIsTTY: false },
  runStartedAt: 0,
  basePath: directory,
  builtinReporters: {},
  allowConsoleColors: false,
})

const bakeCompileErrorDefault = Effect.gen(function*() {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const name = 'compile-error-reuse-default'
  const root = firstRunRootPath()
  const project = firstRunProjectPath(name)
  yield* fs.remove(path.join(root, name), { recursive: true, force: true })
  yield* fs.makeDirectory(root, { recursive: true })
  yield* copyTemplateInto('compile-error-reuse/base', project)
  const queue = yield* Queue.bounded<RunEvent.RunEvent, Cause.Done>(RunEvent.RunEvent.QUEUE_BOUND)
  const runLayer = Layer.merge(
    Layer.provide(Engine.RunEnvironment.layerStage(compileEnvironment(project), queue), Engine.nodePlatformLayer),
    Engine.nodePlatformLayer,
  )
  const exit = yield* Engine.mutationTestCell
    .run({
      cliOptions: {
        testRunner: 'vm',
        plugins: [],
        reporters: [],
        checkers: [{ plugin: COMPILE_CHECKER }],
        testFiles: ['test/**/*.mjs'],
        mutate: ['src/lib/subject.ts'],
        coverageAnalysis: 'perTest',
        cleanTempDir: 'always',
        incremental: true,
        incrementalFile: path.join(project, 'reports', 'main.json'),
      },
      targetMutatePatterns: undefined,
    })
    .pipe(Effect.provide(runLayer), Effect.scoped, Effect.exit)
  const events = [
    ...(yield* Queue.end(queue).pipe(
      Effect.andThen(Queue.takeAll(queue)),
      Effect.orElseSucceed((): ReadonlyArray<RunEvent.RunEvent> => []),
    )),
  ]
  const reuse = events.find((event): event is RunEvent.ReuseReported => S.is(RunEvent.ReuseReported)(event)) ?? null
  const mutationStart = events.findIndex(
    (event) => S.is(RunEvent.PhaseEntered)(event) && event.phase === 'mutation-test',
  )
  const beforeMutation = mutationStart === -1 ? events : events.slice(0, mutationStart)
  const startupsOf = (list: ReadonlyArray<RunEvent.RunEvent>, role: RunEvent.WorkerRole): number =>
    list.filter((event) => S.is(RunEvent.WorkerReported)(event) && event.role === role).length
  const reuseJson = reuse === null
    ? null
    : yield* S.encodeEffect(S.fromJsonString(RunEvent.ReuseReported))(reuse)
  const meta = {
    exitSuccess: Exit.isSuccess(exit),
    reuseJson,
    testRunnerStartups: startupsOf(events, 'testRunner'),
    dryRunTestRunners: startupsOf(beforeMutation, 'testRunner'),
  }
  const metaText = yield* S.encodeEffect(S.fromJsonString(S.Json))(meta)
  yield* fs.writeFileString(path.join(root, name, 'meta.json'), metaText)
}).pipe(Effect.orDie)

export const bakeFirstRuns = (_root?: string): Effect.Effect<void, never, never> =>
  bakeCompileErrorDefault.pipe(Effect.provide(Engine.nodePlatformLayer))
