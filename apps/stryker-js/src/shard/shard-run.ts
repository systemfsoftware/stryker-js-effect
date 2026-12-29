import { ShardPlan } from '@systemfsoftware/stryker-js-cli-contract'
import { Plugin } from '@systemfsoftware/stryker-js-plugin-interface'
import * as Effect from 'effect/Effect'
import * as FileSystem from 'effect/FileSystem'
import * as Match from 'effect/Match'
import * as Path from 'effect/Path'
import * as ChildProcess from 'effect/process/ChildProcess'
import * as ChildProcessSpawner from 'effect/process/ChildProcessSpawner'
import * as Result from 'effect/Result'
import * as Scope from 'effect/Scope'
import * as Stream from 'effect/Stream'

import { NodeHost } from '../node-host.service.js'
import { classifyShardChildExit, ClassifyShardChildExitCommand } from './classify-shard-child-exit.workflow.js'
import { selectShard, SelectShardCommand, type ShardUnknown } from './select-shard.workflow.js'
import {
  settleShardChild,
  SettleShardChildCommand,
  type SettleShardChildDecision,
} from './settle-shard-child.workflow.js'
import { ShardChildFailed } from './shard-run.schema.js'

const SHARD_OUT_MARKER = 'reports/shards'
const STREAM_FILE = 'mutation-stream.jsonl'
const INCREMENTAL_FILE = 'stryker-incremental.json'
const STDERR_LIMIT = 4096

export interface ShardRunInput {
  readonly plan: ShardPlan
  readonly planFile: string
  readonly planDirectory: string
  readonly shard: string
  readonly out: string | undefined
  readonly basePath: string
}

const childArgsOf = (
  input: ShardRunInput,
  project: string,
  projectOut: string,
  path: Path.Path,
  host: NodeHost['Service'],
): readonly string[] => [
  host.argv1,
  'run',
  '--plan',
  input.planFile,
  '--shard',
  input.shard,
  '--project',
  project,
  '--progressStreamFile',
  path.join(projectOut, STREAM_FILE),
  '--incremental',
  '--incrementalFile',
  path.join(projectOut, INCREMENTAL_FILE),
]

const DEFAULT_INCREMENTAL = 'reports/stryker-incremental.json'

const seedIncremental = (
  path: Path.Path,
  fs: FileSystem.FileSystem,
  projectDir: string,
  projectOut: string,
) =>
  Effect.gen(function*() {
    const cached = path.join(projectDir, DEFAULT_INCREMENTAL)
    const target = path.join(projectOut, INCREMENTAL_FILE)
    const hasCached = yield* fs.exists(cached)
    const hasTarget = yield* fs.exists(target)
    yield* Effect.when(fs.copyFile(cached, target), Effect.succeed(hasCached && !hasTarget))
  })

const settlementOf = (exitCode: number): SettleShardChildDecision =>
  Result.getOrElse(settleShardChild(SettleShardChildCommand.make({ exitCode })), (neverError) => neverError)

const subThresholdLine = (project: string): string =>
  `stryker shard: ${project} scored below thresholds.break over this shard's mutants; \`stryker gate\` judges the project's break over the merged report`

const exitClassOf = (exitCode: number): Plugin.ExitClass =>
  Result.getOrElse(
    classifyShardChildExit(ClassifyShardChildExitCommand.make({ exitCode })),
    (neverError) => neverError,
  ).exitClass

const missingStreamFailure = (project: string, exitCode: number, streamFile: string): ShardChildFailed =>
  ShardChildFailed.make({
    project,
    exitCode,
    exitClass: exitClassOf(exitCode),
    childOutput: `the shard child completed without leaving its progress stream at ${streamFile}`,
  })

export const runShard = (
  input: ShardRunInput,
): Effect.Effect<
  void,
  ShardUnknown | ShardChildFailed,
  FileSystem.FileSystem | Path.Path | ChildProcessSpawner.ChildProcessSpawner | Scope.Scope | NodeHost
> =>
  Effect.gen(function*() {
    const selected = yield* Effect.fromResult(
      selectShard(SelectShardCommand.make({ plan: input.plan, shard: input.shard })),
    )
    const path = yield* Path.Path
    const fs = yield* FileSystem.FileSystem
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
    const host = yield* NodeHost
    const outDir = path.resolve(
      input.basePath,
      input.out ?? path.join(input.planDirectory, SHARD_OUT_MARKER, String(selected.index)),
    )
    yield* Effect.forEach(
      selected.projects,
      (project) =>
        Effect.gen(function*() {
          const projectDir = path.resolve(input.planDirectory, project.project)
          const projectOut = path.join(outDir, project.project)
          const streamFile = path.join(projectOut, STREAM_FILE)
          yield* fs.makeDirectory(projectOut, { recursive: true })
          yield* seedIncremental(path, fs, projectDir, projectOut)
          const handle = yield* spawner.spawn(
            ChildProcess.make(host.execPath, childArgsOf(input, project.project, projectOut, path, host), {
              cwd: projectDir,
              stdin: 'ignore',
              stdout: 'ignore',
              stderr: 'pipe',
              extendEnv: true,
            }),
          )
          const stderr = yield* handle.stderr.pipe(Stream.decodeText, Stream.mkString)
          const exitCode = Number(yield* handle.exitCode)
          yield* Match.value(settlementOf(exitCode)).pipe(
            Match.tag('ShardChildCompleted', () => Effect.void),
            Match.tag('ShardChildVerdictFailed', () => Effect.logInfo(subThresholdLine(project.project))),
            Match.tag('ShardChildAborted', () =>
              Effect.fail(
                ShardChildFailed.make({
                  project: project.project,
                  exitCode,
                  exitClass: exitClassOf(exitCode),
                  childOutput: stderr.slice(-STDERR_LIMIT),
                }),
              )),
            Match.exhaustive,
          )
          const streamPresent = yield* fs.exists(streamFile)
          yield* Match.value(streamPresent).pipe(
            Match.when(true, () => Effect.void),
            Match.when(false, () => Effect.fail(missingStreamFailure(project.project, exitCode, streamFile))),
            Match.exhaustive,
          )
        }).pipe(
          Effect.catchTag('PlatformError', (cause) =>
            Effect.fail(
              ShardChildFailed.make({
                project: project.project,
                exitCode: -1,
                exitClass: exitClassOf(-1),
                childOutput: cause.message,
              }),
            )),
        ),
      { concurrency: 1, discard: true },
    )
  })
