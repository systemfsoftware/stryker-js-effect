import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

import { Cause, Context, Effect, Exit, Layer, Ref } from 'effect'
import { ChildProcess, ChildProcessSpawner } from 'effect/process'
import * as Queue from 'effect/Queue'
import * as Stream from 'effect/Stream'

import { COVERAGE_DIR_ENV, COVERAGE_PACKAGES_ENV, COVERAGE_ROOTS_ENV } from '@systemfsoftware/stryker-process-coverage'

import { BakedFixtureCache } from '../fixtures/fixture-cache.service.js'
import { type HarnessError, SignaledFailure } from '../fixtures/harness-failure.schema.js'
import type { ExecResult } from './exec-result.schema.js'
import type { RunWorkspace, WorkspaceFileReader } from './run-workspace.js'

export interface StreamedExecResult extends ExecResult {
  readonly interrupted: boolean
}

const STDERR_TAIL_CHARS = 4000
const coveragePackageDirectory = dirname(
  createRequire(import.meta.url).resolve('@systemfsoftware/stryker-process-coverage/package.json'),
)
const COVERAGE_PRELOAD_PATH = join(coveragePackageDirectory, 'dist', 'preload.mjs')

const nodeOptionsWithPreload = (): string => `--import=${COVERAGE_PRELOAD_PATH}`

const hostEnv = (name: string): string => {
  const value = process.env[name]
  if (value === undefined) {
    throw new Error(`required host environment variable is not set: ${name}`)
  }
  return value
}

const environmentOf = (
  workspace: RunWorkspace,
  runEnvironment: Readonly<Record<string, string>> | undefined,
): Record<string, string> => {
  const supplied = runEnvironment ?? {}
  const suppliedNodeOptions = supplied['NODE_OPTIONS']
  const nodeOptions = suppliedNodeOptions === undefined || suppliedNodeOptions.trim() === ''
    ? nodeOptionsWithPreload()
    : `${nodeOptionsWithPreload()} ${suppliedNodeOptions}`
  return {
    PATH: hostEnv('PATH'),
    HOME: workspace.homeDirectory,
    TMPDIR: workspace.tmpDirectory,
    [BakedFixtureCache.BAKED_ROOT_ENV]: hostEnv(BakedFixtureCache.BAKED_ROOT_ENV),
    [BakedFixtureCache.BAKED_KEYS_ENV]: hostEnv(BakedFixtureCache.BAKED_KEYS_ENV),
    [BakedFixtureCache.COMPOSITION_DIR_ENV]: hostEnv(BakedFixtureCache.COMPOSITION_DIR_ENV),
    [BakedFixtureCache.PACKAGES_ENV]: hostEnv(BakedFixtureCache.PACKAGES_ENV),
    [COVERAGE_DIR_ENV]: hostEnv(COVERAGE_DIR_ENV),
    [COVERAGE_ROOTS_ENV]: hostEnv(COVERAGE_ROOTS_ENV),
    [COVERAGE_PACKAGES_ENV]: hostEnv(COVERAGE_PACKAGES_ENV),
    STRYKER_MODE: 'machine',
    ALLOW_LOCAL_MUTATION: '1',
    NO_COLOR: '1',
    OTEL_ENABLED: 'false',
    OTEL_SERVICE_NAME: 'stryker-integration',
    ...supplied,
    NODE_OPTIONS: nodeOptions,
  }
}

const cliArgvOf = (
  args: ReadonlyArray<string>,
  workspace: RunWorkspace,
): readonly [string, ...Array<string>] => [
  process.execPath,
  `${workspace.directory}/node_modules/.bin/stryker`,
  ...args,
]

const textOf = (
  stream: Stream.Stream<Uint8Array, import('effect/PlatformError').PlatformError>,
): Effect.Effect<string, import('effect/PlatformError').PlatformError> =>
  Stream.runCollect(Stream.decodeText(stream)).pipe(Effect.map((chunks) => chunks.join('')))

const exitCodeOf = (
  handle: ChildProcessSpawner.ChildProcessHandle,
  step: string,
  stderrText: string,
): Effect.Effect<number, SignaledFailure> =>
  Effect.gen(function*() {
    const exited = yield* Effect.exit(handle.exitCode)
    if (Exit.isFailure(exited)) {
      return yield* Effect.fail(
        new SignaledFailure({
          step,
          detail: `${Cause.pretty(exited.cause)}\n${stderrText.slice(-STDERR_TAIL_CHARS)}`,
        }),
      )
    }
    return Number(exited.value)
  })

const spawnHandle = (
  argv: readonly [string, ...Array<string>],
  workspace: RunWorkspace,
  env: Record<string, string>,
) =>
  Effect.gen(function*() {
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
    const [command, ...args] = argv
    return yield* spawner.spawn(
      ChildProcess.make(command, args, {
        cwd: workspace.directory,
        env,
        extendEnv: false,
      }),
    )
  })

const execInWorkspace = (
  argv: readonly [string, ...Array<string>],
  workspace: RunWorkspace,
  step: string,
  runEnvironment: Readonly<Record<string, string>> | undefined,
  label: string,
): Effect.Effect<ExecResult, HarnessError, ChildProcessSpawner.ChildProcessSpawner> =>
  Effect.scoped(
    Effect.gen(function*() {
      const env = environmentOf(workspace, runEnvironment)
      const handle = yield* spawnHandle(argv, workspace, env)
      const [stdout, stderr] = yield* Effect.all(
        [textOf(handle.stdout), textOf(handle.stderr)] as const,
        { concurrency: 'unbounded' },
      )
      const exitCode = yield* exitCodeOf(handle, `${label}: ${step}`, stderr)
      return { exitCode, stdout, stderr }
    }),
  )

interface StreamState {
  readonly interrupted: boolean
}

const streamInWorkspace = (
  args: ReadonlyArray<string>,
  workspace: RunWorkspace,
  label: string,
  runEnvironment: Readonly<Record<string, string>> | undefined,
  interruptOnLine: (line: string, readFile: WorkspaceFileReader) => Promise<boolean>,
): Effect.Effect<StreamedExecResult, HarnessError, ChildProcessSpawner.ChildProcessSpawner> =>
  Effect.scoped(
    Effect.gen(function*() {
      const env = environmentOf(workspace, runEnvironment)
      const handle = yield* spawnHandle(cliArgvOf(args, workspace), workspace, env)
      const state = yield* Ref.make<StreamState>({ interrupted: false })
      const lines = yield* Queue.unbounded<string, Cause.Done>()
      const readFile: WorkspaceFileReader = (relativePath) => Effect.runPromise(workspace.readFile(relativePath))
      const processLine = (line: string) =>
        Effect.gen(function*() {
          if ((yield* Ref.get(state)).interrupted) {
            return
          }
          const decided = yield* Effect.promise(async () => {
            try {
              return await interruptOnLine(line, readFile)
            } catch {
              return false
            }
          })
          if (decided) {
            yield* Ref.set(state, { interrupted: true })
            yield* Effect.forkScoped(Effect.ignore(handle.kill({ killSignal: 'SIGINT' })))
          }
        })
      const stdoutParts: Array<string> = []
      const consumeStdout = Effect.gen(function*() {
        let pending = ''
        yield* Stream.runForEach(Stream.decodeText(handle.stdout), (chunk) =>
          Effect.gen(function*() {
            stdoutParts.push(chunk)
            const split = `${pending}${chunk}`.split('\n')
            pending = split.pop() ?? ''
            yield* Effect.forEach(split, (line) => Queue.offer(lines, line), { discard: true })
          }))
        if (pending.length > 0) {
          yield* Queue.offer(lines, pending)
        }
        yield* Queue.end(lines)
      })
      const consumeLines = Stream.runForEach(Stream.fromQueue(lines), processLine)
      const [, , stderrText, exited] = yield* Effect.all(
        [consumeStdout, consumeLines, textOf(handle.stderr), Effect.exit(handle.exitCode)] as const,
        { concurrency: 'unbounded' },
      )
      if (Exit.isFailure(exited)) {
        return yield* Effect.fail(
          new SignaledFailure({
            step: `${label}: run ${args.join(' ')}`,
            detail: `${Cause.pretty(exited.cause)}\n${stderrText.slice(-STDERR_TAIL_CHARS)}`,
          }),
        )
      }
      const interrupted = (yield* Ref.get(state)).interrupted
      return {
        exitCode: Number(exited.value),
        stdout: stdoutParts.join(''),
        stderr: stderrText,
        interrupted,
      }
    }),
  )

export interface StrykerCliRunnerShape {
  readonly run: (
    args: ReadonlyArray<string>,
    workspace: RunWorkspace,
    label: string,
    runEnvironment?: Readonly<Record<string, string>> | undefined,
  ) => Effect.Effect<ExecResult, HarnessError, ChildProcessSpawner.ChildProcessSpawner>
  readonly streamRun: (
    args: ReadonlyArray<string>,
    workspace: RunWorkspace,
    label: string,
    runEnvironment: Readonly<Record<string, string>> | undefined,
    interruptOnLine: (line: string, readFile: WorkspaceFileReader) => Promise<boolean>,
  ) => Effect.Effect<StreamedExecResult, HarnessError, ChildProcessSpawner.ChildProcessSpawner>
  readonly guest: (
    argv: readonly [string, ...Array<string>],
    workspace: RunWorkspace,
    label: string,
    runEnvironment?: Readonly<Record<string, string>> | undefined,
  ) => Effect.Effect<ExecResult, HarnessError, ChildProcessSpawner.ChildProcessSpawner>
}

export class StrykerCliRunner extends Context.Service<StrykerCliRunner, StrykerCliRunnerShape>()(
  '@systemfsoftware/stryker-integration/Harness/StrykerCliRunner',
) {}

const make: Effect.Effect<StrykerCliRunnerShape> = Effect.sync(() => ({
  run: (args, workspace, label, runEnvironment) =>
    execInWorkspace(cliArgvOf(args, workspace), workspace, `run ${args.join(' ')}`, runEnvironment, label),
  streamRun: (args, workspace, label, runEnvironment, interruptOnLine) =>
    streamInWorkspace(args, workspace, label, runEnvironment, interruptOnLine),
  guest: (argv, workspace, label, runEnvironment) =>
    execInWorkspace(argv, workspace, `guest ${argv.join(' ')}`, runEnvironment, label),
}))

export const layer: Layer.Layer<StrykerCliRunner> = Layer.effect(StrykerCliRunner, make)
