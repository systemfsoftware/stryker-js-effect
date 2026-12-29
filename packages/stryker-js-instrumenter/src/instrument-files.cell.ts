import { Cell, Sandwich } from '@systemfsoftware/effect-cell-types'
import { SpanTaxonomy } from '@systemfsoftware/stryker-js-cli-contract'
import { Mutant } from '@systemfsoftware/stryker-js-plugin-interface'
import type * as Digest from 'effect/crypto/Digest'
import * as Effect from 'effect/Effect'
import * as Result from 'effect/Result'

import { admitInstrumentFiles } from './admit-instrument-files.workflow.js'
import { collectMutants, fileOutcome, isParsedOutcome, type ParsedFile, skipsOf, transformInto } from './Format.js'
import type { FormatRegistry } from './Format.schema.js'
import {
  type FileSchema,
  type InstrumenterOptions,
  InstrumentError,
  InstrumentFilesCommand,
  InstrumentFileSkip,
  InstrumentResult,
} from './Instrument.schema.js'
import { PrintFailed } from './print/PrintFailed.schema.js'
import { print } from './Printer.js'
import { createMutantCollector } from './Transformer.service.js'

type FileDescription = typeof FileSchema.Type

export interface InstrumentFilesInput {
  readonly files: readonly FileDescription[]
  readonly options: InstrumenterOptions
  readonly registry: FormatRegistry
}

type InstrumentFilesRaw = typeof InstrumentFilesCommand.Encoded & {
  readonly version: 'instrument-files'
  readonly files: readonly FileDescription[]
  readonly registry: FormatRegistry
  readonly parsed: readonly ParsedFile[]
  readonly mutants: readonly Mutant.Mutant[]
}

const skippedOf = (raw: InstrumentFilesRaw): readonly InstrumentFileSkip[] =>
  raw.skipped.map(({ extension, file, reason }) => InstrumentFileSkip.make({ extension, file, reason }))

const printedFile = (
  raw: InstrumentFilesRaw,
  { file, ast }: ParsedFile,
): Result.Result<FileDescription, PrintFailed> =>
  Result.map(print(ast, raw.registry.entryForFormat), (content) => ({
    name: file.name,
    mutate: file.mutate,
    content,
  }))

const printedFiles = (raw: InstrumentFilesRaw): Effect.Effect<readonly FileDescription[], InstrumentError> =>
  Effect.forEach(
    raw.parsed,
    (parsed) => Effect.fromResult(printedFile(raw, parsed)),
    { concurrency: 1 },
  ).pipe(
    Effect.mapError((failure) => InstrumentError.make({ message: failure.message, cause: failure })),
  )

const instrumentedResult = (raw: InstrumentFilesRaw): Effect.Effect<InstrumentResult, InstrumentError> =>
  Effect.map(
    printedFiles(raw),
    (files) =>
      InstrumentResult.make({
        files: [...files],
        mutants: [...raw.mutants],
        skipped: skippedOf(raw),
      }),
  )

const skippedOnlyResult = (raw: InstrumentFilesRaw): InstrumentResult =>
  InstrumentResult.make({ files: [], mutants: [], skipped: skippedOf(raw) })

const readInstrumentFiles = Effect.fn(SpanTaxonomy.Spans.instrumentReadFiles.name)(function*(
  input: InstrumentFilesInput,
): Effect.fn.Return<InstrumentFilesRaw, InstrumentError, Digest.Digest> {
  const outcomes = yield* Effect.forEach(
    input.files,
    (file) => fileOutcome({ registry: input.registry, file }),
    { concurrency: 1 },
  )
  const parsed = outcomes.filter(isParsedOutcome).map((outcome) => outcome.parsed)
  const collector = createMutantCollector()
  yield* Effect.forEach(
    parsed,
    ({ file, ast }) => transformInto({ registry: input.registry, collector, file, ast, options: input.options }),
    { concurrency: 1 },
  )
  const mutants = yield* collectMutants(collector)
  const skipped = outcomes.flatMap(skipsOf)
  return {
    _tag: 'InstrumentFilesCommand',
    version: 'instrument-files',
    fileCount: input.files.length,
    claimedCount: parsed.length,
    skipped,
    files: input.files,
    registry: input.registry,
    parsed,
    mutants,
  }
})

export const instrumentFilesCell: Cell.Cell<InstrumentFilesInput, InstrumentResult, InstrumentError, Digest.Digest> =
  Sandwich
    .named('stryker.instrument.files')(
      (input: InstrumentFilesInput) => readInstrumentFiles(input),
    )
    .decide(admitInstrumentFiles)
    .write({
      InstrumentFilesAdmitted: (_admitted, raw) => instrumentedResult(raw),
      InstrumentFilesSkippedOnly: (_skipped, raw) => Effect.succeed(skippedOnlyResult(raw)),
      CommandRejected: ({ issue }) => Effect.fail(InstrumentError.make({ message: issue, cause: new Error(issue) })),
    })
