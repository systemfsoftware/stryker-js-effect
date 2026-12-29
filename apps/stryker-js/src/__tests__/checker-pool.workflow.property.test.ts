import { describe, it } from '@systemfsoftware/vitest'
import * as Array from 'effect/Array'
import * as Effect from 'effect/Effect'
import * as Option from 'effect/Option'
import * as Result from 'effect/Result'
import * as S from 'effect/Schema'

import { CheckedHistoryEntry as CheckedHistoryEntrySchema } from '../../tests/__fixtures__/partition-checked-plans-law.fixture.js'
import { splitCheckedPlans } from '../Checker/checker-pool.handle.js'
import {
  CheckedPlanFailed,
  CheckedPlanPassed,
  partitionCheckedPlans,
} from '../Checker/partition-checked-plans.workflow.js'
import { checkedOf, checkerReleaseOutcomes, commandOf, referenceOf, reportedOf } from './checker-pool.helpers.js'

describe('checker pool', () => {
  it('releases checker resources exactly once for every scope outcome', function*({ expect }) {
    const outcomes = yield* checkerReleaseOutcomes
    yield* expect(outcomes).toEqual({ finished: true, failed: true, interrupted: true })
  })

  it.effect.prop(
    '∀entries_SplitCheckedPlans_≡ReferencePartition',
    {
      of: [S.Array(CheckedHistoryEntrySchema)],
      subject: splitCheckedPlans,
      cover: { shortList: [(entries) => entries.length <= 10, 0.05] },
    },
    (subject, [entries]) => {
      const checked = checkedOf(entries)
      return Effect.map(
        subject(checked),
        (split) => JSON.stringify(reportedOf(split)) === JSON.stringify(referenceOf(checked)),
      )
    },
  )

  it.prop(
    '∀e_CheckedPlan_≡CarriesItsOwnEntryIndex',
    {
      of: [S.Array(CheckedHistoryEntrySchema)],
      subject: partitionCheckedPlans,
      cover: { shortList: [(entries) => entries.length <= 10, 0.05] },
    },
    (subject, [entries]) =>
      Result.match(subject(commandOf(checkedOf(entries))), {
        onFailure: () => false,
        onSuccess: (decisions) =>
          decisions.length === entries.length &&
          entries.every((entry, entryIndex) =>
            Option.match(Array.get(decisions, entryIndex), {
              onNone: () => false,
              onSome: (decision) =>
                decision.entryIndex === entryIndex &&
                decision.mutantId === entry.mutantId &&
                (entry.outcome === 'passed'
                  ? S.is(CheckedPlanPassed)(decision)
                  : S.is(CheckedPlanFailed)(decision) &&
                    decision.reason === entry.outcome &&
                    decision.result.reason === entry.outcome),
            })
          ),
      }),
  )
})
