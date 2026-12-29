import { Checker } from '@systemfsoftware/stryker-js-plugin-interface'
import { Mutant } from '@systemfsoftware/stryker-js-plugin-interface'
import { describe, it } from '@systemfsoftware/vitest'
import * as Effect from 'effect/Effect'
import * as Hex from 'effect/encoding/Hex'
import * as Match from 'effect/Match'
import * as Pool from 'effect/Pool'
import * as Ref from 'effect/Ref'
import type * as Scope from 'effect/Scope'

import {
  type CheckerPool,
  type CheckerSlot,
  checkPlans,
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

const poolBoundVerdictOf = (observed: {
  readonly peak: number
  readonly acquires: number
  readonly highestSlot: number
}) => holds([observed.peak === 2, observed.acquires === 2, observed.highestSlot === 2])

const crashTagOf = (error: StageError | CheckerCrash): string =>
  Match.value(error).pipe(
    Match.tag('OutOfMemoryError', () => 'OutOfMemoryError'),
    Match.tag('ChildProcessCrashedError', () => 'ChildProcessCrashedError'),
    Match.orElse(() => 'StageError'),
  )

const crashVerdictOf = (observed: {
  readonly crashed: string
  readonly crashedAgain: string
  readonly crashTag: string
  readonly secondTag: string
  readonly highestSlot: number
  readonly acquiresGrew: boolean
}) =>
  holds([
    observed.crashed === observed.crashTag,
    observed.crashedAgain === observed.secondTag,
    observed.highestSlot === 2,
    observed.acquiresGrew,
  ])

const crashOf = (tag: string) =>
  tag === 'OutOfMemoryError'
    ? OutOfMemoryError.make({ pid: 1, exitCode: 137 })
    : ChildProcessCrashedError.make({ pid: 2, exit: { _tag: 'Code', code: 1 }, cause: 'the checker died' })

type CrashTag = 'OutOfMemoryError' | 'ChildProcessCrashedError'

const CRASH_TAGS: readonly CrashTag[] = ['OutOfMemoryError', 'ChildProcessCrashedError']

const otherCrashTagOf = (tag: CrashTag): CrashTag =>
  tag === 'OutOfMemoryError' ? 'ChildProcessCrashedError' : 'OutOfMemoryError'

const crashTagForSlot = (slot: number, firstTag: CrashTag, secondTag: CrashTag): CrashTag =>
  slot === 1 ? firstTag : secondTag

function groupPlansOf(prefix: string, seed: number): readonly Mutant.MutantRunPlan[] {
  const count = 2 + Math.abs(seed) % 4
  const plans: Mutant.MutantRunPlan[] = []
  for (let index = 0; index < count; index += 1) {
    plans.push(runPlanOf(`${prefix}${index}`, index + 1))
  }
  return plans
}

describe('checker pool plan', () => {
  it('Should_keep checker fan-out within the pool bound', function*({ expect }) {
    const outcomes = yield* Effect.forEach([0, 1, 2, 3], (seed) =>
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
        yield* withPhaseClock(checkPlans(makeCheckerPoolHandle(pool), plans))
        const peakObserved = yield* Ref.get(peak)
        const acquiresObserved = yield* Ref.get(acquires)
        const highestSlot = (yield* Ref.get(slotNumbers)).reduce((largest, slot) => Math.max(largest, slot), 0)
        return poolBoundVerdictOf({ peak: peakObserved, acquires: acquiresObserved, highestSlot })
      }))
    yield* expect(outcomes).toEqual([true, true, true, true])
  })

  it('Should_not reuse a checker slot after a crash', function*({ expect }) {
    const outcomes = yield* Effect.forEach(CRASH_TAGS, (firstCrashTag) =>
      Effect.gen(function*() {
        const plans = [runPlanOf('0', 1)]
        const acquires = yield* Ref.make(0)
        const slotNumbers = yield* Ref.make<ReadonlyArray<number>>([])
        const secondTag = otherCrashTagOf(firstCrashTag)
        const checkerServiceFor = (slot: number) =>
          checkerServiceOf({
            group: (_checkerName, mutants) => Effect.succeed(singletonGroups(mutants)),
            check: () =>
              Effect.andThen(
                Ref.update(slotNumbers, (seen) => [...seen, slot]),
                Effect.fail(crashOf(crashTagForSlot(slot, firstCrashTag, secondTag))),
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
        const acquiresAfterCrash = yield* Ref.get(acquires)
        const crashedAgain = yield* withPhaseClock(checkPlans(handle, plans)).pipe(Effect.flip)
        const acquiresGrew = (yield* Ref.get(acquires)) > acquiresAfterCrash
        const highestSlot = (yield* Ref.get(slotNumbers)).reduce((largest, slot) => Math.max(largest, slot), 0)
        return crashVerdictOf({
          crashed: crashTagOf(crashed),
          crashedAgain: crashTagOf(crashedAgain),
          crashTag: firstCrashTag,
          secondTag,
          highestSlot,
          acquiresGrew,
        })
      }))
    yield* expect(outcomes).toEqual([true, true])
  })
})
