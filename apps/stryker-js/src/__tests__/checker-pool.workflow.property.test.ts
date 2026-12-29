import { describe, it } from '@systemfsoftware/vitest'
import * as Array from 'effect/Array'
import * as Effect from 'effect/Effect'
import * as Option from 'effect/Option'
import * as Ref from 'effect/Ref'
import * as Result from 'effect/Result'
import * as S from 'effect/Schema'

import { CheckedHistoryEntry as CheckedHistoryEntrySchema } from '../../tests/__fixtures__/partition-checked-plans-law.fixture.js'
import { checkPlans, makeCheckerPoolHandle, splitCheckedPlans } from '../Checker/checker-pool.handle.js'
import {
  CheckedPlanFailed,
  CheckedPlanPassed,
  partitionCheckedPlans,
} from '../Checker/partition-checked-plans.workflow.js'
import {
  checkedOf,
  checkerReleaseOutcomes,
  checkerServiceOf,
  checkerSlotOf,
  checkerSlotPoolOf,
  commandOf,
  crashOf,
  crashTagOf,
  crashVerdictOf,
  groupPlansOf,
  passedAnswers,
  poolBoundVerdictOf,
  referenceOf,
  reportedOf,
  runPlanOf,
  singletonGroups,
  withPhaseClock,
} from './checker-pool.helpers.js'

describe('checker pool', () => {
  it.effect.prop(
    '∀seed_CheckerFanOut_⊆PoolBound',
    {
      of: [S.Int],
      subject: checkPlans,
      cover: { nonNegativeSeed: [(seed) => seed >= 0, 0.05] },
    },
    (subject, [seed]) =>
      Effect.gen(function*() {
        const plans = groupPlansOf('2', seed)
        const inFlight = yield* Ref.make(0)
        const peak = yield* Ref.make(0)
        const slotNumbers = yield* Ref.make<ReadonlyArray<number>>([])
        const acquires = yield* Ref.make(0)
        const checkerServiceFor = (slot: number) =>
          checkerServiceOf({
            group: (_checkerName, mutants) => Effect.succeed(singletonGroups(mutants)),
            check: (_checkerName, mutants) =>
              Effect.gen(function*() {
                yield* Ref.update(slotNumbers, (seen) => [...seen, slot])
                const running = yield* Ref.updateAndGet(inFlight, (current) => current + 1)
                yield* Ref.update(peak, (largest) => Math.max(largest, running))
                yield* Effect.sleep('1 milli')
                yield* Ref.update(inFlight, (current) => current - 1)
                return passedAnswers(mutants)
              }),
          })
        const pool = yield* checkerSlotPoolOf(
          2,
          Ref.updateAndGet(acquires, (n) => n + 1).pipe(
            Effect.map((slot) => checkerSlotOf(`slot-${slot}`, checkerServiceFor(slot))),
          ),
        )
        yield* withPhaseClock(subject(makeCheckerPoolHandle(pool), plans))
        const peakObserved = yield* Ref.get(peak)
        const acquiresObserved = yield* Ref.get(acquires)
        const highestSlot = (yield* Ref.get(slotNumbers)).reduce((largest, slot) => Math.max(largest, slot), 0)
        return poolBoundVerdictOf({ peak: peakObserved, acquires: acquiresObserved, highestSlot })
      }),
  )

  it.effect.prop(
    '∀crash_CheckerSlot_≠Reused',
    {
      of: [S.Literals(['OutOfMemoryError', 'ChildProcessCrashedError'])],
      subject: checkPlans,
      cover: {
        outOfMemory: [(tag) => tag === 'OutOfMemoryError', 0.05],
        childProcessCrashed: [(tag) => tag === 'ChildProcessCrashedError', 0.05],
      },
    },
    (subject, [crashTag]) =>
      Effect.gen(function*() {
        const plans = [runPlanOf('0', 1)]
        const acquires = yield* Ref.make(0)
        const slotNumbers = yield* Ref.make<ReadonlyArray<number>>([])
        const secondTag = crashTag === 'OutOfMemoryError' ? 'ChildProcessCrashedError' : 'OutOfMemoryError'
        const checkerServiceFor = (slot: number) =>
          checkerServiceOf({
            group: (_checkerName, mutants) => Effect.succeed(singletonGroups(mutants)),
            check: () =>
              Effect.andThen(
                Ref.update(slotNumbers, (seen) => [...seen, slot]),
                Effect.fail(crashOf(slot === 1 ? crashTag : secondTag)),
              ),
          })
        const pool = yield* checkerSlotPoolOf(
          1,
          Ref.updateAndGet(acquires, (n) => n + 1).pipe(
            Effect.map((slot) => checkerSlotOf(`slot-${slot}`, checkerServiceFor(slot))),
          ),
        )
        const handle = makeCheckerPoolHandle(pool)
        const crashed = yield* withPhaseClock(subject(handle, plans)).pipe(Effect.flip)
        const acquiresAfterCrash = yield* Ref.get(acquires)
        const crashedAgain = yield* withPhaseClock(subject(handle, plans)).pipe(Effect.flip)
        const acquiresGrew = (yield* Ref.get(acquires)) > acquiresAfterCrash
        const highestSlot = (yield* Ref.get(slotNumbers)).reduce((largest, slot) => Math.max(largest, slot), 0)
        return crashVerdictOf({
          crashed: crashTagOf(crashed),
          crashedAgain: crashTagOf(crashedAgain),
          crashTag,
          secondTag,
          highestSlot,
          acquiresGrew,
        })
      }),
  )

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
