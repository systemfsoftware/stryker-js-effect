import { Mutant } from '@systemfsoftware/stryker-js-plugin-interface'
import { Checker } from '@systemfsoftware/stryker-js-plugin-interface'
import * as Deferred from 'effect/Deferred'
import * as Effect from 'effect/Effect'
import * as Hex from 'effect/encoding/Hex'
import * as Exit from 'effect/Exit'
import * as Fiber from 'effect/Fiber'
import * as Match from 'effect/Match'
import * as Option from 'effect/Option'
import * as Pool from 'effect/Pool'
import * as Ref from 'effect/Ref'
import * as S from 'effect/Schema'
import type * as Scope from 'effect/Scope'

import type { CheckedHistoryEntry } from '../../tests/__fixtures__/partition-checked-plans-law.fixture.js'
import { type CheckerPool, type CheckerSlot, inOwnScope } from '../Checker/checker-pool.handle.js'
import type { CheckerCrash, CheckerResourceService } from '../Checker/Checker.handle.js'
import { PartitionCheckedPlansCommand } from '../Checker/partition-checked-plans.workflow.js'
import { StageError } from '../Run.schema.js'
import { PhaseClock } from '../run/phase-clock.service.js'
import { ChildProcessCrashedError, OutOfMemoryError } from '../Worker.schema.js'

export type CheckedPlans = readonly (readonly [Mutant.MutantRunPlan, Checker.CheckResult])[]

export const holds = (conditions: readonly boolean[]) => conditions.every((condition) => condition)

export const withPhaseClock = <A, E>(effect: Effect.Effect<A, E, PhaseClock>): Effect.Effect<A, E> =>
  effect.pipe(Effect.provide(PhaseClock.layer(0)))

export const idOf = (seed: string): Mutant.MutantId =>
  Mutant.MutantId.make(Hex.encode(seed).padEnd(16, '0').slice(0, 16))

export const runPlanOf = (id: string, line: number): Mutant.MutantRunPlan => {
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

export const passedAnswers = (mutants: readonly Checker.CheckerMutantWire[]): Record<string, Checker.CheckResult> =>
  Object.fromEntries(
    mutants.map((mutant): readonly [string, Checker.CheckResult] => [mutant.id, { status: 'passed' }]),
  )

export const singletonGroups = (mutants: readonly Checker.CheckerMutantWire[]): readonly (readonly string[])[] =>
  mutants.map((mutant) => [mutant.id])

const UNUSED_DIGEST = Checker.ProgramDigest.make('0'.repeat(64))

export const checkerServiceOf = (handlers: {
  readonly group: CheckerResourceService['group']
  readonly check: CheckerResourceService['check']
}): CheckerResourceService => ({
  group: handlers.group,
  check: handlers.check,
  digest: () => Effect.succeed(UNUSED_DIGEST),
})

export const checkerSlotOf = (checkerName: string, checker: CheckerResourceService): CheckerSlot => [{
  checkerName,
  checker,
}]

export const checkerSlotPoolOf = <R>(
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

export const stageErrorShapeOf = (error: StageError | CheckerCrash) =>
  Match.value(error).pipe(
    Match.tag('StageError', (stageError) => ({
      tag: stageError._tag,
      stage: stageError.stage,
      cause: causeTagOf(stageError),
    })),
    Match.orElse((crash) => ({ tag: crash._tag, stage: 'none', cause: 'none' })),
  )

export const crashTagOf = (error: StageError | CheckerCrash): string =>
  Match.value(error).pipe(
    Match.tag('OutOfMemoryError', () => 'OutOfMemoryError'),
    Match.tag('ChildProcessCrashedError', () => 'ChildProcessCrashedError'),
    Match.orElse(() => 'StageError'),
  )

export const poolBoundVerdictOf = (observed: {
  readonly peak: number
  readonly acquires: number
  readonly highestSlot: number
}) => holds([observed.peak === 2, observed.acquires === 2, observed.highestSlot === 2])

export const crashVerdictOf = (observed: {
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

export const breachVerdictOf = (
  observed: { readonly tag: string; readonly stage: string; readonly cause: string },
  breachTag: string,
) => holds([observed.tag === 'StageError', observed.stage === 'mutationTest', observed.cause === breachTag])

const backgroundReleaseVerdictOf = (observed: {
  readonly beforeRelease: number
  readonly afterRelease: number
  readonly afterScope: number
}) => holds([observed.beforeRelease === 0, observed.afterRelease === 1, observed.afterScope === 1])

const failedReleaseVerdictOf = (observed: { readonly failed: boolean; readonly released: number }) =>
  holds([observed.failed, observed.released === 1])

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
    return backgroundReleaseVerdictOf({ ...inside, afterScope })
  })

  const failed = yield* Effect.gen(function*() {
    const released = yield* Ref.make(0)
    const acquire = Effect.addFinalizer(() => Ref.update(released, (n) => n + 1))
    const failed = Effect.andThen(
      inOwnScope(acquire),
      Effect.fail(StageError.make({ stage: 'mutationTest', reason: 'the checks failed' })),
    )
    const outcome = yield* Effect.scoped(failed).pipe(Effect.exit)
    const releasedAfter = yield* Ref.get(released)
    return failedReleaseVerdictOf({ failed: Exit.isFailure(outcome), released: releasedAfter })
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
    const releasedAfterInterrupt = yield* Ref.get(released)
    return releasedAfterInterrupt === 1
  })

  return { finished, failed, interrupted }
})

export function groupPlansOf(prefix: string, seed: number): readonly Mutant.MutantRunPlan[] {
  const count = 2 + Math.abs(seed) % 4
  const plans: Mutant.MutantRunPlan[] = []
  for (let index = 0; index < count; index += 1) {
    plans.push(runPlanOf(`${prefix}${index}`, index + 1))
  }
  return plans
}

export const crashOf = (tag: string) =>
  tag === 'OutOfMemoryError'
    ? OutOfMemoryError.make({ pid: 1, exitCode: 137 })
    : ChildProcessCrashedError.make({ pid: 2, exit: { _tag: 'Code', code: 1 }, cause: 'the checker died' })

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
