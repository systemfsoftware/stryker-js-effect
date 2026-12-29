import { Checker } from '@systemfsoftware/stryker-js-plugin-interface'
import { Mutant } from '@systemfsoftware/stryker-js-plugin-interface'
import * as Deferred from 'effect/Deferred'
import * as Effect from 'effect/Effect'
import * as Exit from 'effect/Exit'
import * as Fiber from 'effect/Fiber'
import * as Ref from 'effect/Ref'

import type { CheckedHistoryEntry } from '../../tests/__fixtures__/partition-checked-plans-law.fixture.js'
import { inOwnScope } from '../Checker/checker-pool.handle.js'
import { PartitionCheckedPlansCommand } from '../Checker/partition-checked-plans.workflow.js'
import { StageError } from '../Run.schema.js'

export type CheckedPlans = readonly (readonly [Mutant.MutantRunPlan, Checker.CheckResult])[]

const labelledPlanOf = (mutantId: string, netTime: number): Mutant.MutantRunPlan => {
  const mutant = Mutant.Mutant.make({
    id: Mutant.MutantId.make(mutantId),
    fileName: Mutant.CanonicalFileName.make(`src/${mutantId}.ts`),
    mutatorName: Mutant.MutatorName.make(`Mutator${mutantId}`),
    replacement: '',
    location: { start: { line: netTime + 1, column: 1 }, end: { line: netTime + 1, column: 2 } },
  })
  return {
    plan: 'Run',
    mutant,
    netTime,
    runOptions: {
      timeout: 0,
      disableBail: false,
      activeMutant: mutant,
      sandboxFileName: `src/${mutantId}.ts`,
      mutantActivation: 'runtime',
      reloadEnvironment: false,
    },
  }
}

const resultOf = (outcome: CheckedHistoryEntry['outcome']): Checker.CheckResult =>
  outcome === 'passed' ? { status: 'passed' } : { status: 'compileError', reason: outcome }

export const checkedOf = (entries: readonly CheckedHistoryEntry[]): CheckedPlans =>
  entries.map((entry, netTime) => [labelledPlanOf(entry.mutantId, netTime), resultOf(entry.outcome)] as const)

export const commandOf = (checked: CheckedPlans): PartitionCheckedPlansCommand =>
  PartitionCheckedPlansCommand.make({ checked: checked.map(([plan, result]) => [plan.mutant.id, result] as const) })

const failedReasonOf = (result: Checker.CheckResult): string => result.status === 'compileError' ? result.reason : ''

export const referenceOf = (checked: CheckedPlans) => ({
  passedPlans: checked.filter(([, result]) => result.status === 'passed').map(([plan]) => plan.netTime),
  failedChecks: checked
    .filter(([, result]) => result.status !== 'passed')
    .map(([plan, result]) => `${plan.netTime}:${failedReasonOf(result)}`),
})

export const reportedOf = (split: {
  readonly passedPlans: readonly Mutant.MutantRunPlan[]
  readonly failedChecks: readonly (readonly [Mutant.MutantRunPlan, Checker.FailedCheckResult])[]
}) => ({
  passedPlans: split.passedPlans.map((plan) => plan.netTime),
  failedChecks: split.failedChecks.map(([plan, result]) => `${plan.netTime}:${result.reason}`),
})

export const checkerReleaseOutcomes = Effect.gen(function*() {
  const finished = yield* Effect.gen(function*() {
    const released = yield* Ref.make(0)
    const acquire = Effect.addFinalizer(() => Ref.update(released, (n) => n + 1))
    const inside = yield* Effect.scoped(
      Effect.gen(function*() {
        const checker = yield* inOwnScope(acquire)
        const beforeRelease = yield* Ref.get(released)
        const release = yield* checker.releaseInBackground
        yield* Fiber.await(release)
        return { beforeRelease, afterRelease: yield* Ref.get(released) }
      }),
    )
    const afterScope = yield* Ref.get(released)
    return inside.beforeRelease === 0 && inside.afterRelease === 1 && afterScope === 1
  })

  const failed = yield* Effect.gen(function*() {
    const released = yield* Ref.make(0)
    const acquire = Effect.addFinalizer(() => Ref.update(released, (n) => n + 1))
    const running = Effect.andThen(
      inOwnScope(acquire),
      Effect.fail(StageError.make({ stage: 'mutationTest', reason: 'the checks failed' })),
    )
    const outcome = yield* Effect.scoped(running).pipe(Effect.exit)
    const releasedAfter = yield* Ref.get(released)
    return Exit.isFailure(outcome) && releasedAfter === 1
  })

  const interrupted = yield* Effect.gen(function*() {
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
    return (yield* Ref.get(released)) === 1
  })

  return { finished, failed, interrupted }
})
