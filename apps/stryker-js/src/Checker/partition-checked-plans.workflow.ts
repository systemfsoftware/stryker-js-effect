import { Workflow } from '@systemfsoftware/effect-cell-types'
import type {
  CheckedEntry,
  CheckedPlanDecision as CoreCheckedPlanDecision,
  CheckOutcome,
} from '@systemfsoftware/stryker-js-mutant-core'
import { Mutant } from '@systemfsoftware/stryker-js-plugin-interface'
import { Checker } from '@systemfsoftware/stryker-js-plugin-interface'
import * as Match from 'effect/Match'
import * as Option from 'effect/Option'
import * as Result from 'effect/Result'
import * as S from 'effect/Schema'

import { arrayOf, listOf, textOf, type TextTokens, textTokensOf, tokenOfText } from '../core/bend-core.schema.js'
import { mutantIdOf, partitionCheckedPlansCore } from './partition-checked-plans.schema.js'

const CheckedPlanTypeId: unique symbol = Symbol.for('@systemfsoftware/stryker-js/CheckedPlan')
type CheckedPlanTypeId = typeof CheckedPlanTypeId

const FailedCheckResultSchema = S.Struct({
  status: S.Literal('compileError'),
  reason: S.String,
})

const IgnoredCheckResultSchema = S.Struct({
  status: S.Literal('ignored'),
  reason: Mutant.IgnoreStatusReasonText,
})

export class CheckedPlanPassed
  extends S.TaggedClass<CheckedPlanPassed, { readonly brand: unique symbol }>()('CheckedPlanPassed', {
    mutantId: Mutant.MutantId,
    entryIndex: S.Int,
  })
{
  readonly [CheckedPlanTypeId] = CheckedPlanTypeId
}

export class CheckedPlanFailed
  extends S.TaggedClass<CheckedPlanFailed, { readonly brand: unique symbol }>()('CheckedPlanFailed', {
    mutantId: Mutant.MutantId,
    entryIndex: S.Int,
    reason: S.String,
    result: FailedCheckResultSchema,
  })
{
  readonly [CheckedPlanTypeId] = CheckedPlanTypeId
}

export class CheckedPlanIgnored
  extends S.TaggedClass<CheckedPlanIgnored, { readonly brand: unique symbol }>()('CheckedPlanIgnored', {
    mutantId: Mutant.MutantId,
    entryIndex: S.Int,
    reason: Mutant.IgnoreStatusReasonText,
    result: IgnoredCheckResultSchema,
  })
{
  readonly [CheckedPlanTypeId] = CheckedPlanTypeId
}

export type CheckedPlanDecision = CheckedPlanPassed | CheckedPlanFailed | CheckedPlanIgnored

export class PartitionCheckedPlansCommand
  extends S.TaggedClass<PartitionCheckedPlansCommand, { readonly brand: unique symbol }>()(
    'PartitionCheckedPlansCommand',
    {
      checked: S.Array(S.Tuple([Mutant.MutantId, Checker.CheckResultSchema])),
    },
  )
{
  static readonly [Workflow.InstrumentationBrand] = {} as const
}

const isFailed = (result: Checker.CheckResult): result is Checker.FailedCheckResult => result.status === 'compileError'

const isIgnored = (result: Checker.CheckResult): result is Checker.IgnoredCheckResult => result.status === 'ignored'

const coreOutcomeOf = (result: Checker.CheckResult, reasonTokens: TextTokens): CheckOutcome =>
  Option.match(Option.liftPredicate(result, isIgnored), {
    onSome: (ignored) => ({ $: 'CheckIgnored', reason: tokenOfText(reasonTokens, ignored.reason) }),
    onNone: () =>
      Option.match(Option.liftPredicate(result, isFailed), {
        onSome: (failed) => ({ $: 'CheckFailed', reason: tokenOfText(reasonTokens, failed.reason) }),
        onNone: () => ({ $: 'CheckPassed' }),
      }),
  })

const decisionOfCore = (
  decision: CoreCheckedPlanDecision,
  mutantTokens: TextTokens,
  reasonTokens: TextTokens,
): CheckedPlanDecision => {
  const mutantId = mutantIdOf(textOf(mutantTokens, decision.mutant))
  return Match.value(decision).pipe(
    Match.discriminatorsExhaustive('$')({
      CheckedPlanPassed: (passed) => CheckedPlanPassed.make({ mutantId, entryIndex: passed.entry_index }),
      CheckedPlanFailed: (failed) => {
        const reason = textOf(reasonTokens, failed.reason)
        return CheckedPlanFailed.make({
          mutantId,
          entryIndex: failed.entry_index,
          reason,
          result: { status: 'compileError', reason },
        })
      },
      CheckedPlanIgnored: (ignored) => {
        const reason = textOf(reasonTokens, ignored.reason)
        return CheckedPlanIgnored.make({
          mutantId,
          entryIndex: ignored.entry_index,
          reason,
          result: { status: 'ignored', reason },
        })
      },
    }),
  )
}

const decide = (
  command: PartitionCheckedPlansCommand,
): Result.Result<readonly CheckedPlanDecision[], never> => {
  const mutantTokens = textTokensOf(command.checked.map(([mutantId]) => mutantId))
  const reasonTokens = textTokensOf(
    command.checked.flatMap(([, result]) =>
      Option.toArray(
        Option.map(
          Option.liftPredicate(
            result,
            (candidate): candidate is Checker.FailedCheckResult | Checker.IgnoredCheckResult =>
              candidate.status !== 'passed',
          ),
          (candidate) => candidate.reason,
        ),
      )
    ),
  )
  const entries = listOf(
    command.checked.map(([mutantId, result]): CheckedEntry => ({
      $: 'CheckedEntry',
      mutant: tokenOfText(mutantTokens, mutantId),
      outcome: coreOutcomeOf(result, reasonTokens),
    })),
  )
  const decisions = arrayOf(partitionCheckedPlansCore(entries))
  return Result.succeed(decisions.map((decision) => decisionOfCore(decision, mutantTokens, reasonTokens)))
}

export const partitionCheckedPlans = Workflow.make({
  command: PartitionCheckedPlansCommand,
  decision: S.Array(S.Union([CheckedPlanPassed, CheckedPlanFailed, CheckedPlanIgnored])),
  error: S.Never,
  decide,
})
