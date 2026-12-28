import { RunEvent } from '@systemfsoftware/stryker-js-cli-contract'
import { Report } from '@systemfsoftware/stryker-js-plugin-interface'
import { Stimulus } from '@systemfsoftware/trace-spec'
import { VitestTestContext } from '@systemfsoftware/vitest'
import { Effect, Option, Result, Schema } from 'effect'
import type { Scope } from 'effect'

import { BakedFixtureCache } from '../../src/fixtures/fixture-cache.service.js'
import type { BakePlatform } from '../../src/fixtures/fixture-cache.service.js'
import type { HarnessError, WorkspaceReadFailure } from '../../src/fixtures/harness-failure.schema.js'
import type { ExecResult } from '../../src/harness/exec-result.schema.js'
import { HarnessPlatformLive, HarnessServicesLive, IntegrationHarnessLive } from '../../src/harness/harness-layers.js'
import { OtlpReceiver } from '../../src/harness/otlp-receiver.js'
import type { WorkspaceFileReader } from '../../src/harness/run-workspace.js'
import { StrykerCliRunner } from '../../src/harness/stryker-cli-runner.service.js'

export { HarnessPlatformLive, HarnessServicesLive, IntegrationHarnessLive }

export interface StrykerRunInput {
  readonly fixture: URL
  readonly label: string
  readonly args: ReadonlyArray<string>
  readonly interrupt?: StrykerInterrupt | undefined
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

const PERSIST_POLL_ATTEMPTS = 200
const PERSIST_POLL_INTERVAL_MILLIS = 50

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

const awaitPersisted = async (
  readWorkspaceFile: WorkspaceFileReader,
  checkpointFile: string,
  ids: ReadonlyArray<string>,
): Promise<boolean> => {
  for (let attempt = 0; attempt < PERSIST_POLL_ATTEMPTS; attempt = attempt + 1) {
    if (await checkpointListsAll(readWorkspaceFile, checkpointFile, ids)) {
      return true
    }
    await Effect.runPromise(Effect.sleep(`${PERSIST_POLL_INTERVAL_MILLIS} millis`))
  }
  return false
}

const interruptAfter = (input: StrykerInterrupt): (
  line: string,
  readWorkspaceFile: WorkspaceFileReader,
) => Promise<boolean> => {
  const counted = new Set<string>()
  return async (line, readWorkspaceFile) => {
    streamEventsOf(line).filter(isMutantEvent).forEach((event) => counted.add(event.id))
    if (counted.size < input.afterMutantEvents) {
      return false
    }
    return await awaitPersisted(readWorkspaceFile, input.checkpointFile, [...counted])
  }
}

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
          Effect.map(runner.run(input.args, workspace, input.label, runEnvironment), (result) => ({
            result,
            interrupted: false,
          })),
        onSome: (interrupt) =>
          Effect.map(
            runner.streamRun(
              input.args,
              workspace,
              input.label,
              runEnvironment,
              interruptAfter(interrupt),
            ),
            (streamed) => ({ result: streamed, interrupted: streamed.interrupted }),
          ),
      })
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
