import { watch } from 'node:fs'
import { dirname, join } from 'node:path'

import { RunEvent } from '@systemfsoftware/stryker-js-cli-contract'
import { Report } from '@systemfsoftware/stryker-js-plugin-interface'
import { Stimulus } from '@systemfsoftware/trace-spec'
import { VitestTestContext } from '@systemfsoftware/vitest'
import { Effect, Option, Result, Schema } from 'effect'
import type { Scope } from 'effect'

import type { ExecResult } from '../harness/exec-result.schema.js'
import { HarnessPlatformLive, HarnessServicesLive, IntegrationHarnessLive } from '../harness/harness-layers.js'
import { OtlpReceiver } from '../harness/otlp-receiver.js'
import type { WorkspaceFileReader } from '../harness/run-workspace.js'
import { StrykerCliRunner } from '../harness/stryker-cli-runner.service.js'
import { BakedFixtureCache } from './fixture-cache.service.js'
import type { BakePlatform } from './fixture-cache.service.js'
import { ExitFailure, type HarnessError, type WorkspaceReadFailure } from './harness-failure.schema.js'

export { HarnessPlatformLive, HarnessServicesLive, IntegrationHarnessLive }

export type ExpectedExitCode = number | ((exitCode: number) => boolean)

const EXIT_STDERR_TAIL_CHARS = 3_000

const exitCodeMatches = (expected: ExpectedExitCode, actual: number): boolean =>
  typeof expected === 'function' ? expected(actual) : expected === actual

const checkRunExit = (
  label: string,
  command: string,
  result: ExecResult,
  expected: ExpectedExitCode,
): Effect.Effect<void, ExitFailure> =>
  exitCodeMatches(expected, result.exitCode)
    ? Effect.void
    : Effect.fail(
      new ExitFailure({
        step: `${label}: ${command}`,
        exitCode: result.exitCode,
        stderrTail: result.stderr.slice(-EXIT_STDERR_TAIL_CHARS),
      }),
    )

export interface StrykerRunInput {
  readonly fixture: URL
  readonly label: string
  readonly args: ReadonlyArray<string>
  readonly interrupt?: StrykerInterrupt | undefined
  readonly expectedExitCode?: ExpectedExitCode | undefined
}

export interface StrykerInterrupt {
  readonly afterMutantEvents: number
  readonly checkpointFile: string
}

export type StrykerReadFile = (relativePath: string) => Effect.Effect<string, WorkspaceReadFailure>

export interface StrykerRunOutput {
  readonly result: ExecResult
  readonly interrupted: boolean
  readonly readFile: StrykerReadFile
}

const PERSIST_TIMEOUT_MILLIS = 10_000
const CLI_CONCURRENCY = '2'

const isMutantEvent = (
  event: RunEvent.RunEvent,
): event is Extract<RunEvent.RunEvent, { readonly _tag: 'mutantTested' }> => event._tag === 'mutantTested'

const decodeStreamText = Schema.decodeResult(RunEvent.RunEventWireText)

const decodeReport = Schema.decodeResult(Schema.fromJsonString(Report.MutationTestResult))

const streamEventsOf = (line: string): ReadonlyArray<RunEvent.RunEvent> =>
  Result.getOrElse(decodeStreamText(line), (): ReadonlyArray<RunEvent.RunEvent> => [])

const settledIdsOf = (report: Report.MutationTestResult): ReadonlyArray<string> =>
  Object.values(report.files).flatMap((file) =>
    file.mutants.filter((mutant) => mutant.status !== 'Pending').map((mutant) => mutant.id)
  )

const checkpointSettledIds = async (
  readWorkspaceFile: WorkspaceFileReader,
  checkpointFile: string,
): Promise<ReadonlyArray<string>> => {
  const text = await readWorkspaceFile(checkpointFile).catch(() => undefined)
  return text === undefined
    ? []
    : Result.match(decodeReport(text), {
      onFailure: (): ReadonlyArray<string> => [],
      onSuccess: settledIdsOf,
    })
}

const checkpointListsAll = async (
  readWorkspaceFile: WorkspaceFileReader,
  checkpointFile: string,
  ids: ReadonlyArray<string>,
): Promise<boolean> => {
  const settled = new Set(await checkpointSettledIds(readWorkspaceFile, checkpointFile))
  return ids.every((id) => settled.has(id))
}

const awaitPersisted = (
  workspaceDirectory: string,
  readWorkspaceFile: WorkspaceFileReader,
  checkpointFile: string,
  ids: ReadonlyArray<string>,
): Promise<boolean> =>
  new Promise((resolve) => {
    let settled = false
    let rootWatcher: ReturnType<typeof watch> | undefined
    let checkpointWatcher: ReturnType<typeof watch> | undefined
    let guard: ReturnType<typeof setTimeout> | undefined
    const finish = (value: boolean) => {
      if (settled) {
        return
      }
      settled = true
      clearTimeout(guard)
      rootWatcher?.close()
      checkpointWatcher?.close()
      resolve(value)
    }
    const check = () => {
      if (settled) {
        return
      }
      void checkpointListsAll(readWorkspaceFile, checkpointFile, ids).then((present) => {
        if (present) {
          finish(true)
        }
      })
    }
    const watchCheckpoint = () => {
      if (checkpointWatcher !== undefined) {
        return
      }
      try {
        checkpointWatcher = watch(dirname(join(workspaceDirectory, checkpointFile)), check)
      } catch {
        return
      }
      check()
    }
    rootWatcher = watch(workspaceDirectory, (_event, name) => {
      if (name === null || name === 'reports') {
        watchCheckpoint()
      }
    })
    guard = setTimeout(() => finish(false), PERSIST_TIMEOUT_MILLIS)
    watchCheckpoint()
    check()
  })

const interruptAfter = (workspaceDirectory: string, input: StrykerInterrupt): (
  line: string,
  readWorkspaceFile: WorkspaceFileReader,
) => Promise<boolean> => {
  const counted = new Set<string>()
  return async (line, readWorkspaceFile) => {
    streamEventsOf(line).filter(isMutantEvent).forEach((event) => counted.add(event.id))
    if (counted.size < input.afterMutantEvents) {
      return false
    }
    return await awaitPersisted(workspaceDirectory, readWorkspaceFile, input.checkpointFile, [...counted])
  }
}

const withCliConcurrency = (args: ReadonlyArray<string>): ReadonlyArray<string> =>
  args[0] === 'run' && !args.includes('--concurrency')
    ? [...args, '--concurrency', CLI_CONCURRENCY]
    : args

const TRACE_ANNOTATION_TYPE = 'trace'

const annotateTrace = (traceId: string): Effect.Effect<void> =>
  Effect.flatMap(VitestTestContext, (context) =>
    context === null
      ? Effect.void
      : Effect.promise(() => context.annotate(`trace ${traceId}`, TRACE_ANNOTATION_TYPE)))

const telemetryOf = (
  receiver: Option.Option<OtlpReceiver['Service']>,
): Record<string, string> =>
  Option.match(receiver, {
    onNone: () => ({ OTEL_ENABLED: 'false' }),
    onSome: (active) => ({
      OTEL_ENABLED: 'true',
      OTEL_EXPORTER_OTLP_ENDPOINT: active.endpoint,
    }),
  })

export type StrykerRunStimulus = Stimulus.Stimulus<
  StrykerRunInput,
  StrykerRunOutput,
  HarnessError,
  BakedFixtureCache | StrykerCliRunner | BakePlatform | Scope.Scope
>

export const StrykerRun: StrykerRunStimulus = Stimulus.make({
  name: 'stryker CLI run',
  run: ({ input, traceId, traceparent }) =>
    Effect.gen(function*() {
      yield* annotateTrace(traceId)
      const cache = yield* BakedFixtureCache
      const workspace = yield* cache.warm(input.fixture)
      const runner = yield* StrykerCliRunner
      const receiver = yield* Effect.serviceOption(OtlpReceiver)
      const runEnvironment = { TRACEPARENT: traceparent, ...telemetryOf(receiver) }
      const ran = yield* Option.match(Option.fromUndefinedOr(input.interrupt), {
        onNone: () =>
          Effect.map(runner.run(withCliConcurrency(input.args), workspace, input.label, runEnvironment), (result) => ({
            result,
            interrupted: false,
          })),
        onSome: (interrupt) =>
          Effect.map(
            runner.streamRun(
              withCliConcurrency(input.args),
              workspace,
              input.label,
              runEnvironment,
              interruptAfter(workspace.directory, interrupt),
            ),
            (streamed) => ({ result: streamed, interrupted: streamed.interrupted }),
          ),
      })
      yield* checkRunExit(
        input.label,
        `stryker ${input.args.join(' ')}`,
        ran.result,
        input.expectedExitCode ?? 0,
      )
      return {
        result: ran.result,
        interrupted: ran.interrupted,
        readFile: workspace.readFile,
      } satisfies StrykerRunOutput
    }),
})

export const runStryker = (
  input: StrykerRunInput,
): Effect.Effect<
  Stimulus.Run<StrykerRunInput, StrykerRunOutput>,
  HarnessError,
  BakedFixtureCache | StrykerCliRunner | BakePlatform | Scope.Scope
> => StrykerRun(input)

export interface StrykerGuestInput {
  readonly fixture: URL
  readonly label: string
  readonly argv: readonly [string, ...Array<string>]
  readonly expectedExitCode?: ExpectedExitCode | undefined
}

export interface StrykerGuestOutput {
  readonly result: ExecResult
  readonly readFile: StrykerReadFile
}

export type StrykerGuestStimulus = Stimulus.Stimulus<
  StrykerGuestInput,
  StrykerGuestOutput,
  HarnessError,
  BakedFixtureCache | StrykerCliRunner | BakePlatform | Scope.Scope
>

export const StrykerGuest: StrykerGuestStimulus = Stimulus.make({
  name: 'stryker guest command',
  run: ({ input, traceId, traceparent }) =>
    Effect.gen(function*() {
      yield* annotateTrace(traceId)
      const cache = yield* BakedFixtureCache
      const workspace = yield* cache.warm(input.fixture)
      const runner = yield* StrykerCliRunner
      const result = yield* runner.guest(input.argv, workspace, input.label, { TRACEPARENT: traceparent })
      yield* checkRunExit(input.label, input.argv.join(' '), result, input.expectedExitCode ?? 0)
      return {
        result,
        readFile: workspace.readFile,
      } satisfies StrykerGuestOutput
    }),
})

export const runStrykerGuest = (
  input: StrykerGuestInput,
): Effect.Effect<
  Stimulus.Run<StrykerGuestInput, StrykerGuestOutput>,
  HarnessError,
  BakedFixtureCache | StrykerCliRunner | BakePlatform | Scope.Scope
> => StrykerGuest(input)
