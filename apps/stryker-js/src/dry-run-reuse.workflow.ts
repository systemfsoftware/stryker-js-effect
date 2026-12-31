import { Workflow } from '@systemfsoftware/effect-cell-types'
import * as Result from 'effect/Result'
import * as S from 'effect/Schema'

import {
  type DryRunReuseOutcome,
  dryRunReuseOutcomeOf,
  DryRunReusePriorSchema,
  DryRunRunReasonSchema,
} from './dry-run-coverage.schema.js'

const DryRunReuseDecisionTypeId: unique symbol = Symbol.for('@systemfsoftware/stryker-js/DryRunReuseDecision')
type DryRunReuseDecisionTypeId = typeof DryRunReuseDecisionTypeId

export class DryRunCoverageReused
  extends S.TaggedClass<DryRunCoverageReused, { readonly brand: unique symbol }>()('DryRunCoverageReused', {
    testClosureDigest: S.String,
  })
{
  readonly [DryRunReuseDecisionTypeId] = DryRunReuseDecisionTypeId
}

export class DryRunCoverageStale
  extends S.TaggedClass<DryRunCoverageStale, { readonly brand: unique symbol }>()('DryRunCoverageStale', {
    reason: DryRunRunReasonSchema,
  })
{
  readonly [DryRunReuseDecisionTypeId] = DryRunReuseDecisionTypeId
}

export type DryRunReuseDecision = DryRunCoverageReused | DryRunCoverageStale

export class DryRunReuseCommand
  extends S.TaggedClass<DryRunReuseCommand, { readonly brand: unique symbol }>()('DryRunReuseCommand', {
    prior: DryRunReusePriorSchema,
    currentTestClosureDigest: S.optional(S.String),
    currentRunInputsDigest: S.String,
    force: S.Boolean,
  })
{
  static readonly [Workflow.InstrumentationBrand] = {
    force: 'stryker.dry_run_reuse.force',
    currentRunInputsDigest: 'stryker.dry_run_reuse.run_inputs_digest',
  } as const
}

const decisionOfOutcome = (outcome: DryRunReuseOutcome): DryRunReuseDecision =>
  outcome.kind === 'Reused'
    ? DryRunCoverageReused.make({ testClosureDigest: outcome.testClosureDigest })
    : DryRunCoverageStale.make({ reason: outcome.reason })

const decideReuse = (command: DryRunReuseCommand): DryRunReuseDecision =>
  decisionOfOutcome(
    dryRunReuseOutcomeOf({
      prior: command.prior,
      currentTestClosureDigest: command.currentTestClosureDigest,
      currentRunInputsDigest: command.currentRunInputsDigest,
      force: command.force,
    }),
  )

export const dryRunReuse = Workflow.make({
  command: DryRunReuseCommand,
  decision: S.Union([DryRunCoverageReused, DryRunCoverageStale]),
  error: S.Never,
  decide: (command: DryRunReuseCommand): Result.Result<DryRunReuseDecision, never> =>
    Result.succeed(decideReuse(command)),
})
