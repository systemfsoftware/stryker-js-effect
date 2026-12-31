import { Mutant, Options } from '@systemfsoftware/stryker-js-plugin-interface'
import core, {
  type DiffInputs as CoreDiffInputs,
  type MutantPrior as CoreMutantPrior,
  type MutantStatus as CoreMutantStatus,
  type PriorRecord as CorePriorRecord,
  type RefusalReason as CoreRefusalReason,
  type TimeoutKind as CoreTimeoutKind,
} from '@systemfsoftware/stryker-js-reuse-core'
import * as Arr from 'effect/Array'
import * as Option from 'effect/Option'
import * as Record from 'effect/Record'
import * as S from 'effect/Schema'

import { arrayOf, listOf, type ReuseTokens, reuseTokens } from './reuse-core.schema.js'

export const FormatIdentitySchema = S.Struct({
  formatId: S.String,
  ownerModule: S.String,
  ownerVersion: S.String,
})

export type FormatIdentity = S.Schema.Type<typeof FormatIdentitySchema>

export const ReuseRefusalReasonSchema = S.Literals([
  'semanticsChanged',
  'policyChanged',
  'runInputsChanged',
  'closureChanged',
  'closureAnalysisFailed',
  'programChanged',
  'flakyDependency',
  'timeoutUnreproduced',
  'noPriorRecord',
  'decidedPerRun',
])

export type ReuseRefusalReason = typeof ReuseRefusalReasonSchema.Type

export const ClosureDigestsSchema = S.Record(Mutant.MutantId, S.String)

export type ClosureDigests = S.Schema.Type<typeof ClosureDigestsSchema>

export const TimeoutKindSchema = S.Literals(['wallClock', 'hitLimit'])

export type TimeoutKind = typeof TimeoutKindSchema.Type

export const TimeoutEvidenceSchema = S.Struct({
  timeoutKind: TimeoutKindSchema,
  reproductions: S.Natural,
})

export type TimeoutEvidence = S.Schema.Type<typeof TimeoutEvidenceSchema>

const previousReuseRecordFields = {
  mutantId: Mutant.MutantId,
  closureDigest: S.optional(S.String),
  programDigest: S.optional(S.String),
  engineDigest: S.String,
  mutantSetPolicy: Options.MutantSetPolicy,
  runInputsDigest: S.String,
  timeoutKind: S.optional(TimeoutKindSchema),
  reproductions: S.optional(S.Natural),
  testsCompleted: S.optional(S.Natural),
  coveredBy: S.String.pipe(S.Array, S.optional),
  killedBy: S.String.pipe(S.Array, S.optional),
  subsumption: S.optional(Mutant.Subsumption),
}

const PreviousReuseRecordIgnoredSchema = S.Struct({
  ...previousReuseRecordFields,
  status: S.Literal('Ignored'),
  statusReason: Mutant.IgnoreStatusReasonText,
})

const PreviousReuseRecordSettledSchema = S.Struct({
  ...previousReuseRecordFields,
  status: Mutant.SettledStatusSchema,
  statusReason: S.optional(S.String),
})

export const PreviousReuseRecordSchema = S.Union([
  PreviousReuseRecordIgnoredSchema,
  PreviousReuseRecordSettledSchema,
])

export type PreviousReuseRecord = S.Schema.Type<typeof PreviousReuseRecordSchema>

const reuseMutantFields = {
  id: Mutant.MutantId,
  closureDigest: S.optional(S.String),
  programDigest: S.optional(S.String),
  timeoutKind: S.optional(TimeoutKindSchema),
  reproductions: S.optional(S.Natural),
  testsCompleted: S.optional(S.Natural),
  coveredBy: S.String.pipe(S.Array, S.optional),
  killedBy: S.String.pipe(S.Array, S.optional),
  subsumption: S.optional(Mutant.Subsumption),
  remembered: S.Boolean,
}

const ReuseMutantSchema = S.Union([
  S.Struct({
    ...reuseMutantFields,
    status: S.Literal('Ignored'),
    statusReason: Mutant.IgnoreStatusReasonText,
  }),
  S.Struct({
    ...reuseMutantFields,
    status: Mutant.SettledStatusSchema,
    statusReason: S.optional(S.String),
  }),
])

const ReuseFileSchema = S.Struct({
  mutants: S.Array(ReuseMutantSchema),
})

export const ReuseTestDefinitionSchema = S.Struct({
  id: S.String,
  name: S.String,
})

export const ReuseTestFileSchema = S.Struct({
  tests: S.Array(ReuseTestDefinitionSchema),
})

export type ReuseTestFile = typeof ReuseTestFileSchema.Type

export const ReuseTestFilesSchema = S.Record(S.String, ReuseTestFileSchema)

export type ReuseTestFiles = typeof ReuseTestFilesSchema.Type

export const ReuseReportSchema = S.Struct({
  engineDigest: S.String,
  mutantSetPolicy: Options.MutantSetPolicy,
  runInputsDigest: S.String,
  files: S.Record(S.String, ReuseFileSchema),
  testFiles: S.optional(ReuseTestFilesSchema),
})

export type ReuseReport = S.Schema.Type<typeof ReuseReportSchema>

export interface IncrementalDiffInput {
  readonly currentMutants: readonly Mutant.Mutant[]
  readonly previousRecords: readonly PreviousReuseRecord[]
  readonly closureDigestsByMutantId: Readonly<Record<Mutant.MutantId, string>>
  readonly closureAnalysisFailed: boolean
  readonly engineDigest: string
  readonly mutantSetPolicy: Options.MutantSetPolicy
  readonly runInputsDigest: string
  readonly force: boolean
  readonly flakyMutantIds?: readonly string[] | undefined
  readonly programDigest?: string | undefined
}

export type IncrementalDiffCoreOutcome =
  | { readonly kind: 'Remembered'; readonly record: PreviousReuseRecord }
  | { readonly kind: 'Run'; readonly refusal: ReuseRefusalReason }

export interface IncrementalDiffOutcomeEntry {
  readonly mutant: Mutant.Mutant
  readonly records: readonly PreviousReuseRecord[]
  readonly outcome: IncrementalDiffCoreOutcome
}

const NO_PREVIOUS_RECORDS: readonly PreviousReuseRecord[] = []

const flakyMutantIdsOf = (input: IncrementalDiffInput): readonly string[] =>
  Option.getOrElse(Option.fromUndefinedOr(input.flakyMutantIds), (): readonly string[] => [])

const recordsByIdOf = (
  records: readonly PreviousReuseRecord[],
): Record.ReadonlyRecord<Mutant.MutantId, readonly PreviousReuseRecord[]> =>
  Arr.groupBy(records, (record) => record.mutantId)

const coreStatusOf = (status: PreviousReuseRecord['status']): CoreMutantStatus => {
  switch (status) {
    case 'Ignored':
      return { $: 'StatusIgnored' }
    case 'Killed':
      return { $: 'StatusKilled' }
    case 'Survived':
      return { $: 'StatusSurvived' }
    case 'NoCoverage':
      return { $: 'StatusNoCoverage' }
    case 'CompileError':
      return { $: 'StatusCompileError' }
    case 'RuntimeError':
      return { $: 'StatusRuntimeError' }
    case 'Timeout':
      return { $: 'StatusTimeout' }
    case 'Pending':
      return { $: 'StatusPending' }
  }
}

const coreTimeoutKindOf = (kind: PreviousReuseRecord['timeoutKind']): CoreTimeoutKind => {
  if (kind === undefined) {
    return { $: 'TimeoutNone' }
  }
  return kind === 'wallClock' ? { $: 'TimeoutWallClock' } : { $: 'TimeoutHitLimit' }
}

const refusalReasonOf = (reason: CoreRefusalReason): ReuseRefusalReason => {
  switch (reason.$) {
    case 'RefusalSemanticsChanged':
      return 'semanticsChanged'
    case 'RefusalPolicyChanged':
      return 'policyChanged'
    case 'RefusalRunInputsChanged':
      return 'runInputsChanged'
    case 'RefusalClosureChanged':
      return 'closureChanged'
    case 'RefusalClosureAnalysisFailed':
      return 'closureAnalysisFailed'
    case 'RefusalProgramChanged':
      return 'programChanged'
    case 'RefusalFlakyDependency':
      return 'flakyDependency'
    case 'RefusalTimeoutUnreproduced':
      return 'timeoutUnreproduced'
    case 'RefusalNoPriorRecord':
      return 'noPriorRecord'
    case 'RefusalDecidedPerRun':
      return 'decidedPerRun'
  }
}

const coreRecordOf = (tokens: ReuseTokens, record: PreviousReuseRecord): CorePriorRecord => ({
  $: 'PriorRecord',
  mutant: tokens.tokenOf(record.mutantId),
  status: coreStatusOf(record.status),
  timeout_kind: coreTimeoutKindOf(record.timeoutKind),
  reproductions: Option.getOrElse(Option.fromUndefinedOr(record.reproductions), () => 0),
  has_subsumption: record.subsumption !== undefined,
  closure: tokens.digest(record.closureDigest),
  program: tokens.digest(record.programDigest),
  engine: tokens.tokenOf(record.engineDigest),
  policy: tokens.tokenOf(record.mutantSetPolicy),
  run_inputs: tokens.tokenOf(record.runInputsDigest),
})

const coreMutantOf = (
  tokens: ReuseTokens,
  input: IncrementalDiffInput,
  mutant: Mutant.Mutant,
  records: readonly PreviousReuseRecord[],
): CoreMutantPrior => ({
  $: 'MutantPrior',
  mutant: tokens.tokenOf(mutant.id),
  static: mutant.static === true,
  has_subsumption: mutant.subsumption !== undefined,
  closure: tokens.digest(input.closureDigestsByMutantId[mutant.id]),
  records: listOf(records.map((record) => coreRecordOf(tokens, record))),
})

const entriesOf = (input: IncrementalDiffInput) => {
  const recordsById = recordsByIdOf(input.previousRecords)
  return input.currentMutants.map((mutant) => ({
    mutant,
    records: Option.getOrElse(
      Record.get(recordsById, mutant.id),
      (): readonly PreviousReuseRecord[] => NO_PREVIOUS_RECORDS,
    ),
  }))
}

export const incrementalDiffOutcomesOf = (
  input: IncrementalDiffInput,
): readonly IncrementalDiffOutcomeEntry[] => {
  const tokens = reuseTokens()
  const entries = entriesOf(input)
  const inputs: CoreDiffInputs = {
    $: 'DiffInputs',
    engine: tokens.tokenOf(input.engineDigest),
    policy: tokens.tokenOf(input.mutantSetPolicy),
    run_inputs: tokens.tokenOf(input.runInputsDigest),
    program: tokens.digest(input.programDigest),
    closure_analysis_failed: input.closureAnalysisFailed,
    force: input.force,
    flaky: listOf(flakyMutantIdsOf(input).map((id) => tokens.tokenOf(id))),
  }
  const mutants = entries.map((entry) => coreMutantOf(tokens, input, entry.mutant, entry.records))
  const decisions = arrayOf(core.decide_incremental_diff({
    $: 'DiffCommand',
    inputs,
    mutants: listOf(mutants),
  }))
  const outcomes: IncrementalDiffOutcomeEntry[] = []
  for (const [index, decision] of decisions.entries()) {
    const entry = entries[index]
    if (entry === undefined) {
      continue
    }
    if (decision.$ === 'MutantToRun') {
      outcomes.push({
        mutant: entry.mutant,
        records: entry.records,
        outcome: { kind: 'Run', refusal: refusalReasonOf(decision.refusal) },
      })
      continue
    }
    const record = entry.records[decision.record]
    if (record === undefined) {
      throw new Error(
        `Reuse core selected record ${decision.record} outside ${entry.records.length} records for mutant ${entry.mutant.id}`,
      )
    }
    outcomes.push({
      mutant: entry.mutant,
      records: entry.records,
      outcome: { kind: 'Remembered', record },
    })
  }
  return outcomes
}

if (import.meta.vitest !== void 0) {
  const { it } = await import('@systemfsoftware/vitest')
  const Arr = await import('effect/Array')
  const Result = await import('effect/Result')

  const reasonSeeds: ReadonlyArray<string | undefined> = [
    undefined,
    '',
    'Remembered',
    'arid-logging',
    'arid-logging:',
    'arid-logging: Effect.logInfo',
    'made-up-rule: x',
    'wall-clock-timeout',
  ]

  const recordLineOf = (status: Mutant.MutantStatus, statusReason: string | undefined) => ({
    id: '0000000000000001',
    status,
    remembered: false,
    ...(statusReason === undefined ? {} : { statusReason }),
  })

  const decodesRecordLine = (status: Mutant.MutantStatus, statusReason: string | undefined): boolean =>
    Result.isSuccess(S.decodeUnknownResult(ReuseMutantSchema)(recordLineOf(status, statusReason)))

  const namesAnIgnoreRule = (reason: string | undefined): boolean =>
    reason !== undefined && Mutant.IgnoreRuleId.members.some(({ literal }) => reason.startsWith(`${literal}: `))

  it.prop(
    '∀sr_RecordLineRefusal_≡IgnoredOnlyWithAnIgnoreRuleReason',
    { of: [Mutant.MutantStatusSchema, S.UndefinedOr(S.String)], subject: decodesRecordLine },
    (subject, [status, drawn]) =>
      Arr.every(
        Arr.prepend(reasonSeeds, drawn),
        (reason) => subject(status, reason) === (status !== 'Ignored' || namesAnIgnoreRule(reason)),
      ),
  )
}
