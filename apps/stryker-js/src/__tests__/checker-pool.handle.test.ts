import { Checker, Mutant } from '@systemfsoftware/stryker-js-plugin-interface'
import { describe, it } from '@systemfsoftware/vitest'
import * as Deferred from 'effect/Deferred'
import * as Effect from 'effect/Effect'
import * as Exit from 'effect/Exit'
import * as Fiber from 'effect/Fiber'
import * as Pool from 'effect/Pool'
import * as Ref from 'effect/Ref'
import type * as Scope from 'effect/Scope'
import * as Stream from 'effect/Stream'

import {
  type CheckerPool,
  type CheckerSlot,
  checkPlans,
  checkPlansStream,
  inOwnScope,
  makeCheckerPoolHandle,
} from '../Checker/checker-pool.handle.js'
import type { CheckerCrash, CheckerResourceService } from '../Checker/Checker.handle.js'
import { StageError } from '../Run.schema.js'
import { PhaseClock } from '../run/phase-clock.service.js'
import { ChildProcessCrashedError, OutOfMemoryError } from '../Worker.schema.js'

const PLAN_ID_1 = Mutant.MutantId.make('0000000000000001')
const PLAN_ID_2 = Mutant.MutantId.make('0000000000000002')
const PLAN_ID_3 = Mutant.MutantId.make('0000000000000003')

const UNUSED_DIGEST = Checker.ProgramDigest.make('0'.repeat(64))

const withPhaseClock = <A, E>(effect: Effect.Effect<A, E, PhaseClock>): Effect.Effect<A, E> =>
  effect.pipe(Effect.provide(PhaseClock.layer(0)))

const planOf = (id: Mutant.MutantId, line: number): Mutant.MutantRunPlan => {
  const mutant = Mutant.Mutant.make({
    id,
    fileName: Mutant.CanonicalFileName.make(`src/${line}.ts`),
    mutatorName: Mutant.MutatorName.make(`Mutator${line}`),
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
      sandboxFileName: mutant.fileName,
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

const fanOutOf = (poolSize: number, plans: readonly Mutant.MutantRunPlan[]) =>
  Effect.gen(function*() {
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
      poolSize,
      Ref.updateAndGet(acquires, (n) => n + 1).pipe(
        Effect.map((slot) => checkerSlotOf(`slot-${slot}`, checkerServiceFor(slot))),
      ),
    )
    yield* withPhaseClock(checkPlans(makeCheckerPoolHandle(pool), plans))
    const peakObserved = yield* Ref.get(peak)
    const acquiresObserved = yield* Ref.get(acquires)
    const highestSlot = (yield* Ref.get(slotNumbers)).reduce((largest, slot) => Math.max(largest, slot), 0)
    return { peak: peakObserved, acquires: acquiresObserved, highestSlot }
  })

const crashedSlotOf = (crash: CheckerCrash) =>
  Effect.gen(function*() {
    const plans = [planOf(PLAN_ID_1, 1)]
    const acquires = yield* Ref.make(0)
    const slotNumbers = yield* Ref.make<ReadonlyArray<number>>([])
    const checkerServiceFor = (slot: number) =>
      checkerServiceOf({
        group: (_checkerName, mutants) => Effect.succeed(singletonGroups(mutants)),
        check: (_checkerName, mutants) =>
          Ref.update(slotNumbers, (seen) => [...seen, slot]).pipe(
            Effect.andThen(slot === 1 ? Effect.fail(crash) : Effect.succeed(passedAnswers(mutants))),
          ),
      })
    const pool = yield* checkerSlotPoolOf(
      1,
      Ref.updateAndGet(acquires, (n) => n + 1).pipe(
        Effect.map((slot) => checkerSlotOf(`slot-${slot}`, checkerServiceFor(slot))),
      ),
    )
    const handle = makeCheckerPoolHandle(pool)
    const crashed = yield* withPhaseClock(checkPlans(handle, plans)).pipe(Effect.flip)
    const second = yield* withPhaseClock(checkPlans(handle, plans))
    const seenSlots = yield* Ref.get(slotNumbers)
    const acquireCount = yield* Ref.get(acquires)
    return {
      crashed,
      passedIds: second.passedPlans.map((plan) => plan.mutant.id),
      seenSlots,
      acquireCount,
    }
  })

interface BreachRow {
  readonly name: string
  readonly breachTag: 'CheckerFailed' | 'CheckerAnsweredUnrequested' | 'CheckerSkippedRequested'
  readonly reason: string
  readonly check: CheckerResourceService['check']
}

const BREACH_ROWS: readonly BreachRow[] = [
  {
    name: 'Should_NameCheckerFailed_When_CheckerRefusesRequest',
    breachTag: 'CheckerFailed',
    reason: 'the checker refused',
    check: () =>
      Effect.fail(
        Checker.CheckerFailed.make({
          cause: 'the checker refused',
          checkerName: 'c',
          mutantIds: [PLAN_ID_1],
        }),
      ),
  },
  {
    name: 'Should_NameCheckerAnsweredUnrequested_When_CheckerAnswersAnotherMutant',
    breachTag: 'CheckerAnsweredUnrequested',
    reason: 'Checker "c" answered about mutants it was not asked about (check phase): not-requested',
    check: () => Effect.succeed({ 'not-requested': { status: 'passed' } }),
  },
  {
    name: 'Should_NameCheckerSkippedRequested_When_CheckerSkipsRequestedMutant',
    breachTag: 'CheckerSkippedRequested',
    reason: 'Checker "c" skipped requested mutants (check phase): 0000000000000001',
    check: () => Effect.succeed({}),
  },
]

const failingAnswersOf =
  (failingId: Mutant.MutantId) =>
  (mutants: readonly Checker.CheckerMutantWire[]): Record<string, Checker.CheckResult> =>
    Object.fromEntries(
      mutants.map((mutant): readonly [string, Checker.CheckResult] => [
        mutant.id,
        mutant.id === failingId
          ? { status: 'compileError', reason: 'the second checker refused it' }
          : { status: 'passed' },
      ]),
    )

const chainedCheckOf = (plans: readonly Mutant.MutantRunPlan[], failingId: Mutant.MutantId) =>
  Effect.gen(function*() {
    const failingAnswers = failingAnswersOf(failingId)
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
    const handle = makeCheckerPoolHandle(pool)
    const stream = checkPlansStream(handle, plans)
    return yield* stream.pipe(Stream.runCollect, withPhaseClock)
  })

describe('checker pool handle', () => {
  it('Should_BoundConcurrencyByPoolSize_When_ThreePlansRunOnTwoSlots', function*({ expect }) {
    const observed = yield* fanOutOf(2, [planOf(PLAN_ID_1, 1), planOf(PLAN_ID_2, 2), planOf(PLAN_ID_3, 3)])
    yield* expect({ peak: observed.peak, acquires: observed.acquires }).toEqual({ peak: 2, acquires: 2 })
  })

  it('Should_PeakAtPlanCount_When_PlansAreFewerThanSlots', function*({ expect }) {
    const observed = yield* fanOutOf(3, [planOf(PLAN_ID_1, 1), planOf(PLAN_ID_2, 2)])
    yield* expect({ peak: observed.peak, acquires: observed.acquires }).toEqual({ peak: 2, acquires: 2 })
  })

  it('Should_NotReuseSlot_When_OutOfMemoryError', function*({ expect }) {
    const observed = yield* crashedSlotOf(OutOfMemoryError.make({ pid: 1, exitCode: 137 }))
    yield* expect({
      crashed: observed.crashed._tag,
      passedIds: observed.passedIds,
      seenSlots: observed.seenSlots,
      acquireCount: observed.acquireCount,
    }).toEqual({
      crashed: 'OutOfMemoryError',
      passedIds: [PLAN_ID_1],
      seenSlots: [1, 2],
      acquireCount: 2,
    })
  })

  it('Should_NotReuseSlot_When_ChildProcessCrashedError', function*({ expect }) {
    const observed = yield* crashedSlotOf(
      ChildProcessCrashedError.make({
        pid: 2,
        exit: { _tag: 'Code', code: 1 },
        cause: 'the checker died',
      }),
    )
    yield* expect({
      crashed: observed.crashed._tag,
      passedIds: observed.passedIds,
      seenSlots: observed.seenSlots,
      acquireCount: observed.acquireCount,
    }).toEqual({
      crashed: 'ChildProcessCrashedError',
      passedIds: [PLAN_ID_1],
      seenSlots: [1, 2],
      acquireCount: 2,
    })
  })

  it.each(BREACH_ROWS)('$name', function*(row, { expect }) {
    const checker = checkerServiceOf({
      group: (_checkerName, mutants) => Effect.succeed(singletonGroups(mutants)),
      check: row.check,
    })
    const pool = yield* checkerSlotPoolOf(1, Effect.succeed(checkerSlotOf('c', checker)))
    const error = yield* withPhaseClock(checkPlans(makeCheckerPoolHandle(pool), [planOf(PLAN_ID_1, 1)])).pipe(
      Effect.flip,
    )
    yield* expect(error).toMatchObject({
      _tag: 'StageError',
      stage: 'mutationTest',
      reason: row.reason,
      cause: { _tag: row.breachTag },
    })
  })

  it('Should_ReleaseOnce_When_CheckFinishes', function*({ expect }) {
    const released = yield* Ref.make(0)
    const acquire = Effect.addFinalizer(() => Ref.update(released, (n) => n + 1))
    const counts = yield* Effect.scoped(
      Effect.gen(function*() {
        const checker = yield* inOwnScope(acquire)
        const beforeRelease = yield* Ref.get(released)
        const release = yield* checker.releaseInBackground
        yield* Fiber.await(release)
        const afterRelease = yield* Ref.get(released)
        return { beforeRelease, afterRelease }
      }),
    ).pipe(
      Effect.flatMap(({ beforeRelease, afterRelease }) =>
        Ref.get(released).pipe(
          Effect.map((afterScope) => [beforeRelease, afterRelease, afterScope]),
        )
      ),
    )
    yield* expect(counts).toEqual([0, 1, 1])
  })

  it('Should_ReleaseOnce_When_CheckFails', function*({ expect }) {
    const released = yield* Ref.make(0)
    const acquire = Effect.addFinalizer(() => Ref.update(released, (n) => n + 1))
    const failed = Effect.andThen(
      inOwnScope(acquire),
      Effect.fail(StageError.make({ stage: 'mutationTest', reason: 'the checks failed' })),
    )
    const outcome = yield* Effect.scoped(failed).pipe(Effect.exit)
    const releasedAfter = yield* Ref.get(released)
    yield* expect({ failed: Exit.isFailure(outcome), released: releasedAfter }).toEqual({
      failed: true,
      released: 1,
    })
  })

  it('Should_ReleaseOnce_When_CheckIsInterrupted', function*({ expect }) {
    const released = yield* Ref.make(0)
    const acquire = Effect.addFinalizer(() => Ref.update(released, (n) => n + 1))
    const checking = yield* Deferred.make<void>()
    const acquired = yield* Deferred.make<void>()
    const fiber = yield* Effect.gen(function*() {
      yield* inOwnScope(acquire)
      yield* Deferred.succeed(acquired, undefined)
      yield* Deferred.await(checking)
    }).pipe(Effect.scoped, Effect.forkChild)
    yield* Deferred.await(acquired)
    yield* Fiber.interrupt(fiber)
    const releasedAfterInterrupt = yield* Ref.get(released)
    yield* expect(releasedAfterInterrupt).toEqual(1)
  })

  it('Should_ReportRefusedMutantFailed_When_SecondCheckerRefusesIt', function*({ expect }) {
    const plans = [planOf(PLAN_ID_1, 1), planOf(PLAN_ID_2, 2), planOf(PLAN_ID_3, 3)]
    const groups = yield* chainedCheckOf(plans, PLAN_ID_2)
    const passedIds = groups.flatMap((group) => group.passedPlans.map((plan) => plan.mutant.id))
    const failedChecks = groups.flatMap((group) =>
      group.failedChecks.map(([plan, result]) => ({ id: plan.mutant.id, reason: result.reason }))
    )
    yield* expect({ passedIds, failedChecks }).toEqual({
      passedIds: [PLAN_ID_1, PLAN_ID_3],
      failedChecks: [{ id: PLAN_ID_2, reason: 'the second checker refused it' }],
    })
  })
})
