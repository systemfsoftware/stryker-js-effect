import { Cell } from '@systemfsoftware/effect-cell-types'
import { SpanTaxonomy } from '@systemfsoftware/stryker-js-cli-contract'
import type { Options } from '@systemfsoftware/stryker-js-plugin-interface'
import type * as PluginInterface from '@systemfsoftware/stryker-js-plugin-interface'
import * as Context from 'effect/Context'
import * as Effect from 'effect/Effect'
import * as FileSystem from 'effect/FileSystem'
import * as Layer from 'effect/Layer'
import * as Path from 'effect/Path'
import * as Ref from 'effect/Ref'
import * as Stream from 'effect/Stream'

import { clearTextReportCell } from './clear-text-report.cell.js'
import { jsonReportCell } from './json-report.cell.js'
import { progressReportCell } from './progress-report.cell.js'
import type { ProgressState } from './progress-report.schema.js'
import { failAsReporter } from './reporter-failed.js'
import { JsonReporterName, ProgressReporterName } from './reporter-name.js'
import { ReporterOutput } from './reporter-output.service.js'
import { HumanStreamRole, MachineStreamRole } from './reporter-role.schema.js'
import { sarifReportCell } from './sarif-report.cell.js'
import { SarifReporterName } from './sarif-report.workflow.js'

export interface BuiltinReporter {
  readonly name: string
  readonly stdout: boolean
  readonly factory: PluginInterface.Reporter.ReporterFactory
}

export interface ReporterShape {
  readonly builtin: readonly BuiltinReporter[]
}

export type ReporterServices = ReporterOutput | FileSystem.FileSystem | Path.Path

interface ReportInput {
  readonly options: Options.StrykerOptions
  readonly events: AsyncIterable<PluginInterface.Reporter.ReporterEvent>
}

const fromReportCell = <A = unknown>(
  cell: Cell.Cell<ReportInput, A, PluginInterface.Reporter.ReporterFailed, ReporterServices>,
  context: Context.Context<ReporterServices>,
): PluginInterface.Reporter.ReporterFactory => {
  const report = Cell.provideContext(cell, context)
  return (options) => (events) => Effect.asVoid(report.run({ options, events }))
}

const INITIAL_PROGRESS: ProgressState = {
  tally: {
    survived: 0,
    timedOut: 0,
    tested: 0,
    mutants: 0,
    total: 0,
    ticks: 0,
    ticksByMutantId: {},
    timing: { net: 0, overhead: 0 },
    capabilities: { reloadEnvironment: false },
    startedAt: 0,
  },
  bar: null,
}

const failAsProgress = failAsReporter(ProgressReporterName)

const progressReporterFactory = (
  context: Context.Context<ReporterServices>,
): PluginInterface.Reporter.ReporterFactory => {
  const step = Cell.provideContext(progressReportCell, context)
  const consumeEvent = Effect.fn(SpanTaxonomy.Spans.reportProgressConsumeEvent.name)(function*(
    state: Ref.Ref<ProgressState>,
    event: PluginInterface.Reporter.ReporterEvent,
  ) {
    const current = yield* Ref.get(state)
    const next = yield* step.run({ state: current, event })
    yield* Ref.set(state, next)
  })
  return () =>
    Effect.fn(SpanTaxonomy.Spans.reportProgressConsume.name)(function*(
      events: AsyncIterable<PluginInterface.Reporter.ReporterEvent>,
    ) {
      const state = yield* Ref.make<ProgressState>(INITIAL_PROGRESS)
      yield* Stream.runForEach(
        Stream.fromAsyncIterable(events, failAsProgress),
        (event) => consumeEvent(state, event),
      )
      yield* step.run({ state: yield* Ref.get(state), event: undefined })
    })
}

const drainReporterFactory: PluginInterface.Reporter.ReporterFactory = () => (events) =>
  Stream.runDrain(Stream.fromAsyncIterable(events, failAsProgress))

export class ReporterService extends Context.Service<ReporterService, ReporterShape>()(
  '@systemfsoftware/stryker-js/Reporter/reporter.service/ReporterService',
) {
  static readonly layer: Layer.Layer<ReporterService, never, ReporterServices> = Layer.effect(
    ReporterService,
    Effect.map(Effect.all([ReporterOutput, FileSystem.FileSystem, Path.Path]), ([output, fs, path]) => {
      const context = Context.make(ReporterOutput, ReporterOutput.of({ write: output.write })).pipe(
        Context.add(FileSystem.FileSystem, fs),
        Context.add(Path.Path, path),
      )
      return ReporterService.of({
        builtin: [
          { name: JsonReporterName, stdout: false, factory: fromReportCell(jsonReportCell, context) },
          { name: HumanStreamRole.literal, stdout: true, factory: fromReportCell(clearTextReportCell, context) },
          { name: ProgressReporterName, stdout: true, factory: progressReporterFactory(context) },
          { name: SarifReporterName.literal, stdout: false, factory: fromReportCell(sarifReportCell, context) },
          { name: MachineStreamRole.literal, stdout: false, factory: drainReporterFactory },
        ],
      })
    }),
  )
}
