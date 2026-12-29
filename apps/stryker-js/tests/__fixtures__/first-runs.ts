import { RunEvent } from '@systemfsoftware/stryker-js-cli-contract'
import type { Options } from '@systemfsoftware/stryker-js-plugin-interface'
import * as Effect from 'effect/Effect'
import * as FileSystem from 'effect/FileSystem'
import * as Path from 'effect/Path'
import type { PlatformError } from 'effect/PlatformError'
import type * as ChildProcessSpawner from 'effect/process/ChildProcessSpawner'
import * as S from 'effect/Schema'

import { childEventsOf, childFailureDetailOf, runBuiltCli, withTemporaryConfig } from './child-cli.js'
import {
  BakedCompileFirstRunMeta,
  COMPILE_BAKED_NAMES,
  COMPILE_CHECKER_PLUGIN,
  compileConfigSourceOf,
  type CompilePreparedName,
} from './compile-error-reuse.fixture.js'
import {
  copyTemplateInto,
  firstRunMetaPath,
  firstRunProjectPath,
  PreparedRunError,
  saveFirstRunProject,
} from './fixture-store.js'
import { bakeIncrementalFirstRuns } from './incremental-reuse.fixture.js'
import { bakeLockfileFirstRuns } from './lockfile-closure.fixture.js'
import { bakeProgressStreamFirstRuns } from './progress-stream-file.fixture.js'
import { bakeShardMergeDefault, bakeShardPlanHead, bakeShardRunVerdict } from './shard-shared.fixture.js'
import { bakeWorkspaceFirstRuns } from './workspace-package-exports-reuse.fixture.js'

const startupsOf = (events: ReadonlyArray<RunEvent.RunEvent>, role: RunEvent.WorkerRole): number =>
  events.filter((event) => S.is(RunEvent.WorkerReported)(event) && event.role === role).length

const beforeMutationTesting = (events: ReadonlyArray<RunEvent.RunEvent>): ReadonlyArray<RunEvent.RunEvent> => {
  const entered = events.findIndex((event) => S.is(RunEvent.PhaseEntered)(event) && event.phase === 'mutation-test')
  return entered === -1 ? events : events.slice(0, entered)
}

type FixtureServices =
  | FileSystem.FileSystem
  | Path.Path
  | ChildProcessSpawner.ChildProcessSpawner

const runCompileProject = (
  name: CompilePreparedName,
  project: string,
  temporaryConfig: Options.PartialStrykerOptions | undefined,
): Effect.Effect<typeof BakedCompileFirstRunMeta.Type, never, FixtureServices> =>
  Effect.gen(function*() {
    const run = (configFile?: string) =>
      Effect.gen(function*() {
        const result = yield* runBuiltCli({
          root: project,
          args: configFile === undefined ? ['run'] : ['run', configFile],
        })
        if (result.exitCode !== 0) {
          return yield* Effect.die(
            new Error(
              `prepared compile-error variant ${name} failed with exit code ${result.exitCode}: ${
                childFailureDetailOf(result)
              }`,
            ),
          )
        }
        return result
      })
    const result = yield* temporaryConfig === undefined
      ? run()
      : withTemporaryConfig(project, temporaryConfig, run)
    const events = yield* childEventsOf(result, `prepared compile-error variant ${name}`)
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
  name: CompilePreparedName,
  build: (project: string) => Effect.Effect<void, never, FileSystem.FileSystem | Path.Path>,
  temporaryConfig?: (project: string) => Options.PartialStrykerOptions,
): Effect.Effect<void, never, FixtureServices> =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const project = firstRunProjectPath(name)
    yield* fs.remove(project, { recursive: true, force: true })
    yield* copyTemplateInto('compile-error-reuse/base', project)
    yield* build(project)
    const meta = yield* runCompileProject(name, project, temporaryConfig?.(project))
    const reportPath = path.join(project, 'reports', 'main.json')
    if (!(yield* fs.exists(reportPath))) {
      return yield* Effect.die(
        new Error(`prepared compile-error variant ${name} wrote no incremental report at ${reportPath}`),
      )
    }
    const metaText = yield* S.encodeEffect(S.fromJsonString(BakedCompileFirstRunMeta))(meta)
    yield* fs.writeFileString(firstRunMetaPath(name), metaText)
    yield* saveFirstRunProject(name)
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
  yield* bakeCompileProject(COMPILE_BAKED_NAMES.default, () => Effect.void, defaultRunCliOptions)
  yield* bakeCompileProject(
    COMPILE_BAKED_NAMES.configured,
    (project) =>
      fs.writeFileString(path.join(project, 'stryker.config.mjs'), compileConfigSourceOf(project)).pipe(Effect.orDie),
  )
}).pipe(Effect.orDie)

export const bakeFirstRuns: Effect.Effect<
  void,
  PreparedRunError | PlatformError,
  FileSystem.FileSystem | Path.Path | ChildProcessSpawner.ChildProcessSpawner
> = Effect.gen(function*() {
  yield* bakeCompileErrorFirstRuns
  yield* bakeWorkspaceFirstRuns
  yield* bakeProgressStreamFirstRuns
  yield* bakeLockfileFirstRuns
  yield* bakeIncrementalFirstRuns
  yield* bakeShardPlanHead
  yield* bakeShardRunVerdict
  yield* bakeShardMergeDefault
})
