import { Checker } from '@systemfsoftware/stryker-js-plugin-interface'
import { Mutant } from '@systemfsoftware/stryker-js-plugin-interface'
import { describe, it } from '@systemfsoftware/vitest'
import * as Array from 'effect/Array'
import * as Effect from 'effect/Effect'
import * as Match from 'effect/Match'
import * as Option from 'effect/Option'
import * as S from 'effect/Schema'
import * as Stream from 'effect/Stream'

import {
  type CheckerPoolHandle,
  type CheckerSlot,
  checkPlans,
  checkPlansStream,
  makeCheckerPoolHandle,
} from '../Checker/checker-pool.handle.js'
import {
  breachVerdictOf,
  checkerServiceOf,
  checkerSlotOf,
  checkerSlotPoolOf,
  groupPlansOf,
  holds,
  idOf,
  passedAnswers,
  runPlanOf,
  singletonGroups,
  stageErrorShapeOf,
  withPhaseClock,
} from './checker-pool.helpers.js'

describe('checker pool verdicts', () => {
  it.effect.prop(
    '∀breach_CheckerBreach_≡StageError',
    {
      of: [S.Literals(['CheckerFailed', 'CheckerAnsweredUnrequested', 'CheckerSkippedRequested'])],
      subject: checkPlans,
      cover: {
        checkerFailed: [(tag) => tag === 'CheckerFailed', 0.05],
        checkerAnsweredUnrequested: [(tag) => tag === 'CheckerAnsweredUnrequested', 0.05],
        checkerSkippedRequested: [(tag) => tag === 'CheckerSkippedRequested', 0.05],
      },
    },
    (subject, [breachTag]) =>
      Effect.gen(function*() {
        const plans = [runPlanOf('0', 1)]
        const checker = checkerServiceOf({
          group: (_checkerName, mutants) => Effect.succeed(singletonGroups(mutants)),
          check: () =>
            Match.value(breachTag).pipe(
              Match.when(
                'CheckerFailed',
                () =>
                  Effect.fail(
                    Checker.CheckerFailed.make({
                      cause: 'the checker refused',
                      checkerName: 'c',
                      mutantIds: [idOf('0')],
                    }),
                  ),
              ),
              Match.when('CheckerAnsweredUnrequested', () => Effect.succeed({ 'not-requested': { status: 'passed' } })),
              Match.when('CheckerSkippedRequested', () => Effect.succeed({})),
              Match.exhaustive,
            ),
        })
        const pool = yield* checkerSlotPoolOf(1, Effect.succeed(checkerSlotOf('c', checker)))
        const error = yield* withPhaseClock(subject(makeCheckerPoolHandle(pool), plans)).pipe(Effect.flip)
        return breachVerdictOf(stageErrorShapeOf(error), breachTag)
      }),
  )

  it.effect.prop(
    '∀seed_ChainedCheckers_≠FailedPassed',
    {
      of: [S.Int],
      subject: (handle: CheckerPoolHandle, plans: readonly Mutant.MutantRunPlan[]) =>
        Stream.runCollect(checkPlansStream(handle, plans)),
      cover: { nonNegativeSeed: [(seed) => seed >= 0, 0.05] },
    },
    (subject, [seed]) =>
      Effect.gen(function*() {
        const plans = groupPlansOf('chain', seed)
        const failingId = Option.getOrThrow(Array.get(plans, 0)).mutant.id
        const failingAnswers = (mutants: readonly Checker.CheckerMutantWire[]): Record<string, Checker.CheckResult> =>
          Object.fromEntries(
            mutants.map((mutant): readonly [string, Checker.CheckResult] => [
              mutant.id,
              mutant.id === failingId
                ? { status: 'compileError', reason: 'the second checker refused it' }
                : { status: 'passed' },
            ]),
          )
        const passing = checkerServiceOf({
          group: (_checkerName, mutants) => Effect.succeed(singletonGroups(mutants)),
          check: (_checkerName, mutants) => Effect.succeed(passedAnswers(mutants)),
        })
        const refusing = checkerServiceOf({
          group: (_checkerName, mutants) => Effect.succeed(singletonGroups(mutants)),
          check: (_checkerName, mutants) => Effect.succeed(failingAnswers(mutants)),
        })
        const slot: CheckerSlot = [
          { checkerName: 'first', checker: passing },
          { checkerName: 'second', checker: refusing },
        ]
        const pool = yield* checkerSlotPoolOf(1, Effect.succeed(slot))
        const groups = yield* withPhaseClock(subject(makeCheckerPoolHandle(pool), plans))
        const passedIds = groups.flatMap((group) => group.passedPlans.map((plan) => plan.mutant.id))
        const failedIds = groups.flatMap((group) => group.failedChecks.map(([plan]) => plan.mutant.id))
        return holds([
          passedIds.length === plans.length - 1,
          !passedIds.includes(failingId),
          failedIds.join(',') === failingId,
          passedIds.join(',') === plans.map((plan) => plan.mutant.id).filter((id) => id !== failingId).join(','),
        ])
      }),
  )
})
