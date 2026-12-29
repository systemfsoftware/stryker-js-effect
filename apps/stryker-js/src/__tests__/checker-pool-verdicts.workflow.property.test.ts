import { Checker } from '@systemfsoftware/stryker-js-plugin-interface'
import { Mutant } from '@systemfsoftware/stryker-js-plugin-interface'
import { describe, it } from '@systemfsoftware/vitest'
import * as Array from 'effect/Array'
import * as Effect from 'effect/Effect'
import * as Hex from 'effect/encoding/Hex'
import * as Match from 'effect/Match'
import * as Option from 'effect/Option'
import * as Pool from 'effect/Pool'
import * as S from 'effect/Schema'
import type * as Scope from 'effect/Scope'
import * as Stream from 'effect/Stream'

import {
  type CheckerPool,
  type CheckerPoolHandle,
  type CheckerSlot,
  checkPlans,
  checkPlansStream,
  makeCheckerPoolHandle,
} from '../Checker/checker-pool.handle.js'
import { StageError } from '../Run.schema.js'
import { PhaseClock } from '../run/phase-clock.service.js'
import { ChildProcessCrashedError, OutOfMemoryError } from '../Worker.schema.js'

type CheckerCrash = ChildProcessCrashedError | OutOfMemoryError

interface CheckerResourceService {
  readonly check: (
    checkerName: string,
    mutants: readonly Checker.CheckerMutantWire[],
  ) => Effect.Effect<Record<string, Checker.CheckAnswer>, CheckerCrash | Checker.CheckerFailed>
  readonly group: (
    checkerName: string,
    mutants: readonly Checker.CheckerMutantWire[],
  ) => Effect.Effect<readonly (readonly string[])[], CheckerCrash | Checker.CheckerFailed>
  readonly digest: (
    checkerName: string,
  ) => Effect.Effect<Checker.ProgramDigest, CheckerCrash | Checker.CheckerFailed>
}

const holds = (conditions: readonly boolean[]) => conditions.every((condition) => condition)

const withPhaseClock = <A, E>(effect: Effect.Effect<A, E, PhaseClock>): Effect.Effect<A, E> =>
  effect.pipe(Effect.provide(PhaseClock.layer(0)))

const idOf = (seed: string): Mutant.MutantId => Mutant.MutantId.make(Hex.encode(seed).padEnd(16, '0').slice(0, 16))

const runPlanOf = (id: string, line: number): Mutant.MutantRunPlan => {
  const mutant = Mutant.Mutant.make({
    id: idOf(id),
    fileName: Mutant.CanonicalFileName.make(`src/${id}.ts`),
    mutatorName: Mutant.MutatorName.make(`Mutator${id}`),
    replacement: '',
    location: { start: { line, column: 1 }, end: { line, column: 2 } },
  })
  return {
    plan: 'Run',
    mutant,
    netTime: 0,
    runOptions: {
      timeout: 0,
      disableBail: false,
      activeMutant: mutant,
      sandboxFileName: `src/${id}.ts`,
      mutantActivation: 'runtime',
      reloadEnvironment: false,
    },
  }
}

const passedAnswers = (mutants: readonly Checker.CheckerMutantWire[]): Record<string, Checker.CheckResult> =>
  Object.fromEntries(
    mutants.map((mutant): readonly [string, Checker.CheckResult] => [mutant.id, { status: 'passed' }]),
  )

const singletonGroups = (mutants: readonly Checker.CheckerMutantWire[]): readonly (readonly string[])[] =>
  mutants.map((mutant) => [mutant.id])

const UNUSED_DIGEST = Checker.ProgramDigest.make('0'.repeat(64))

const checkerServiceOf = (handlers: {
  readonly group: CheckerResourceService['group']
  readonly check: CheckerResourceService['check']
}): CheckerResourceService => ({
  group: handlers.group,
  check: handlers.check,
  digest: () => Effect.succeed(UNUSED_DIGEST),
})

const checkerSlotOf = (checkerName: string, checker: CheckerResourceService): CheckerSlot => [{
  checkerName,
  checker,
}]

const checkerSlotPoolOf = <R>(
  size: number,
  acquire: Effect.Effect<CheckerSlot, StageError | CheckerCrash, R>,
): Effect.Effect<CheckerPool, never, R | Scope.Scope> =>
  Pool.make<CheckerSlot, StageError | CheckerCrash, R>({
    acquire,
    size,
  })

const causeTagOf = (stageError: StageError): string =>
  Option.match(
    Option.flatMap(Option.fromNullishOr(stageError.cause), S.decodeUnknownOption(S.Struct({ _tag: S.String }))),
    { onNone: () => 'none', onSome: (decoded) => decoded._tag },
  )

const stageErrorShapeOf = (error: StageError | CheckerCrash) =>
  Match.value(error).pipe(
    Match.tag('StageError', (stageError) => ({
      tag: stageError._tag,
      stage: stageError.stage,
      cause: causeTagOf(stageError),
    })),
    Match.orElse((crash) => ({ tag: crash._tag, stage: 'none', cause: 'none' })),
  )

const breachVerdictOf = (
  observed: { readonly tag: string; readonly stage: string; readonly cause: string },
  breachTag: string,
) => holds([observed.tag === 'StageError', observed.stage === 'mutationTest', observed.cause === breachTag])

function groupPlansOf(prefix: string, seed: number): readonly Mutant.MutantRunPlan[] {
  const count = 2 + Math.abs(seed) % 4
  const plans: Mutant.MutantRunPlan[] = []
  for (let index = 0; index < count; index += 1) {
    plans.push(runPlanOf(`${prefix}${index}`, index + 1))
  }
  return plans
}

const checkPlansSubject = (handle: CheckerPoolHandle | undefined, plans: readonly Mutant.MutantRunPlan[]) =>
  checkPlans(handle, plans)

const checkPlansStreamSubject = (handle: CheckerPoolHandle, plans: readonly Mutant.MutantRunPlan[]) =>
  Stream.runCollect(checkPlansStream(handle, plans))

describe('checker pool verdicts', () => {
  it.effect.prop(
    '∀breach_CheckerBreach_≡StageError',
    {
      of: [S.Literals(['CheckerFailed', 'CheckerAnsweredUnrequested', 'CheckerSkippedRequested'])],
      subject: checkPlansSubject,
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
      subject: checkPlansStreamSubject,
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
