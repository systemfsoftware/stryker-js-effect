import { Cell, Sandwich } from '@systemfsoftware/effect-cell-types'
import type { Ignorer } from '@systemfsoftware/stryker-ignorer-interface'
import { RunEvent, SpanTaxonomy } from '@systemfsoftware/stryker-js-cli-contract'
import { Format } from '@systemfsoftware/stryker-js-instrumenter'
import { Options } from '@systemfsoftware/stryker-js-plugin-interface'
import * as Context from 'effect/Context'
import * as Effect from 'effect/Effect'
import * as FileSystem from 'effect/FileSystem'
import * as Layer from 'effect/Layer'
import * as Path from 'effect/Path'
import * as Queue from 'effect/Queue'
import * as Scope from 'effect/Scope'

import { StageError } from '../modules/core.js'
import type { StageInput } from '../modules/files.js'
import type { Project } from '../modules/files.js'
import type { MutatorSelectionDecoded } from '../modules/planning.js'
import type { MergedCatalog } from '../modules/planning.js'
import type { ReadProjectDone } from '../modules/planning.js'
import type { LoadedPlugins } from '../modules/plugins.js'
import type { FrameworkClaimant } from '../modules/plugins.js'
import {
  attachReporterFactories,
  currentReporterInit,
  type PhaseSpan,
  type ReporterStage,
  withPhaseSpan,
} from '../modules/reporting.js'
import { reporterInputsOf } from '../modules/reporting.js'
import { ReporterService } from '../modules/reporting.js'
import { RunEvents } from '../modules/reporting.js'
import type { EmptyDirectory } from '../modules/sandbox.js'
import { TemporaryDirectory } from '../modules/sandbox.js'
import { WorkerLauncher } from '../modules/workers.js'
import { NodeHost } from '../node-host.service.js'
import { planPrepare } from './plan-prepare.workflow.js'
import { admitPreparedProject, type PrepareRaw, readPrepare } from './prepare.js'
import { RunEnvironment } from './RunEnvironment.service.js'

export interface PrepareDone {
  readonly project: Project
  readonly plannedMutantsFile: string | undefined
  readonly loadedPlugins: LoadedPlugins
  readonly ignorers: readonly Ignorer[]
  readonly mutatorCatalogs: readonly MergedCatalog[]
  readonly mutatorSelection: MutatorSelectionDecoded
  readonly formatRegistry: Format.FormatRegistry
  readonly options: Options.StrykerOptions
  readonly temporaryDirectoryPath: string
  readonly reporterStage: ReporterStage
  readonly frameworkClaimants: readonly FrameworkClaimant[]
}

export interface PrepareExecutorArgs extends StageInput {
  cliOptions: Options.PartialStrykerOptions
}

const applyPrepare = Effect.fn(SpanTaxonomy.Spans.prepareApply.name)(function*(
  span: PhaseSpan,
  reporters: readonly string[],
  raw: PrepareRaw,
): Effect.fn.Return<
  PrepareDone,
  StageError,
  Scope.Scope | EmptyDirectory | WorkerLauncher | FileSystem.FileSystem | Path.Path
> {
  yield* admitPreparedProject(raw)
  const temporaryDirectoryPath = yield* Effect.map(
    Layer.build(TemporaryDirectory.layer(raw.options)),
    (temporaryDirectory) => Context.get(temporaryDirectory, TemporaryDirectory).path,
  ).pipe(
    Effect.mapError((cause) =>
      StageError.make({ stage: 'prepare', reason: 'Failed to create temporary directory', cause })
    ),
  )
  const reporterInputs = yield* reporterInputsOf(
    reporters,
    raw.reporterChoicesByName,
    raw.loaded,
    raw.env.basePath,
    raw.options,
  )
  const reporterInit = yield* currentReporterInit(span)
  const reporterStage = yield* attachReporterFactories(reporterInputs, raw.options, reporterInit)
  const { now } = raw
  yield* Queue.offer(raw.queue, RunEvent.PhaseEntered.make({ phase: 'prepare', elapsedMs: now - raw.env.runStartedAt }))
  return {
    project: raw.project,
    plannedMutantsFile: raw.plannedMutantsFile,
    loadedPlugins: raw.loaded,
    ignorers: raw.ignorers,
    mutatorCatalogs: raw.mutatorCatalogs,
    mutatorSelection: raw.mutatorSelection,
    formatRegistry: raw.formatRegistry,
    options: raw.options,
    temporaryDirectoryPath,
    reporterStage,
    frameworkClaimants: raw.frameworkClaimants,
  }
})

const writePrepare = (
  reporters: readonly string[],
  raw: PrepareRaw,
): Effect.Effect<
  PrepareDone,
  StageError,
  Scope.Scope | EmptyDirectory | WorkerLauncher | FileSystem.FileSystem | Path.Path
> => withPhaseSpan(SpanTaxonomy.Spans.preparePhase, {}, (span) => applyPrepare(span, reporters, raw))

export const prepareCell: Cell.Cell<
  ReadProjectDone,
  PrepareDone,
  StageError,
  | Scope.Scope
  | RunEnvironment
  | RunEvents
  | EmptyDirectory
  | WorkerLauncher
  | FileSystem.FileSystem
  | NodeHost
  | Path.Path
  | ReporterService
> = Sandwich.named(SpanTaxonomy.Spans.prepare.name)(readPrepare)
  .decide(planPrepare)
  .write({
    HumanReporters: ({ reporters }, raw) => writePrepare(reporters, raw),
    MachineReporters: ({ reporters }, raw) => writePrepare(reporters, raw),
    CommandRejected: ({ issue }) => Effect.fail(StageError.make({ stage: 'prepare', reason: issue })),
  })
