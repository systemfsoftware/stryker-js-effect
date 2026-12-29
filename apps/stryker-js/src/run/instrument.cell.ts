import { Cell, Sandwich } from '@systemfsoftware/effect-cell-types'
import { SpanTaxonomy } from '@systemfsoftware/stryker-js-cli-contract'
import type { Instrument } from '@systemfsoftware/stryker-js-instrumenter'
import type { Mutant } from '@systemfsoftware/stryker-js-plugin-interface'
import type * as Digest from 'effect/crypto/Digest'
import * as Effect from 'effect/Effect'
import * as FileSystem from 'effect/FileSystem'
import * as Option from 'effect/Option'
import * as Path from 'effect/Path'
import * as ChildProcessSpawner from 'effect/process/ChildProcessSpawner'
import * as Scope from 'effect/Scope'

import { StageError } from '../modules/core.js'
import { ProjectFiles } from '../modules/files.js'
import type { Project } from '../modules/files.js'
import { InstrumentCommand, planInstrumentation } from '../modules/planning.js'
import { RunEvents } from '../modules/reporting.js'
import { PhaseClock } from '../modules/reporting.js'
import { makeSandbox } from '../modules/sandbox.js'
import type { SandboxHandle } from '../modules/sandbox.js'
import { enteringInstrumentPhase, instrumentFiles, offerSkipsIfAny } from './instrument.js'
import type { PrepareDone } from './prepare.cell.js'
import { RunEnvironment } from './RunEnvironment.service.js'

export interface InstrumentDone extends PrepareDone {
  readonly mutants: readonly Mutant.Mutant[]
  readonly sandbox: SandboxHandle
  readonly concurrency: {
    readonly testRunners: number
    readonly checkers: number
  }
}

const sandboxDirectoriesOf = (input: { readonly command: PrepareDone; readonly basePath: string }) =>
  Option.getOrElse(
    Option.map(
      Option.filter(Option.some(input), () => input.command.options.inPlace),
      (inPlace) => ({
        workingDirectory: inPlace.basePath,
        backupDirectory: inPlace.command.temporaryDirectoryPath,
      }),
    ),
    () => ({ workingDirectory: input.command.temporaryDirectoryPath, backupDirectory: '' }),
  )

type InstrumentRaw = typeof InstrumentCommand.Encoded & {
  readonly prev: PrepareDone
  readonly filesToMutate: readonly Instrument.File[]
  readonly instrumentResult: Instrument.InstrumentResult
  readonly instrumentedProject: Project
  readonly sandbox: SandboxHandle
  readonly concurrency: { readonly testRunners: number; readonly checkers: number }
}

const writeInstrument = (raw: InstrumentRaw) =>
  Effect.as(
    offerSkipsIfAny({ skipped: raw.instrumentResult.skipped, claimants: raw.prev.frameworkClaimants }),
    {
      ...raw.prev,
      project: raw.instrumentedProject,
      mutants: raw.instrumentResult.mutants,
      sandbox: raw.sandbox,
      concurrency: {
        testRunners: raw.concurrency.testRunners,
        checkers: raw.concurrency.checkers,
      },
    },
  )

type InstrumentInput = PrepareDone & {
  readonly concurrency: { readonly testRunners: number; readonly checkers: number }
}

const gatherInstrument = Effect.fn(SpanTaxonomy.Spans.instrumentGather.name)(function*(
  command: InstrumentInput,
) {
  yield* Scope.Scope
  const env = yield* RunEnvironment
  const { filesToMutate, instrumentResult, instrumentedProject } = yield* instrumentFiles(command)

  const directories = sandboxDirectoriesOf({ command, basePath: env.basePath })
  const sandbox = yield* makeSandbox({
    options: command.options,
    project: instrumentedProject,
    workingDirectory: directories.workingDirectory,
    backupDirectory: directories.backupDirectory,
    basePath: env.basePath,
    formatRegistry: command.formatRegistry,
  }).pipe(
    Effect.mapError((cause) =>
      StageError.make({ stage: 'instrument', reason: 'Sandbox initialization failed', cause })
    ),
  )

  const raw: InstrumentRaw = {
    _tag: 'InstrumentCommand',
    fileCount: filesToMutate.length,
    inPlace: command.options.inPlace,
    pluginCount: command.loadedPlugins.pluginModulePaths.length,
    prev: command,
    filesToMutate,
    instrumentResult,
    instrumentedProject,
    sandbox,
    concurrency: command.concurrency,
  }
  return raw
})

const readInstrument = (command: InstrumentInput) =>
  enteringInstrumentPhase(command.project.filesToMutate.size, gatherInstrument(command))

export const instrumentCell: Cell.Cell<
  InstrumentInput,
  InstrumentDone,
  StageError,
  | Scope.Scope
  | PhaseClock
  | RunEnvironment
  | ProjectFiles
  | RunEvents
  | Digest.Digest
  | FileSystem.FileSystem
  | Path.Path
  | ChildProcessSpawner.ChildProcessSpawner
> = Sandwich.named(SpanTaxonomy.Spans.instrument.name)(readInstrument).decide(planInstrumentation).write({
  InPlaceInstrument: (_decision, raw) => writeInstrument(raw),
  EphemeralInstrument: (_decision, raw) => writeInstrument(raw),
  CommandRejected: ({ issue }) => Effect.fail(StageError.make({ stage: 'instrument', reason: issue })),
})
