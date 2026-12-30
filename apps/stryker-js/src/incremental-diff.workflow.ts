import { Workflow } from '@systemfsoftware/effect-cell-types'
import { Mutant, Options } from '@systemfsoftware/stryker-js-plugin-interface'
import * as Arr from 'effect/Array'
import * as Boolean from 'effect/Boolean'
import * as Match from 'effect/Match'
import * as Option from 'effect/Option'
import * as Result from 'effect/Result'
import * as S from 'effect/Schema'

import {
  incrementalDiffOutcomesOf,
  PreviousReuseRecordSchema,
  type ReuseRefusalReason,
  ReuseRefusalReasonSchema,
  TimeoutEvidenceSchema,
  TimeoutKindSchema,
} from './IncrementalDiff.schema.js'
import type { PreviousReuseRecord, TimeoutEvidence } from './IncrementalDiff.schema.js'

const IncrementalDiffTypeId: unique symbol = Symbol.for('@systemfsoftware/stryker-js/IncrementalDiff')
type IncrementalDiffTypeId = typeof IncrementalDiffTypeId

export class IncrementalDiffCommand
  extends S.TaggedClass<IncrementalDiffCommand, { readonly brand: unique symbol }>()('IncrementalDiffCommand', {
    currentMutants: S.Array(Mutant.Mutant),
    previousRecords: S.Array(PreviousReuseRecordSchema),
    closureDigestsByMutantId: S.Record(Mutant.MutantId, S.String),
    closureAnalysisFailed: S.Boolean,
    engineDigest: S.String,
    mutantSetPolicy: Options.MutantSetPolicy,
    runInputsDigest: S.String,
    force: S.Boolean,
    flakyMutantIds: S.String.pipe(S.Array, S.optional),
    programDigest: S.optional(S.String),
  })
{
  static readonly [Workflow.InstrumentationBrand] = {
    force: 'stryker.incremental_diff.force',
  } as const
}

const rememberedFields = {
  mutantId: Mutant.MutantId,
  timeoutKind: S.optional(TimeoutKindSchema),
  reproductions: S.optional(S.Natural),
  testsCompleted: S.optional(S.Finite),
  coveredBy: S.String.pipe(S.Array, S.optional),
  killedBy: S.String.pipe(S.Array, S.optional),
}

export class MutantRememberedIgnored
  extends S.TaggedClass<MutantRememberedIgnored, { readonly brand: unique symbol }>()('MutantRemembered', {
    ...rememberedFields,
    status: S.Literal('Ignored'),
    statusReason: Mutant.IgnoreStatusReasonText,
  })
{
  readonly [IncrementalDiffTypeId] = IncrementalDiffTypeId
}

export class MutantRememberedSettled
  extends S.TaggedClass<MutantRememberedSettled, { readonly brand: unique symbol }>()('MutantRemembered', {
    ...rememberedFields,
    status: Mutant.SettledStatusSchema,
    statusReason: S.optional(S.String),
  })
{
  readonly [IncrementalDiffTypeId] = IncrementalDiffTypeId
}

export const MutantRemembered = S.Union([MutantRememberedIgnored, MutantRememberedSettled])
export type MutantRemembered = typeof MutantRemembered.Type

export class MutantToRun extends S.TaggedClass<MutantToRun, { readonly brand: unique symbol }>()('MutantToRun', {
  mutant: Mutant.Mutant,
  refusal: ReuseRefusalReasonSchema,
  priorTimeout: S.optional(TimeoutEvidenceSchema),
}) {
  readonly [IncrementalDiffTypeId] = IncrementalDiffTypeId
}

export type IncrementalDiffDecision = MutantRemembered | MutantToRun

const timeoutEvidenceOf = (record: PreviousReuseRecord): Option.Option<TimeoutEvidence> =>
  Option.map(
    Option.fromUndefinedOr(record.timeoutKind),
    (timeoutKind) => ({
      timeoutKind,
      reproductions: Option.getOrElse(Option.fromUndefinedOr(record.reproductions), () => 0),
    }),
  )

const rememberedOptionalFieldsOf = (record: PreviousReuseRecord) => ({
  ...Option.match(Option.fromUndefinedOr(record.timeoutKind), {
    onNone: () => ({}),
    onSome: (timeoutKind) => ({ timeoutKind }),
  }),
  ...Option.match(Option.fromUndefinedOr(record.reproductions), {
    onNone: () => ({}),
    onSome: (reproductions) => ({ reproductions }),
  }),
  ...Option.match(Option.fromUndefinedOr(record.testsCompleted), {
    onNone: () => ({}),
    onSome: (testsCompleted) => ({ testsCompleted }),
  }),
  ...Option.match(Option.fromUndefinedOr(record.coveredBy), {
    onNone: () => ({}),
    onSome: (coveredBy) => ({ coveredBy: [...coveredBy] }),
  }),
  ...Option.match(Option.fromUndefinedOr(record.killedBy), {
    onNone: () => ({}),
    onSome: (killedBy) => ({ killedBy: [...killedBy] }),
  }),
})

type IgnoredRecord = Extract<PreviousReuseRecord, { readonly status: 'Ignored' }>
type SettledRecord = Exclude<PreviousReuseRecord, IgnoredRecord>

const rememberedIgnoredOf = (mutant: Mutant.Mutant) => (record: IgnoredRecord): MutantRemembered =>
  MutantRememberedIgnored.make({
    mutantId: mutant.id,
    status: 'Ignored',
    statusReason: record.statusReason,
    ...rememberedOptionalFieldsOf(record),
  })

const rememberedSettledOf = (mutant: Mutant.Mutant) => (record: SettledRecord): MutantRemembered =>
  MutantRememberedSettled.make({
    mutantId: mutant.id,
    status: record.status,
    statusReason: record.statusReason,
    ...rememberedOptionalFieldsOf(record),
  })

const rememberedOf = (mutant: Mutant.Mutant, record: PreviousReuseRecord): MutantRemembered => {
  const settled = rememberedSettledOf(mutant)
  return Match.value(record).pipe(
    Match.discriminatorsExhaustive('status')({
      Ignored: rememberedIgnoredOf(mutant),
      Killed: settled,
      Survived: settled,
      NoCoverage: settled,
      CompileError: settled,
      RuntimeError: settled,
      Timeout: settled,
      Pending: settled,
    }),
  )
}

const priorTimeoutField = (
  refusal: ReuseRefusalReason,
  records: readonly PreviousReuseRecord[],
) =>
  Boolean.match(refusal === 'timeoutUnreproduced', {
    onTrue: () =>
      Option.match(Arr.last(records), {
        onNone: (): Readonly<Record<string, never>> => ({}),
        onSome: (newest) =>
          Option.match(timeoutEvidenceOf(newest), {
            onNone: (): Readonly<Record<string, never>> => ({}),
            onSome: (priorTimeout) => ({ priorTimeout }),
          }),
      }),
    onFalse: (): Readonly<Record<string, never>> => ({}),
  })

const decideChanged = (command: IncrementalDiffCommand): readonly IncrementalDiffDecision[] =>
  incrementalDiffOutcomesOf({
    currentMutants: command.currentMutants,
    previousRecords: command.previousRecords,
    closureDigestsByMutantId: command.closureDigestsByMutantId,
    closureAnalysisFailed: command.closureAnalysisFailed,
    engineDigest: command.engineDigest,
    mutantSetPolicy: command.mutantSetPolicy,
    runInputsDigest: command.runInputsDigest,
    force: command.force,
    flakyMutantIds: command.flakyMutantIds,
    programDigest: command.programDigest,
  }).map(({ mutant, records, outcome }) =>
    outcome.kind === 'Remembered'
      ? rememberedOf(mutant, outcome.record)
      : MutantToRun.make({ mutant, refusal: outcome.refusal, ...priorTimeoutField(outcome.refusal, records) })
  )

const decide = (command: IncrementalDiffCommand): Result.Result<readonly IncrementalDiffDecision[], never> =>
  Result.succeed(decideChanged(command))

export const incrementalDiff = Workflow.make({
  command: IncrementalDiffCommand,
  decision: S.Array(S.Union([MutantRemembered, MutantToRun])),
  error: S.Never,
  decide,
})
