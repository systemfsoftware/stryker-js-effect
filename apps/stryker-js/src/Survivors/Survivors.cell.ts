import { Sandwich } from '@systemfsoftware/effect-cell-types'
import { type OutputMode, SpanTaxonomy } from '@systemfsoftware/stryker-js-cli-contract'
import { Mutant } from '@systemfsoftware/stryker-js-plugin-interface'
import type { Options } from '@systemfsoftware/stryker-js-plugin-interface'
import * as Boolean from 'effect/Boolean'
import * as Digest from 'effect/crypto/Digest'
import * as Effect from 'effect/Effect'
import * as FileSystem from 'effect/FileSystem'
import * as Match from 'effect/Match'
import * as Option from 'effect/Option'
import * as Path from 'effect/Path'
import * as Predicate from 'effect/Predicate'
import * as Result from 'effect/Result'
import * as S from 'effect/Schema'

import { ConfigFileUnreadableError } from '../modules/configuration.js'
import { StrykerPackage } from '../modules/core.js'
import { relativeNormalizedFileName } from '../modules/files.js'
import { readConfig } from '../modules/lifecycle.js'
import type { MutationTestDone } from '../modules/lifecycle.js'
import type { EnginePorts } from '../modules/lifecycle.js'
import { admitSurvivorsRun, AdmitSurvivorsRunCommand, Admitted, SurvivorsRejection } from '../modules/reporting.js'
import { MutationReportFileName } from '../modules/reporting.js'
import { PriorReportDocument, type PriorReportMutant } from './Survivors.schema.js'

export type SurvivorsSettled = void | MutationTestDone

export interface AdmittedRun {
  readonly admitted: Admitted
  readonly resolvedOptions: Options.StrykerOptions
  readonly priorReportPath: string
}

export interface SurvivorsSettlement {
  readonly runAdmitted: (run: AdmittedRun) => Effect.Effect<SurvivorsSettled, never, EnginePorts>
  readonly reportNoSurvivors: (resolvedOptions: Options.StrykerOptions) => Effect.Effect<SurvivorsSettled>
}

export interface SurvivorsAdmissionInput {
  readonly cliOptions: Options.PartialStrykerOptions
  readonly mode: OutputMode.OutputMode
  readonly basePath: string
  readonly settle: SurvivorsSettlement
}

const DEFAULT_SURVIVORS_PRIOR_REPORT = `reports/${MutationReportFileName.literal}`

const EMPTY_CONFIG: Record<string, string> = {}

const encoder = new TextEncoder()

const SOURCE_HASH_CONCURRENCY = 24

type ResolveAbsolutePath = (file: string) => string

type RelativizeFileName = (fileName: string) => string

const priorSourceHashesOf = Effect.fnUntraced(function*(priorReport: PriorReportDocument) {
  const digest = yield* Digest.Digest
  return Object.fromEntries(
    yield* Effect.forEach(
      Object.entries(priorReport.files),
      ([file, fileResult]) =>
        Effect.map(
          digest.digestHex(Digest.sha256, encoder.encode(fileResult.source)),
          (hash) => [file, hash] as const,
        ),
      { concurrency: SOURCE_HASH_CONCURRENCY },
    ),
  )
})

const survivorLocationOf = (mutant: PriorReportMutant) => ({
  start: {
    line: mutant.location.start.line,
    column: mutant.location.start.column,
  },
  end: {
    line: mutant.location.end.line,
    column: mutant.location.end.column,
  },
})

const reportMutantToMutant = (
  file: string,
  mutant: PriorReportMutant,
  resolveAbsolutePath: ResolveAbsolutePath,
  relativize: RelativizeFileName,
) => {
  const fileName = resolveAbsolutePath(file)
  return {
    _tag: 'Mutant' as const,
    id: mutant.id,
    fileName,
    relativeFileName: relativize(fileName),
    mutatorName: mutant.mutatorName,
    replacement: mutant.replacement ?? mutant.mutatorName,
    location: survivorLocationOf(mutant),
  }
}

const extractSurvivors = (
  priorReport: PriorReportDocument,
  resolveAbsolutePath: ResolveAbsolutePath,
  relativize: RelativizeFileName,
) =>
  Object.entries(priorReport.files).flatMap(([file, fileResult]) =>
    fileResult.mutants
      .filter((mutant) => S.is(Mutant.SurvivorStatusSchema)(mutant.status))
      .map((mutant) => reportMutantToMutant(file, mutant, resolveAbsolutePath, relativize))
  )

const resolveAbsolutePathOf = (basePath: string): ResolveAbsolutePath => (file) => `${basePath}/${file}`

const priorReportPathOf = (resolved: Options.StrykerOptions) =>
  Option.getOrElse(
    Option.filter(Option.fromUndefinedOr(resolved['survivorsPriorReport']), Predicate.isString),
    () => DEFAULT_SURVIVORS_PRIOR_REPORT,
  )

export interface PriorReportRead<A = unknown> {
  readonly found: boolean
  readonly raw: A
}

const resolveSurvivorsRunOptions = Effect.fn(SpanTaxonomy.Spans.survivorsAdmissionResolveOptions.name)(
  function*(input: {
    readonly cliOptions: Options.PartialStrykerOptions
    readonly mode: OutputMode.OutputMode
    readonly basePath: string
  }) {
    return yield* readConfig(input.cliOptions, {
      command: 'run',
      mode: input.mode,
      basePath: input.basePath,
    })
  },
)

const readPriorReport = Effect.fn(SpanTaxonomy.Spans.survivorsAdmissionReadPriorReport.name)(
  function*(priorReportPath: string) {
    const fs = yield* FileSystem.FileSystem
    return yield* fs.readFileString(priorReportPath).pipe(
      Effect.map((text): PriorReportRead => ({
        found: true,
        raw: Result.match(S.decodeResult(S.fromJsonString(S.Unknown))(text), {
          onFailure: () => text,
          onSuccess: (value) => value,
        }),
      })),
      Effect.catchTag('PlatformError', (cause) =>
        Match.value(cause.reason).pipe(
          Match.tag('NotFound', () => Effect.succeed<PriorReportRead>({ found: false, raw: undefined })),
          Match.orElse(() => Effect.fail(ConfigFileUnreadableError.make({ file: priorReportPath, cause }))),
        )),
    )
  },
)

const priorReportFileKeys = <A = unknown>(raw: A) =>
  Option.getOrElse(
    Option.map(
      Option.flatMap(
        Option.liftPredicate(raw, Match.record),
        (document) => Option.liftPredicate(document['files'], Match.record),
      ),
      (files) => Object.keys(files),
    ),
    (): readonly string[] => [],
  )

const readSourceFile = Effect.fn(SpanTaxonomy.Spans.survivorsAdmissionReadSource.name)(function*(file: string) {
  const fs = yield* FileSystem.FileSystem
  return yield* fs.readFileString(file).pipe(
    Effect.mapError((cause) => ConfigFileUnreadableError.make({ file, cause })),
  )
})

const currentSourceHashesFor = Effect.fn(SpanTaxonomy.Spans.survivorsAdmissionHashSources.name)(
  function*(basePath: string, files: readonly string[]) {
    const digest = yield* Digest.Digest
    const path = yield* Path.Path
    const pairs = yield* Effect.forEach(
      files,
      (file) =>
        Effect.gen(function*() {
          const content = yield* readSourceFile(path.resolve(basePath, file))
          const hash = yield* digest.digestHex(Digest.sha256, encoder.encode(content))
          return [file, hash] as const
        }),
      { concurrency: SOURCE_HASH_CONCURRENCY },
    )
    return Object.fromEntries(pairs)
  },
)

export type SurvivorsRaw = typeof AdmitSurvivorsRunCommand.Encoded & {
  readonly resolvedOptions: Options.StrykerOptions
  readonly priorReportPath: string
}

const survivorsRawOf = Effect.fnUntraced(function*(input: {
  readonly read: PriorReportRead
  readonly resolvedOptions: Options.StrykerOptions
  readonly priorReportPath: string
  readonly basePath: string
  readonly sourceContentHashes: Record<string, string>
}) {
  const { read, resolvedOptions, priorReportPath, basePath, sourceContentHashes } = input
  const relativize: RelativizeFileName = (fileName) => relativeNormalizedFileName(fileName, basePath)
  const resolveAbsolutePath = resolveAbsolutePathOf(basePath)
  const prior = yield* Boolean.match(read.found, {
    onFalse: () =>
      Effect.succeed(
        Option.none<{ readonly document: PriorReportDocument; readonly hashes: Record<string, string> }>(),
      ),
    onTrue: () =>
      Effect.gen(function*() {
        const document = yield* S.decodeUnknownEffect(PriorReportDocument)(read.raw)
        return Option.some({ document, hashes: yield* priorSourceHashesOf(document) })
      }),
  })
  return Option.match(prior, {
    onNone: (): SurvivorsRaw => ({
      currentConfig: resolvedOptions,
      frameworkVersion: StrykerPackage.version,
      priorReport: undefined,
      priorSourceHashes: {},
      priorSurvivors: [],
      sourceContentHashes,
      resolvedOptions,
      priorReportPath,
    }),
    onSome: ({ document, hashes }): SurvivorsRaw => ({
      currentConfig: resolvedOptions,
      frameworkVersion: StrykerPackage.version,
      priorReport: {
        config: Option.getOrElse(Option.fromNullishOr(document.config), () => EMPTY_CONFIG),
        frameworkVersion: Option.getOrUndefined(
          Option.flatMap(
            Option.fromNullishOr(document.framework),
            (framework) => Option.fromNullishOr(framework.version),
          ),
        ),
      },
      priorSourceHashes: hashes,
      priorSurvivors: extractSurvivors(document, resolveAbsolutePath, relativize),
      sourceContentHashes,
      resolvedOptions,
      priorReportPath,
    }),
  })
})

const readSurvivorsAdmission = Effect.fn(SpanTaxonomy.Spans.survivorsAdmissionGather.name)(
  function*(input: SurvivorsAdmissionInput) {
    const path = yield* Path.Path
    const resolvedOptions = yield* resolveSurvivorsRunOptions({
      cliOptions: input.cliOptions,
      mode: input.mode,
      basePath: input.basePath,
    })
    const priorReportPath = path.resolve(input.basePath, priorReportPathOf(resolvedOptions))
    const read = yield* readPriorReport(priorReportPath)
    const sourceContentHashes = yield* currentSourceHashesFor(input.basePath, priorReportFileKeys(read.raw))
    const raw = yield* survivorsRawOf({
      read,
      resolvedOptions,
      priorReportPath,
      basePath: input.basePath,
      sourceContentHashes,
    })
    return { ...raw, settle: input.settle }
  },
)

export const survivorsAdmissionCell = Sandwich.named(SpanTaxonomy.Spans.survivorsAdmission.name)(readSurvivorsAdmission)
  .decide(admitSurvivorsRun)
  .write({
    Admitted: (admitted, raw) =>
      Effect.flatMap(
        S.decodeEffect(Admitted)(admitted),
        (decoded) =>
          raw.settle.runAdmitted({
            admitted: decoded,
            resolvedOptions: raw.resolvedOptions,
            priorReportPath: raw.priorReportPath,
          }),
      ),
    NoSurvivors: (_outcome, raw) => raw.settle.reportNoSurvivors(raw.resolvedOptions),
    SurvivorsRejection: (rejection) => Effect.fail(SurvivorsRejection.make(rejection)),
    CommandRejected: ({ issue }) => Effect.fail(SurvivorsRejection.make({ reason: 'mismatch', remediation: issue })),
  })
