import { Mutant, TestRunner } from '@systemfsoftware/stryker-js-plugin-interface'
import core, {
  type DryRunPrior as CoreDryRunPrior,
  type DryRunReuseDecision as CoreDryRunReuseDecision,
  type DryRunStaleReason as CoreDryRunStaleReason,
  type PriorFallback as CorePriorFallback,
} from '@systemfsoftware/stryker-js-reuse-core'
import * as Match from 'effect/Match'
import * as S from 'effect/Schema'

import { listOf, type ReuseTokens, reuseTokens } from './reuse-core.schema.js'

export const DryRunCoverageSchema = S.Struct({
  tests: S.Array(TestRunner.TestResultSchema),
  mutantCoverage: S.optional(Mutant.MutantCoverageSchema),
  globalTestInputs: S.Array(S.String),
  testFileModules: S.optionalKey(S.Record(S.String, S.Array(S.String))),
  timeOverheadMs: S.Finite,
  flakyTestIds: S.Array(S.String),
  flakyMutantIds: S.Array(S.String),
  testClosureDigest: S.optionalKey(S.String),
  runInputsDigest: S.String,
  projectRoot: S.optionalKey(S.String),
})

export type DryRunCoverage = S.Schema.Type<typeof DryRunCoverageSchema>

export const RecordedRootSchema = S.TaggedStruct('RecordedRoot', { path: S.String })

export const UnrecordedRootSchema = S.TaggedStruct('UnrecordedRoot', {})

export const CoverageRootSchema = S.Union([RecordedRootSchema, UnrecordedRootSchema])

export type CoverageRoot = typeof CoverageRootSchema.Type

export const PriorUnderCurrentRootSchema = S.TaggedStruct('PriorUnderCurrentRoot', {
  testClosureDigest: S.String,
  runInputsDigest: S.String,
})

export type PriorUnderCurrentRoot = typeof PriorUnderCurrentRootSchema.Type

export const DryRunReusePriorSchema = S.Union([
  S.TaggedStruct('NoPriorCoverage', {}),
  PriorUnderCurrentRootSchema,
  S.TaggedStruct('PriorUnderOtherRoots', {}),
  S.TaggedStruct('PriorRootUnrecorded', {}),
])

export type DryRunReusePrior = typeof DryRunReusePriorSchema.Type

export const DryRunRunReasonSchema = S.Literals([
  'noPriorCoverage',
  'closureUnavailable',
  'closureChanged',
  'runInputsChanged',
  'forced',
  'rootChanged',
  'rootUnrecorded',
])

export type DryRunRunReason = typeof DryRunRunReasonSchema.Type

export const DryRunPassSchema = S.Struct({
  tests: S.Array(TestRunner.TestResultSchema),
  mutantCoverage: S.optional(Mutant.MutantCoverageSchema),
})

export type DryRunPass = S.Schema.Type<typeof DryRunPassSchema>

export const ReportedDryRunCoverageSchema = S.Struct({
  dryRunCoverage: S.optionalKey(DryRunCoverageSchema),
})

export type ReportedDryRunCoverage = S.Schema.Type<typeof ReportedDryRunCoverageSchema>

export type DryRunReuseOutcome =
  | { readonly kind: 'Reused'; readonly testClosureDigest: string }
  | { readonly kind: 'Stale'; readonly reason: DryRunRunReason }

export interface DryRunReuseInputs {
  readonly prior: DryRunReusePrior
  readonly currentTestClosureDigest: string | undefined
  readonly currentRunInputsDigest: string
  readonly force: boolean
}

const staleReasonOf = (reason: CoreDryRunStaleReason): DryRunRunReason => {
  switch (reason.$) {
    case 'StaleForced':
      return 'forced'
    case 'StaleRootChanged':
      return 'rootChanged'
    case 'StaleRootUnrecorded':
      return 'rootUnrecorded'
    case 'StaleNoPriorCoverage':
      return 'noPriorCoverage'
    case 'StaleClosureUnavailable':
      return 'closureUnavailable'
    case 'StaleClosureChanged':
      return 'closureChanged'
    case 'StaleRunInputsChanged':
      return 'runInputsChanged'
  }
}

const outcomeOfCore = (tokens: ReuseTokens, decision: CoreDryRunReuseDecision): DryRunReuseOutcome =>
  decision.$ === 'CoverageReused'
    ? { kind: 'Reused', testClosureDigest: tokens.textOf(decision.closure) }
    : { kind: 'Stale', reason: staleReasonOf(decision.reason) }

const corePriorOf = (tokens: ReuseTokens, prior: DryRunReusePrior): CoreDryRunPrior =>
  Match.value(prior).pipe(
    Match.tag('PriorUnderOtherRoots', (): CoreDryRunPrior => ({ $: 'PriorOtherRoots' })),
    Match.tag('PriorRootUnrecorded', (): CoreDryRunPrior => ({ $: 'PriorUnrecordedRoot' })),
    Match.tag('NoPriorCoverage', (): CoreDryRunPrior => ({ $: 'PriorNone' })),
    Match.tag('PriorUnderCurrentRoot', ({ testClosureDigest, runInputsDigest }): CoreDryRunPrior => ({
      $: 'PriorCurrentRoot',
      closure: tokens.present(testClosureDigest),
      run_inputs: tokens.tokenOf(runInputsDigest),
    })),
    Match.exhaustive,
  )

export const dryRunReuseOutcomeOf = ({
  prior,
  currentTestClosureDigest,
  currentRunInputsDigest,
  force,
}: DryRunReuseInputs): DryRunReuseOutcome => {
  const tokens = reuseTokens()
  const outcome = core.decide_dry_run_reuse({
    $: 'DryRunReuseCommand',
    prior: corePriorOf(tokens, prior),
    current_closure: currentTestClosureDigest === undefined
      ? { $: 'Absent' }
      : tokens.present(currentTestClosureDigest),
    current_run_inputs: tokens.tokenOf(currentRunInputsDigest),
    force,
  })
  return outcomeOfCore(tokens, outcome)
}

export type DryRunPriorFallbackKind = 'None' | 'OtherRoots' | 'UnrecordedRoot'

export interface DryRunPriorChoiceInputs {
  readonly kept: readonly DryRunCoverage[]
  readonly fallback: DryRunPriorFallbackKind
  readonly currentTestClosureDigest: string | undefined
  readonly runInputsDigest: string
  readonly force: boolean
}

export interface DryRunPriorChoiceOutcome {
  readonly priorIndex: number | undefined
  readonly decision: DryRunReuseOutcome
}

const coreFallbackOf = (fallback: DryRunPriorFallbackKind): CorePriorFallback => {
  switch (fallback) {
    case 'None':
      return { $: 'FallbackNone' }
    case 'OtherRoots':
      return { $: 'FallbackOtherRoots' }
    case 'UnrecordedRoot':
      return { $: 'FallbackUnrecordedRoot' }
  }
}

export const dryRunPriorChoiceOutcomeOf = ({
  kept,
  fallback,
  currentTestClosureDigest,
  runInputsDigest,
  force,
}: DryRunPriorChoiceInputs): DryRunPriorChoiceOutcome => {
  const tokens = reuseTokens()
  const candidates = kept.map((coverage) => ({
    $: 'PriorCandidate' as const,
    closure: coverage.testClosureDigest === undefined
      ? { $: 'Absent' as const }
      : tokens.present(coverage.testClosureDigest),
    run_inputs: tokens.tokenOf(coverage.runInputsDigest),
  }))
  const choice = core.choose_prior(
    listOf(candidates),
    coreFallbackOf(fallback),
    currentTestClosureDigest === undefined
      ? { $: 'Absent' }
      : tokens.present(currentTestClosureDigest),
    tokens.tokenOf(runInputsDigest),
    force,
  )
  const priorIndex = choice.$ === 'ChoiceFallback' ? undefined : choice.index
  if (
    priorIndex !== undefined &&
    (!Number.isInteger(priorIndex) || priorIndex < 0 || priorIndex >= kept.length)
  ) {
    throw new Error(`Reuse core selected prior index ${priorIndex} outside ${kept.length} candidates`)
  }
  return {
    priorIndex,
    decision: outcomeOfCore(tokens, choice.decision),
  }
}
