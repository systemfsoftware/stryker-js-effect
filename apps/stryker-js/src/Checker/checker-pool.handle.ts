import { Handle } from '@systemfsoftware/effect-cell-types'
import { SpanTaxonomy } from '@systemfsoftware/stryker-js-cli-contract'
import type { Mutant } from '@systemfsoftware/stryker-js-plugin-interface'
import { Checker } from '@systemfsoftware/stryker-js-plugin-interface'
import * as Array from 'effect/Array'
import * as Clock from 'effect/Clock'
import * as Digest from 'effect/crypto/Digest'
import * as Duration from 'effect/Duration'
import * as Effect from 'effect/Effect'
import * as Exit from 'effect/Exit'
import { dual } from 'effect/Function'
import * as Match from 'effect/Match'
import * as Option from 'effect/Option'
import * as Pool from 'effect/Pool'
import * as S from 'effect/Schema'
import * as Scope from 'effect/Scope'
import * as Stream from 'effect/Stream'

import type { CheckerContractBroken } from '../admit-checker-answer.workflow.js'
import { StageError } from '../modules/core.js'
import { PhaseClock } from '../modules/reporting.js'
import { checkCell } from './check.cell.js'
import type { CheckerCrash, CheckerResourceService } from './Checker.handle.js'
import { groupCell } from './group.cell.js'
import {
  CheckedPlanFailed,
  CheckedPlanIgnored,
  CheckedPlanPassed,
  partitionCheckedPlans,
  PartitionCheckedPlansCommand,
} from './partition-checked-plans.workflow.js'

export const TypeId: unique symbol = Symbol.for('~systemfsoftware/stryker-js/CheckerPool')
export type TypeId = typeof TypeId

export type CheckerSlot = { readonly checkerName: string; readonly checker: CheckerResourceService }[]

export type CheckerPool = Pool.Pool<CheckerSlot, StageError | CheckerCrash>

export interface CheckedPlans<Passed extends Mutant.MutantRunPlan = Mutant.MutantRunPlan> {
  readonly passedPlans: readonly Passed[]
  readonly failedChecks: readonly (readonly [Mutant.MutantRunPlan, Checker.FailedCheckResult])[]
  readonly ignoredChecks: readonly (readonly [Mutant.MutantRunPlan, Checker.IgnoredCheckResult])[]
  readonly checkMsByMutantId: Readonly<Record<string, number>>
}

const CheckerPoolHandle = Handle.make<Record<never, never>, CheckerPool>()(TypeId)

export type CheckerPoolHandle = Handle.Of<typeof CheckerPoolHandle>

export const isCheckerPoolHandle = CheckerPoolHandle.is

export const makeCheckerPoolHandle = (pool: CheckerPool): CheckerPoolHandle => CheckerPoolHandle.make({}, pool)

export const isCheckerCrash = (error: StageError | CheckerCrash): boolean =>
  Match.value(error).pipe(
    Match.tag('ChildProcessCrashedError', 'OutOfMemoryError', () => true),
    Match.orElse(() => false),
  )

const checkerBreachToStageError = (error: CheckerContractBroken | Checker.CheckerFailed): StageError =>
  Match.value(error).pipe(
    Match.tag(
      'CheckerFailed',
      (failed) => StageError.make({ stage: 'mutationTest', reason: failed.cause, cause: failed }),
    ),
    Match.tag('CheckerAnsweredUnrequested', (breach) =>
      StageError.make({
        stage: 'mutationTest',
        reason:
          `Checker "${breach.checkerName}" answered about mutants it was not asked about (${breach.phase} phase): ${
            breach.unrequestedIds.join(', ')
          }`,
        cause: breach,
      })),
    Match.tag('CheckerSkippedRequested', (breach) =>
      StageError.make({
        stage: 'mutationTest',
        reason: `Checker "${breach.checkerName}" skipped requested mutants (${breach.phase} phase): ${
          breach.missingIds.join(', ')
        }`,
        cause: breach,
      })),
    Match.tag(
      'CheckerIgnoredWithoutRule',
      (breach) => StageError.make({ stage: 'mutationTest', reason: breach.message, cause: breach }),
    ),
    Match.exhaustive,
  )

const invalidateSlot = <E>(
  pool: CheckerPool,
  slot: CheckerSlot,
  error: E,
): Effect.Effect<never, E> => Effect.flatMap(Pool.invalidate(pool, slot), () => Effect.fail(error))

const onCheckerSlot = <A, R>(
  pool: CheckerPool,
  checkerIndex: number,
  run: (
    checker: CheckerResourceService,
  ) => Effect.Effect<A, CheckerCrash | Checker.CheckerFailed | CheckerContractBroken, R>,
): Effect.Effect<A, StageError | CheckerCrash, R> =>
  Pool.use(pool, (slot) =>
    Option.match(Option.fromUndefinedOr(slot[checkerIndex]), {
      onNone: () => Effect.die(new Error(`checker slot has no entry at index ${checkerIndex}`)),
      onSome: ({ checker }) =>
        run(checker).pipe(
          Effect.catchTags({
            OutOfMemoryError: (error) => invalidateSlot(pool, slot, error),
            ChildProcessCrashedError: (error) => invalidateSlot(pool, slot, error),
            CheckerFailed: (error) => error.pipe(checkerBreachToStageError, Effect.fail),
            CheckerAnsweredUnrequested: (error) => error.pipe(checkerBreachToStageError, Effect.fail),
            CheckerSkippedRequested: (error) => error.pipe(checkerBreachToStageError, Effect.fail),
            CheckerIgnoredWithoutRule: (error) => error.pipe(checkerBreachToStageError, Effect.fail),
          }),
        ),
    }))

const noPassedPlans: readonly Mutant.MutantRunPlan[] = []

const noFailedChecks: readonly (readonly [Mutant.MutantRunPlan, Checker.FailedCheckResult])[] = []

const noIgnoredChecks: readonly (readonly [Mutant.MutantRunPlan, Checker.IgnoredCheckResult])[] = []

const noCheckMs: Readonly<Record<string, number>> = {}

const encoder = new TextEncoder()

const checkMsOf = (checkMsByMutantId: Readonly<Record<string, number>>, mutantId: string): number =>
  Option.getOrElse(Option.fromUndefinedOr(checkMsByMutantId[mutantId]), () => 0)

const chargedWith = (
  carried: Readonly<Record<string, number>>,
  group: readonly Mutant.MutantRunPlan[],
  elapsedMs: number,
): Readonly<Record<string, number>> => {
  if (group.length === 0) {
    return carried
  }
  const shareMs = elapsedMs / group.length
  return {
    ...carried,
    ...Object.fromEntries(
      group.map((plan) => [plan.mutant.id, checkMsOf(carried, plan.mutant.id) + shareMs] as const),
    ),
  }
}

export const splitCheckedPlans = Effect.fn(SpanTaxonomy.Spans.checkerPoolSplitChecked.name)(function*(
  checked: readonly (readonly [Mutant.MutantRunPlan, Checker.CheckResult])[],
) {
  const decisions = yield* Effect.fromResult(
    partitionCheckedPlans(
      PartitionCheckedPlansCommand.make({
        checked: checked.map(([plan, result]) => [plan.mutant.id, result] as const),
      }),
    ),
  )
  const passedPlans = decisions.flatMap((decision): readonly Mutant.MutantRunPlan[] =>
    Option.match(Option.liftPredicate(decision, S.is(CheckedPlanPassed)), {
      onNone: () => [],
      onSome: (passed) => Option.toArray(Option.map(Array.get(checked, passed.entryIndex), ([plan]) => plan)),
    })
  )
  const failedChecks = decisions.flatMap(
    (decision): readonly (readonly [Mutant.MutantRunPlan, Checker.FailedCheckResult])[] =>
      Option.match(Option.liftPredicate(decision, S.is(CheckedPlanFailed)), {
        onNone: () => [],
        onSome: (failed) =>
          Option.toArray(Option.map(Array.get(checked, failed.entryIndex), ([plan]) => [plan, failed.result] as const)),
      }),
  )
  const ignoredChecks = decisions.flatMap(
    (decision): readonly (readonly [Mutant.MutantRunPlan, Checker.IgnoredCheckResult])[] =>
      Option.match(Option.liftPredicate(decision, S.is(CheckedPlanIgnored)), {
        onNone: () => [],
        onSome: (ignored) =>
          Option.toArray(
            Option.map(Array.get(checked, ignored.entryIndex), ([plan]) => [plan, ignored.result] as const),
          ),
      }),
  )
  return { passedPlans, failedChecks, ignoredChecks } satisfies Omit<CheckedPlans, 'checkMsByMutantId'>
})

const checkerNamesOf = (pool: CheckerPool): Effect.Effect<readonly string[], StageError | CheckerCrash> =>
  Pool.use(pool, (slot) => Effect.succeed(slot.map(({ checkerName }) => checkerName)))

const noDigest = (message: string): Effect.Effect<Option.Option<string>> =>
  Effect.logWarning(message).pipe(Effect.as(Option.none<string>()))

const digestLineOf = (
  project: string,
  { checkerName, checker }: CheckerSlot[number],
): Effect.Effect<Option.Option<string>> =>
  checker.digest(checkerName).pipe(
    Effect.map((digest) => Option.some(`${checkerName}\u0000${digest}`)),
    Effect.catchTags({
      CheckerFailed: (error) =>
        noDigest(`Checker "${checkerName}" could not digest the program of project "${project}": ${error.cause}`),
      ChildProcessCrashedError: (error) =>
        noDigest(
          `Checker "${checkerName}" crashed before it could digest the program of project "${project}": ${error.message}`,
        ),
      OutOfMemoryError: (error) =>
        noDigest(
          `Checker "${checkerName}" ran out of memory before it could digest the program of project "${project}": ${error.message}`,
        ),
    }),
  )

export const programDigestOf = dual<
  (project: string) => (handle: CheckerPoolHandle) => Effect.Effect<string | undefined, never, Digest.Digest>,
  (handle: CheckerPoolHandle, project: string) => Effect.Effect<string | undefined, never, Digest.Digest>
>(
  2,
  (handle, project) => Effect.orElseSucceed(answeredProgramDigestOf(handle, project), () => undefined),
)

const answeredProgramDigestOf = Effect.fn(SpanTaxonomy.Spans.checkerPoolProgramDigest.name)(function*(
  handle: CheckerPoolHandle,
  project: string,
) {
  const lines = yield* Pool.use(
    CheckerPoolHandle.slot(handle),
    (slot) => Effect.forEach(slot, (entry) => digestLineOf(project, entry)),
  )
  const answered = Option.all(lines)
  const digest = yield* Digest.Digest
  return Option.getOrUndefined(
    yield* Option.match(answered, {
      onNone: () => Effect.succeed(Option.none<string>()),
      onSome: (digests) =>
        Effect.asSome(digest.digestHex(Digest.sha256, encoder.encode([...digests].sort().join('\n')))),
    }),
  )
})

const failedElement = (
  failedChecks: readonly (readonly [Mutant.MutantRunPlan, Checker.FailedCheckResult])[],
  checkMsByMutantId: Readonly<Record<string, number>>,
): Stream.Stream<CheckedPlans, StageError | CheckerCrash> =>
  Option.match(Array.head(failedChecks), {
    onNone: () => Stream.empty,
    onSome: () =>
      Stream.succeed<CheckedPlans>({
        passedPlans: noPassedPlans,
        failedChecks,
        ignoredChecks: noIgnoredChecks,
        checkMsByMutantId,
      }),
  })

const ignoredElement = (
  ignoredChecks: readonly (readonly [Mutant.MutantRunPlan, Checker.IgnoredCheckResult])[],
  checkMsByMutantId: Readonly<Record<string, number>>,
): Stream.Stream<CheckedPlans, StageError | CheckerCrash> =>
  Option.match(Array.head(ignoredChecks), {
    onNone: () => Stream.empty,
    onSome: () =>
      Stream.succeed<CheckedPlans>({
        passedPlans: noPassedPlans,
        failedChecks: noFailedChecks,
        ignoredChecks,
        checkMsByMutantId,
      }),
  })

const checkedGroupsFor = (
  pool: CheckerPool,
  checkerNames: readonly string[],
  checkerIndex: number,
  plans: readonly Mutant.MutantRunPlan[],
  carried: Readonly<Record<string, number>>,
): Stream.Stream<CheckedPlans, StageError | CheckerCrash, PhaseClock> =>
  Option.match(Array.get(checkerNames, checkerIndex), {
    onNone: () =>
      Stream.succeed<CheckedPlans>({
        passedPlans: plans,
        failedChecks: noFailedChecks,
        ignoredChecks: noIgnoredChecks,
        checkMsByMutantId: carried,
      }),
    onSome: (checkerName) =>
      Stream.unwrap(
        onCheckerSlot(pool, checkerIndex, (checker) => groupCell.run({ checker, checkerName, plans })).pipe(
          Effect.map((groups) =>
            Stream.fromIterable(groups).pipe(
              Stream.mapEffect(
                (group) =>
                  onCheckerSlot(pool, checkerIndex, (checker) =>
                    Effect.gen(function*() {
                      const phaseClock = yield* PhaseClock
                      const startedAt = yield* Clock.currentTimeMillis
                      const [elapsed, checked] = yield* Effect.timed(
                        checkCell.run({ checker, checkerName, plans: group }),
                      )
                      const endedAt = yield* Clock.currentTimeMillis
                      yield* phaseClock.recordCheckerBusy({ startMs: startedAt, endMs: endedAt })
                      const split = yield* splitCheckedPlans(checked)
                      return { split, charged: chargedWith(carried, group, Duration.toMillis(elapsed)) }
                    })),
                { concurrency: 'unbounded', unordered: true },
              ),
              Stream.flatMap(({ split, charged }) =>
                Stream.concat(
                  ignoredElement(split.ignoredChecks, charged),
                  Stream.concat(
                    failedElement(split.failedChecks, charged),
                    checkedGroupsFor(pool, checkerNames, checkerIndex + 1, split.passedPlans, charged),
                  ),
                )
              ),
            )
          ),
        ),
      ),
  })

export const checkPlansStream: {
  (
    plans: readonly Mutant.MutantRunPlan[],
  ): (checkerPool: CheckerPoolHandle | undefined) => Stream.Stream<CheckedPlans, StageError | CheckerCrash, PhaseClock>
  (
    checkerPool: CheckerPoolHandle | undefined,
    plans: readonly Mutant.MutantRunPlan[],
  ): Stream.Stream<CheckedPlans, StageError | CheckerCrash, PhaseClock>
} = dual(
  2,
  (
    checkerPool: CheckerPoolHandle | undefined,
    plans: readonly Mutant.MutantRunPlan[],
  ): Stream.Stream<CheckedPlans, StageError | CheckerCrash, PhaseClock> =>
    Option.fromNullishOr(checkerPool).pipe(
      Option.match({
        onNone: () =>
          Stream.succeed<CheckedPlans>({
            passedPlans: plans,
            failedChecks: noFailedChecks,
            ignoredChecks: noIgnoredChecks,
            checkMsByMutantId: noCheckMs,
          }),
        onSome: (handle) =>
          checkerNamesOf(CheckerPoolHandle.slot(handle)).pipe(
            Effect.map((checkerNames) =>
              checkedGroupsFor(CheckerPoolHandle.slot(handle), checkerNames, 0, plans, noCheckMs)
            ),
            Stream.unwrap,
          ),
      }),
      Stream.withSpan(SpanTaxonomy.Spans.checkerPoolCheckPlans.name),
    ),
)

export const checkPlans = Effect.fnUntraced(function*(
  checkerPool: CheckerPoolHandle | undefined,
  plans: readonly Mutant.MutantRunPlan[],
) {
  const checkedGroups = yield* Stream.runCollect(checkPlansStream(checkerPool, plans))
  const passedPlans: Mutant.MutantRunPlan[] = []
  const failedChecks: (readonly [Mutant.MutantRunPlan, Checker.FailedCheckResult])[] = []
  const ignoredChecks: (readonly [Mutant.MutantRunPlan, Checker.IgnoredCheckResult])[] = []
  const checkMsByMutantId: Record<string, number> = {}
  for (const group of checkedGroups) {
    passedPlans.push(...group.passedPlans)
    failedChecks.push(...group.failedChecks)
    ignoredChecks.push(...group.ignoredChecks)
    Object.assign(checkMsByMutantId, group.checkMsByMutantId)
  }
  return { passedPlans, failedChecks, ignoredChecks, checkMsByMutantId } satisfies CheckedPlans
})

export interface CheckedPlansExecution<A, E, Passed extends Mutant.MutantRunPlan = Mutant.MutantRunPlan> {
  readonly settleFailure: (
    plan: Mutant.MutantRunPlan,
    result: Checker.FailedCheckResult,
    checkMs: number,
  ) => Effect.Effect<A, E>
  readonly settleIgnored: (plan: Mutant.MutantRunPlan, result: Checker.IgnoredCheckResult) => Effect.Effect<A, E>
  readonly runPlan: (plan: Passed, checkMs: number) => Effect.Effect<A, E>
  readonly concurrency: number
}

export const runCheckedPlans: {
  <A, E, Passed extends Mutant.MutantRunPlan>(
    execution: CheckedPlansExecution<A, E, Passed>,
  ): (
    self: Stream.Stream<CheckedPlans<Passed>, StageError | CheckerCrash, PhaseClock>,
  ) => Stream.Stream<A, E | StageError | CheckerCrash, PhaseClock>
  <A, E, Passed extends Mutant.MutantRunPlan>(
    self: Stream.Stream<CheckedPlans<Passed>, StageError | CheckerCrash, PhaseClock>,
    execution: CheckedPlansExecution<A, E, Passed>,
  ): Stream.Stream<A, E | StageError | CheckerCrash, PhaseClock>
} = dual(
  2,
  <A, E, Passed extends Mutant.MutantRunPlan>(
    self: Stream.Stream<CheckedPlans<Passed>, StageError | CheckerCrash, PhaseClock>,
    execution: CheckedPlansExecution<A, E, Passed>,
  ): Stream.Stream<A, E | StageError | CheckerCrash, PhaseClock> =>
    self.pipe(
      Stream.flatMap(({ passedPlans, failedChecks, ignoredChecks, checkMsByMutantId }) =>
        Stream.fromIterable<() => Effect.Effect<A, E>>([
          ...failedChecks.map(([plan, result]) => () =>
            execution.settleFailure(plan, result, checkMsOf(checkMsByMutantId, plan.mutant.id))
          ),
          ...ignoredChecks.map(([plan, result]) => () => execution.settleIgnored(plan, result)),
          ...passedPlans.map((plan) => () => execution.runPlan(plan, checkMsOf(checkMsByMutantId, plan.mutant.id))),
        ])
      ),
      Stream.mapEffect((work) => work(), { concurrency: Math.max(1, execution.concurrency), unordered: true }),
    ),
)

export const inOwnScope = Effect.fn(SpanTaxonomy.Spans.mutationTestCheckerScope.name)(function*<Resources, RAcquire>(
  acquire: Effect.Effect<Resources, never, Scope.Scope | RAcquire>,
) {
  const checkerScope = yield* Scope.make()
  yield* Effect.addFinalizer(() => Scope.close(checkerScope, Exit.void))
  const resources = yield* acquire.pipe(Scope.provide(checkerScope))
  return {
    resources,
    releaseInBackground: Scope.close(checkerScope, Exit.void).pipe(Effect.forkScoped({ uninterruptible: true })),
  }
})

if (import.meta.vitest !== void 0) {
  const { it } = await import('@systemfsoftware/vitest')
  const { Mutant: MutantRuntime } = await import('@systemfsoftware/stryker-js-plugin-interface')
  const Deferred = await import('effect/Deferred')
  const Fiber = await import('effect/Fiber')
  const Hex = await import('effect/encoding/Hex')
  const Ref = await import('effect/Ref')
  const { ChildProcessCrashedError, OutOfMemoryError } = await import('../modules/workers.js')

  const holds = (conditions: readonly boolean[]) => conditions.every((condition) => condition)

  const withPhaseClock = <A, E>(effect: Effect.Effect<A, E, PhaseClock>): Effect.Effect<A, E> =>
    effect.pipe(Effect.provide(PhaseClock.layer(0)))

  const idOf = (seed: string): Mutant.MutantId =>
    MutantRuntime.MutantId.make(Hex.encode(seed).padEnd(16, '0').slice(0, 16))

  const runPlanOf = (id: string, line: number): Mutant.MutantRunPlan => {
    const mutant = MutantRuntime.Mutant.make({
      id: idOf(id),
      fileName: MutantRuntime.CanonicalFileName.make(`src/${id}.ts`),
      mutatorName: MutantRuntime.MutatorName.make(`Mutator${id}`),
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
    Pool.make<CheckerSlot, StageError | CheckerCrash, R>({ acquire, size })

  const checkerReleaseOutcomes = Effect.gen(function*() {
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

  const failingAnswersWith = (
    mutants: readonly Checker.CheckerMutantWire[],
    failingId: Mutant.MutantId,
  ): Record<string, Checker.CheckResult> =>
    Object.fromEntries(
      mutants.map((mutant): readonly [string, Checker.CheckResult] => [
        mutant.id,
        mutant.id === failingId
          ? { status: 'compileError', reason: 'the second checker refused it' }
          : { status: 'passed' },
      ]),
    )

  const groupPlansOf = (prefix: string, seed: number): readonly Mutant.MutantRunPlan[] => {
    const count = 2 + Math.abs(seed) % 4
    const plans: Mutant.MutantRunPlan[] = []
    for (let index = 0; index < count; index += 1) {
      plans.push(runPlanOf(`${prefix}${index}`, index + 1))
    }
    return plans
  }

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

  it(
    'Should_release checker resources exactly once_When_ the scope finishes fails or is interrupted',
    function*({ expect }) {
      const outcomes = yield* checkerReleaseOutcomes
      yield* expect(outcomes).toEqual({ finished: true, failed: true, interrupted: true })
    },
  )

  it('Should_keep checker fan-out within the pool bound_When_ checkers are busy', function*({ expect }) {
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

  it('Should_not reuse a checker slot_When_ a checker crashes', function*({ expect }) {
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

  it('Should_surface checker breaches as stage errors_When_ a checker refuses', function*({ expect }) {
    const tags = ['CheckerFailed', 'CheckerAnsweredUnrequested', 'CheckerSkippedRequested'] as const
    const outcomes = yield* Effect.forEach(tags, (breachTag) =>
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
        const error = yield* withPhaseClock(checkPlans(makeCheckerPoolHandle(pool), plans)).pipe(Effect.flip)
        return breachVerdictOf(stageErrorShapeOf(error), breachTag)
      }))
    yield* expect(outcomes).toEqual([true, true, true])
  })

  it('Should_not turn a failed check into passed_When_ checkers are chained', function*({ expect }) {
    const outcomes = yield* Effect.forEach([0, 1, 2, 3], (seed) =>
      Effect.gen(function*() {
        const plans = groupPlansOf('chain', seed)
        const failingId = Option.getOrThrow(Array.get(plans, 0)).mutant.id
        const failingAnswers = (mutants: readonly Checker.CheckerMutantWire[]): Record<string, Checker.CheckResult> =>
          failingAnswersWith(mutants, failingId)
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
        const groups = yield* checkPlansStream(makeCheckerPoolHandle(pool), plans).pipe(
          Stream.runCollect,
          withPhaseClock,
        )
        const passedIds = groups.flatMap((group) => group.passedPlans.map((plan) => plan.mutant.id))
        const failedIds = groups.flatMap((group) => group.failedChecks.map(([plan]) => plan.mutant.id))
        return holds([
          passedIds.length === plans.length - 1,
          !passedIds.includes(failingId),
          failedIds.join(',') === failingId,
          passedIds.join(',') === plans.map((plan) => plan.mutant.id).filter((id) => id !== failingId).join(','),
        ])
      }))
    yield* expect(outcomes).toEqual([true, true, true, true])
  })
}
