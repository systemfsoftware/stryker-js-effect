import { Mutant } from '@systemfsoftware/stryker-js-plugin-interface'
import { Checker } from '@systemfsoftware/stryker-js-plugin-interface'
import { describe, it } from '@systemfsoftware/vitest'
import * as Array from 'effect/Array'
import * as Deferred from 'effect/Deferred'
import * as Effect from 'effect/Effect'
import * as Hex from 'effect/encoding/Hex'
import * as Exit from 'effect/Exit'
import * as Fiber from 'effect/Fiber'
import * as Match from 'effect/Match'
import * as Option from 'effect/Option'
import * as Pool from 'effect/Pool'
import * as Ref from 'effect/Ref'
import * as Result from 'effect/Result'
import * as S from 'effect/Schema'
import type * as Scope from 'effect/Scope'
import * as Stream from 'effect/Stream'

import {
  type CheckedHistoryEntry,
  CheckedHistoryEntry as CheckedHistoryEntrySchema,
} from '../../tests/__fixtures__/partition-checked-plans-law.fixture.js'
import {
  type CheckerPool,
  type CheckerPoolHandle,
  type CheckerSlot,
  checkPlans,
  checkPlansStream,
  inOwnScope,
  makeCheckerPoolHandle,
  splitCheckedPlans,
} from '../Checker/checker-pool.handle.js'
import type { CheckerCrash, CheckerResourceService } from '../Checker/Checker.handle.js'
import {
  CheckedPlanFailed,
  CheckedPlanPassed,
  partitionCheckedPlans,
  PartitionCheckedPlansCommand,
} from '../Checker/partition-checked-plans.workflow.js'
import { StageError } from '../Run.schema.js'
import { PhaseClock } from '../run/phase-clock.service.js'
import { ChildProcessCrashedError, OutOfMemoryError } from '../Worker.schema.js'

type CheckedPlans = readonly (readonly [Mutant.MutantRunPlan, Checker.CheckResult])[]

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

const crashTagOf = (error: StageError | CheckerCrash): string =>
  Match.value(error).pipe(
    Match.tag('OutOfMemoryError', () => 'OutOfMemoryError'),
    Match.tag('ChildProcessCrashedError', () => 'ChildProcessCrashedError'),
    Match.orElse(() => 'StageError'),
  )

const poolBoundVerdictOf = (
  observed: {
    readonly peak: number
    readonly acquires: number
    readonly highestSlot: number
  },
  planCount: number,
) => {
  const expectedPeak = Math.min(planCount, 2)
  return holds([observed.peak === expectedPeak, observed.acquires <= 2, observed.highestSlot <= 2])
}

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

const breachVerdictOf = (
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

const distinctMutantsOf = (mutants: readonly Mutant.Mutant[]): readonly Mutant.Mutant[] =>
  Array.dedupeWith(mutants, (left, right) => left.id === right.id)

const uniqueMutantCount = (mutants: readonly Mutant.Mutant[]): number => distinctMutantsOf(mutants).length

const plansOfMutants = (mutants: readonly Mutant.Mutant[]): readonly Mutant.MutantRunPlan[] =>
  distinctMutantsOf(mutants).map((mutant, netTime) => ({
    plan: 'Run',
    mutant,
    netTime,
    runOptions: {
      timeout: 0,
      disableBail: false,
      activeMutant: mutant,
      sandboxFileName: mutant.fileName,
      mutantActivation: 'runtime',
      reloadEnvironment: false,
    },
  }))

const crashOf = (tag: string) =>
  tag === 'OutOfMemoryError'
    ? OutOfMemoryError.make({ pid: 1, exitCode: 137 })
    : ChildProcessCrashedError.make({ pid: 2, exit: { _tag: 'Code', code: 1 }, cause: 'the checker died' })

const resultOf = (outcome: CheckedHistoryEntry['outcome']): Checker.CheckResult =>
  outcome === 'passed' ? { status: 'passed' } : { status: 'compileError', reason: outcome }

const checkedOf = (entries: readonly CheckedHistoryEntry[]): CheckedPlans =>
  entries.map((entry, netTime) => [labelledPlanOf(entry.mutantId, netTime), resultOf(entry.outcome)] as const)

const commandOf = (checked: CheckedPlans): PartitionCheckedPlansCommand =>
  PartitionCheckedPlansCommand.make({ checked: checked.map(([plan, result]) => [plan.mutant.id, result] as const) })

const failedReasonOf = (result: Checker.CheckResult): string => result.status === 'compileError' ? result.reason : ''

const referenceOf = (checked: CheckedPlans) => ({
  passedPlans: checked.filter(([, result]) => result.status === 'passed').map(([plan]) => plan.netTime),
  failedChecks: checked
    .filter(([, result]) => result.status !== 'passed')
    .map(([plan, result]) => `${plan.netTime}:${failedReasonOf(result)}`),
})

const reportedOf = (split: {
  readonly passedPlans: readonly Mutant.MutantRunPlan[]
  readonly failedChecks: readonly (readonly [Mutant.MutantRunPlan, Checker.FailedCheckResult])[]
}) => ({
  passedPlans: split.passedPlans.map((plan) => plan.netTime),
  failedChecks: split.failedChecks.map(([plan, result]) => `${plan.netTime}:${result.reason}`),
})

describe('checker pool', () => {
  it.effect.prop(
    '∀mutants_CheckerFanOut_⊆PoolBound',
    {
      of: [S.Array(Mutant.Mutant)],
      subject: checkPlans,
      runs: 300,
      cover: {
        fewerThanPool: [(mutants) => uniqueMutantCount(mutants) < 2, 0.05],
        moreThanPool: [(mutants) => uniqueMutantCount(mutants) > 2, 0.05],
      },
    },
    (subject, [mutants]) =>
      Effect.gen(function*() {
        const plans = plansOfMutants(mutants)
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
        return poolBoundVerdictOf({ peak: peakObserved, acquires: acquiresObserved, highestSlot }, plans.length)
      }),
  )

  it.effect.prop(
    '∀crash_CheckerSlot_≠Reused',
    {
      of: [S.Literals(['OutOfMemoryError', 'ChildProcessCrashedError'])],
      subject: checkPlans,
      cover: {
        outOfMemoryError: [(crashTag) => crashTag === 'OutOfMemoryError', 0.05],
        childProcessCrashedError: [(crashTag) => crashTag === 'ChildProcessCrashedError', 0.05],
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

  it.effect.prop(
    '∀breach_CheckerBreach_≡StageError',
    {
      of: [S.Literals(['CheckerFailed', 'CheckerAnsweredUnrequested', 'CheckerSkippedRequested'])],
      subject: checkPlans,
      cover: {
        checkerFailed: [(breachTag) => breachTag === 'CheckerFailed', 0.05],
        checkerAnsweredUnrequested: [(breachTag) => breachTag === 'CheckerAnsweredUnrequested', 0.05],
        checkerSkippedRequested: [(breachTag) => breachTag === 'CheckerSkippedRequested', 0.05],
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
    '∀mode_CheckerRelease_⊨Once',
    {
      of: [S.Literals(['finished', 'failed', 'interrupted'])],
      subject: inOwnScope,
      cover: {
        finished: [(mode) => mode === 'finished', 0.05],
        failed: [(mode) => mode === 'failed', 0.05],
        interrupted: [(mode) => mode === 'interrupted', 0.05],
      },
    },
    (subject, [mode]) =>
      Effect.gen(function*() {
        const released = yield* Ref.make(0)
        const acquire = Effect.addFinalizer(() => Ref.update(released, (n) => n + 1))
        const afterFinished = () =>
          Effect.gen(function*() {
            const inside = yield* Effect.scoped(
              Effect.gen(function*() {
                const checker = yield* subject(acquire)
                const beforeRelease = yield* Ref.get(released)
                const release = yield* checker.releaseInBackground
                yield* Fiber.await(release)
                return { beforeRelease, afterRelease: yield* Ref.get(released) }
              }),
            )
            const afterScope = yield* Ref.get(released)
            return backgroundReleaseVerdictOf({ ...inside, afterScope })
          })
        const afterFailed = () =>
          Effect.gen(function*() {
            const failed = Effect.andThen(
              subject(acquire),
              Effect.fail(StageError.make({ stage: 'mutationTest', reason: 'the checks failed' })),
            )
            const outcome = yield* Effect.scoped(failed).pipe(Effect.exit)
            const releasedAfter = yield* Ref.get(released)
            return failedReleaseVerdictOf({ failed: Exit.isFailure(outcome), released: releasedAfter })
          })
        const afterInterrupted = () =>
          Effect.gen(function*() {
            const checking = yield* Deferred.make<void>()
            const acquired = yield* Deferred.make<void>()
            const fiber = yield* Effect.gen(function*() {
              yield* subject(acquire)
              yield* Deferred.succeed(acquired, undefined)
              yield* Deferred.await(checking)
            }).pipe(Effect.scoped, Effect.forkChild)
            yield* Deferred.await(acquired)
            yield* Fiber.interrupt(fiber)
            const releasedAfterInterrupt = yield* Ref.get(released)
            return releasedAfterInterrupt === 1
          })
        const verdict = yield* Match.value(mode).pipe(
          Match.when('finished', () => afterFinished()),
          Match.when('failed', () => afterFailed()),
          Match.when('interrupted', () => afterInterrupted()),
          Match.exhaustive,
        )
        return verdict
      }),
  )

  it.effect.prop(
    '∀mutants_ChainedCheckers_≠FailedPassed',
    {
      of: [S.Array(Mutant.Mutant)],
      subject: (handle: CheckerPoolHandle, plans: readonly Mutant.MutantRunPlan[]) =>
        Stream.runCollect(checkPlansStream(handle, plans)),
      runs: 300,
      cover: {
        onlyRefused: [(mutants) => uniqueMutantCount(mutants) === 1, 0.05],
        someStillPass: [(mutants) => uniqueMutantCount(mutants) > 1, 0.05],
      },
    },
    (subject, [mutants]) =>
      Effect.gen(function*() {
        const plans = plansOfMutants(mutants)
        const failingId = Option.getOrUndefined(Option.map(Array.head(plans), (plan) => plan.mutant.id))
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
          passedIds.length === plans.length - (failingId === undefined ? 0 : 1),
          failingId === undefined
            ? failedIds.length === 0
            : !passedIds.includes(failingId) && failedIds.join(',') === failingId,
          passedIds.join(',') === plans.map((plan) => plan.mutant.id).filter((id) => id !== failingId).join(','),
        ])
      }),
  )

  it.effect.prop(
    '∀entries_SplitCheckedPlans_≡ReferencePartition',
    {
      of: [S.Array(CheckedHistoryEntrySchema)],
      subject: splitCheckedPlans,
      cover: {
        emptyList: [(entries) => entries.length === 0, 0.05],
        failedEntry: [(entries) => entries.some((entry) => entry.outcome !== 'passed'), 0.05],
      },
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
      cover: {
        emptyList: [(entries) => entries.length === 0, 0.05],
        failedEntry: [(entries) => entries.some((entry) => entry.outcome !== 'passed'), 0.05],
      },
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
