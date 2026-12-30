import { Sandwich } from '@systemfsoftware/effect-cell-types'
import { type OutputMode, SpanTaxonomy } from '@systemfsoftware/stryker-js-cli-contract'
import { Mutant } from '@systemfsoftware/stryker-js-plugin-interface'
import type { Options } from '@systemfsoftware/stryker-js-plugin-interface'
import * as Effect from 'effect/Effect'
import * as FileSystem from 'effect/FileSystem'
import * as Option from 'effect/Option'
import * as Path from 'effect/Path'
import * as Result from 'effect/Result'
import * as S from 'effect/Schema'

import { relativeNormalizedFileName } from '../modules/files.js'
import { readConfig } from '../modules/lifecycle.js'
import type { MutationTestDone } from '../modules/lifecycle.js'
import type { EnginePorts } from '../modules/lifecycle.js'
import { PriorReportDocument } from '../modules/survivors.js'
import { admitMutantRerun, type PriorMutantShape, RerunRefused } from './admit-mutant-rerun.workflow.js'

export type MutantRerunSettled = void | MutationTestDone

export interface MutantRerunRun {
  readonly ids: ReadonlyArray<string>
  readonly mutateSpans: ReadonlyArray<string>
  readonly resolvedOptions: Options.StrykerOptions
}

export interface MutantRerunSettlement {
  readonly runAdmitted: (run: MutantRerunRun) => Effect.Effect<MutantRerunSettled, never, EnginePorts>
}

export interface MutantRerunInput {
  readonly ids: ReadonlyArray<string>
  readonly cliOptions: Options.PartialStrykerOptions
  readonly mode: OutputMode.OutputMode
  readonly basePath: string
  readonly settle: MutantRerunSettlement
}

const DEFAULT_PRIOR_REPORT = 'reports/mutation/mutation.json'

const resolveRerunOptions = Effect.fnUntraced(function*(input: {
  readonly cliOptions: Options.PartialStrykerOptions
  readonly mode: OutputMode.OutputMode
  readonly basePath: string
}) {
  return yield* readConfig(input.cliOptions, { command: 'run', mode: input.mode, basePath: input.basePath })
})

const priorReportText = Effect.fnUntraced(function*(priorReportPath: string) {
  const fs = yield* FileSystem.FileSystem
  return yield* fs.readFileString(priorReportPath).pipe(
    Effect.option,
    Effect.map(Option.getOrElse(() => '')),
  )
})

const priorMutantsOf = (
  text: string,
  basePath: string,
  path: Path.Path,
): Result.Result<ReadonlyArray<typeof PriorMutantShape.Type>, S.SchemaError> =>
  Option.match(S.decodeOption(S.fromJsonString(PriorReportDocument))(text), {
    onNone: (): Result.Result<ReadonlyArray<typeof PriorMutantShape.Type>, S.SchemaError> => Result.succeed([]),
    onSome: (document) =>
      Result.map(
        Result.all(
          Object.entries(document.files).map(([file, fileResult]) => {
            const nativeFileName = path.join(basePath, file)
            const separator = path.sep === '\\' ? '\\' : '/'
            const relativeFileName = relativeNormalizedFileName(nativeFileName, basePath)
            return Result.map(
              Mutant.canonicalFileNameOf(nativeFileName, separator),
              (fileName) =>
                fileResult.mutants.map((mutant): typeof PriorMutantShape.Type => ({
                  _tag: 'Mutant',
                  id: mutant.id,
                  fileName,
                  mutatorName: Mutant.MutatorName.make(mutant.mutatorName),
                  replacement: mutant.replacement ?? mutant.mutatorName,
                  location: mutant.location,
                  relativeFileName,
                  probeEligibility: Mutant.Unprobed.make({ reason: 'not-decided' }),
                })),
            )
          }),
        ),
        (groups) => groups.flat(),
      ),
  })

const readMutantRerun = Effect.fnUntraced(function*(input: MutantRerunInput) {
  const path = yield* Path.Path
  const resolvedOptions = yield* resolveRerunOptions({
    cliOptions: input.cliOptions,
    mode: input.mode,
    basePath: input.basePath,
  })
  const priorReportPath = path.resolve(input.basePath, DEFAULT_PRIOR_REPORT)
  const text = yield* priorReportText(priorReportPath)
  const priorMutants = yield* Effect.fromResult(priorMutantsOf(text, input.basePath, path)).pipe(
    Effect.mapError((cause) =>
      RerunRefused.make({
        exitClass: 'ConfigError',
        unknownIds: [],
        reason: `Cannot read a prior report file name at ${priorReportPath}: ${cause.message}`,
      })
    ),
  )
  return {
    ids: [...input.ids],
    priorMutants,
    priorReportPath,
    resolvedOptions,
    settle: input.settle,
  }
})

export const mutantRerunAdmissionCell = Sandwich.named(SpanTaxonomy.Spans.rerun.name)(readMutantRerun)
  .decide(admitMutantRerun)
  .write({
    RerunAdmitted: (admitted, raw) =>
      raw.settle.runAdmitted({
        ids: admitted.ids,
        mutateSpans: admitted.mutateSpans,
        resolvedOptions: raw.resolvedOptions,
      }),
    RerunRefused: (refused) => Effect.flatMap(S.decodeEffect(RerunRefused)(refused), (decoded) => Effect.fail(decoded)),
    CommandRejected: ({ issue }) =>
      Effect.fail(RerunRefused.make({ exitClass: 'ConfigError', unknownIds: [], reason: issue })),
  })
