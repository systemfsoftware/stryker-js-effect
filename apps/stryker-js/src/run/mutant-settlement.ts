import { RunEvent, SpanTaxonomy } from '@systemfsoftware/stryker-js-cli-contract'
import core, {
  type DominatorSettlement as CoreDominatorSettlement,
  type ResultEntry,
  type ResultStatus,
} from '@systemfsoftware/stryker-js-mutant-core'
import { Mutant, Reporter } from '@systemfsoftware/stryker-js-plugin-interface'
import * as Arr from 'effect/Array'
import * as Boolean from 'effect/Boolean'
import * as Clock from 'effect/Clock'
import * as Duration from 'effect/Duration'
import * as Effect from 'effect/Effect'
import * as Fiber from 'effect/Fiber'
import { absurd } from 'effect/Function'
import * as Match from 'effect/Match'
import * as Option from 'effect/Option'
import * as Path from 'effect/Path'
import type { PlatformError } from 'effect/PlatformError'
import * as Queue from 'effect/Queue'
import * as Ref from 'effect/Ref'
import * as Result from 'effect/Result'
import * as S from 'effect/Schema'
import * as Scope from 'effect/Scope'
import * as Stream from 'effect/Stream'

import { arrayOf, listOf, textOf, type TextTokens, textTokensOf, tokenOfText } from '../core/bend-core.schema.js'
import { scoped as checkerPoolsScoped } from '../modules/checker.js'
import {
  type CheckedPlans,
  type CheckerPoolHandle,
  inOwnScope,
  makeCheckerPoolHandle,
  programDigestOf,
  runCheckedPlans,
} from '../modules/checker.js'
import type { CheckerCrash } from '../modules/checker.js'
import type { TimeoutEvidence } from '../modules/core.js'
import { checkOnlyCostOf, decidedWithoutATest } from '../modules/core.js'
import { StageError } from '../modules/core.js'
import {
  CompiledWithError,
  type DominatorOutcome,
  DominatorSettlement,
  HeldMutant,
  IgnoredAtCheck,
  IgnoredAtPlan,
  type ReadmitCause,
  type ReadmitCauseOutcome,
  readmitSubsumed,
  ReadmitSubsumedCommand,
  type Readmitted,
  Remembered,
  Settled,
  type SubsumptionRuling,
} from '../modules/planning.js'
import { type IncrementalReuse, readIncrementalReuse } from '../modules/planning.js'
import { MutationReporting } from '../modules/reporting.js'
import { offerReporterEvent, withPhaseSpan } from '../modules/reporting.js'
import { RunEvents } from '../modules/reporting.js'
import type { PhaseClock } from '../modules/reporting.js'
import { originalFileFor } from '../modules/sandbox.js'
import type { PooledTestRunnerError } from '../modules/workers.js'
import { mutantDetailEventsOf, requestedIdsOf } from '../Rerun/rerun-selection.js'
import type { TestBasis } from './dry-run.cell.js'
import {
  announceSettledMutant,
  type CheckpointWriter,
  makeCheckpointWriter,
  reportingInputOf,
  type RunContext,
} from './mutant-run.js'
import { draftMutationTestPlan, type HeldSubsumedPlan, type MutationTestPlan } from './mutation-test-plan.cell.js'
import { inPlannedOrder, toReportedMutant } from './mutation-test-plan.js'
import { phaseEntered, RunEnvironment } from './RunEnvironment.service.js'
import type { StageServices } from './StageServices.service.js'

const TCE_EQUIVALENT_TO_ORIGINAL_REASON = 'equivalent-to-original: tce'

const TCE_DUPLICATE_AT_SITE_REASON = 'duplicate-at-site: tce'

const coreStatusByStatus: Readonly<Record<Mutant.MutantStatus, ResultStatus>> = {
  Pending: { $: 'StatusPending' },
  Killed: { $: 'StatusKilled' },
  Survived: { $: 'StatusSurvived' },
  Timeout: { $: 'StatusTimeout' },
  NoCoverage: { $: 'StatusNoCoverage' },
  CompileError: { $: 'StatusCompileError' },
  RuntimeError: { $: 'StatusRuntimeError' },
  Ignored: { $: 'StatusIgnored' },
}

const mutantStatusByTag: Readonly<Record<ResultStatus['$'], Mutant.MutantStatus>> = {
  StatusPending: 'Pending',
  StatusKilled: 'Killed',
  StatusSurvived: 'Survived',
  StatusTimeout: 'Timeout',
  StatusNoCoverage: 'NoCoverage',
  StatusCompileError: 'CompileError',
  StatusRuntimeError: 'RuntimeError',
  StatusIgnored: 'Ignored',
}

const runningStatusByTag: Readonly<
  Partial<Record<ResultStatus['$'], 'Killed' | 'Survived' | 'Timeout' | 'NoCoverage' | 'RuntimeError'>>
> = {
  StatusKilled: 'Killed',
  StatusSurvived: 'Survived',
  StatusTimeout: 'Timeout',
  StatusNoCoverage: 'NoCoverage',
  StatusRuntimeError: 'RuntimeError',
}

const resultEntryCoreOf = (
  result: Mutant.RunMutantResult,
  idTokens: TextTokens,
  reasonTokens: TextTokens,
): ResultEntry => ({
  $: 'ResultEntry',
  id: tokenOfText(idTokens, result.id),
  status: coreStatusByStatus[result.status],
  reason: tokenOfText(reasonTokens, result.statusReason ?? ''),
})

const countIgnoredByReason = (
  results: readonly Mutant.RunMutantResult[],
  reason: string,
): number => {
  const reasonTokens = textTokensOf([reason, ...results.map((result) => result.statusReason ?? '')])
  const entries = listOf(
    results.map((result): ResultEntry => ({
      $: 'ResultEntry',
      id: 0,
      status: coreStatusByStatus[result.status],
      reason: tokenOfText(reasonTokens, result.statusReason ?? ''),
    })),
  )
  return core.ignored_reason_count(entries, tokenOfText(reasonTokens, reason))
}

export const asMutationTestError = (cause: PooledTestRunnerError | PlatformError | StageError): StageError =>
  Match.value({ cause }).pipe(
    Match.when(
      { cause: (candidate: unknown): candidate is StageError => S.is(StageError)(candidate) },
      ({ cause }) => cause,
    ),
    Match.orElse(({ cause }) => StageError.make({ stage: 'mutationTest', reason: 'Mutation testing failed', cause })),
  )

const withMeasuredCheckCost = (result: Mutant.RunMutantResult, checkMs: number): Mutant.RunMutantResult =>
  Boolean.match(Boolean.and(result.cost === undefined, decidedWithoutATest(result.status)), {
    onFalse: () => result,
    onTrue: () => ({ ...result, cost: checkOnlyCostOf(checkMs) }),
  })

const settledOutcomeOf = (status: ResultStatus): DominatorOutcome => {
  const running = runningStatusByTag[status.$]
  return Settled.make({
    status: Option.getOrThrowWith(
      Option.fromUndefinedOr(running),
      () => new Error(`a Settled settlement carried non-run status ${status.$}`),
    ),
  })
}

const outcomeOfCoreSettlement = (
  settlement: CoreDominatorSettlement,
  reasonTokens: TextTokens,
): DominatorOutcome =>
  Match.value(settlement.kind.$).pipe(
    Match.when('SettlementSettled', () => settledOutcomeOf(settlement.status)),
    Match.when('SettlementIgnoredAtCheck', () =>
      IgnoredAtCheck.make({ reason: textOf(reasonTokens, settlement.reason) })),
    Match.when('SettlementIgnoredAtPlan', () =>
      IgnoredAtPlan.make({})),
    Match.when('SettlementCompiledWithError', () => CompiledWithError.make({})),
    Match.when(
      'SettlementRemembered',
      () => Remembered.make({ status: mutantStatusByTag[settlement.status.$] }),
    ),
    Match.exhaustive,
  )

const readmitCauseCodeOf = (outcome: ReadmitCauseOutcome): Mutant.ReadmitCauseCode =>
  Match.value(outcome).pipe(
    Match.tag('IgnoredAtCheck', (): Mutant.ReadmitCauseCode => 'dominator-ignored-at-check'),
    Match.tag('CompiledWithError', (): Mutant.ReadmitCauseCode => 'dominator-compile-error'),
    Match.tag('IgnoredAtPlan', (): Mutant.ReadmitCauseCode => 'dominator-ignored-at-plan'),
    Match.tag('Remembered', (): Mutant.ReadmitCauseCode => 'dominator-remembered-without-running'),
    Match.tag('Unsettled', (): Mutant.ReadmitCauseCode => 'dominator-unsettled'),
    Match.exhaustive,
  )

const readmitCauseDetailOf = (outcome: ReadmitCauseOutcome): string =>
  Match.value(outcome).pipe(
    Match.tag('IgnoredAtCheck', (ignored) => ignored.reason),
    Match.tag('CompiledWithError', () => 'the dominator did not compile at check time'),
    Match.tag('IgnoredAtPlan', () => 'the dominator was ignored at plan time'),
    Match.tag('Remembered', (remembered) => `a remembered result with status ${remembered.status}`),
    Match.tag('Unsettled', () => 'the dominator had no settlement in this run'),
    Match.exhaustive,
  )

const readmittedOf = (
  rule: Mutant.Subsumed['rule'],
  causes: Arr.NonEmptyReadonlyArray<ReadmitCause>,
): Mutant.Readmitted =>
  Mutant.Readmitted.make({
    rule,
    causes: Arr.map(causes, (cause) => ({
      dominator: cause.dominator,
      code: readmitCauseCodeOf(cause.outcome),
      detail: readmitCauseDetailOf(cause.outcome),
    })),
  })

const stillSubsumedResultOf = (entry: HeldSubsumedPlan, running: Mutant.MutantId): Mutant.RunMutantResult => {
  const subsumption = Mutant.Subsumed.make({
    rule: entry.subsumed.rule,
    dominators: Arr.prepend(entry.subsumed.dominators.filter((candidate) => candidate !== running), running),
  })
  return {
    ...entry.plan.mutant,
    status: 'Ignored',
    statusReason: Mutant.subsumedStatusReason(subsumption),
    subsumption,
  }
}

const readmittedPlanOf = (entry: HeldSubsumedPlan, ruling: Readmitted): Mutant.RunPlan => ({
  ...entry.plan,
  mutant: { ...entry.plan.mutant, subsumption: readmittedOf(entry.subsumed.rule, ruling.causes) },
})

const heldDispositionOf = (
  [entry, ruling]: readonly [HeldSubsumedPlan, SubsumptionRuling],
): Result.Result<Mutant.RunPlan, Mutant.RunMutantResult> =>
  Match.value(ruling).pipe(
    Match.tag('StillSubsumed', (still) => Result.fail(stillSubsumedResultOf(entry, still.dominator))),
    Match.tag('Readmitted', (readmitted) => Result.succeed(readmittedPlanOf(entry, readmitted))),
    Match.exhaustive,
  )

const settlementsOf = (
  rememberedResults: readonly Mutant.RunMutantResult[],
  earlyResults: readonly Mutant.RunMutantResult[],
  checkedResults: readonly Mutant.RunMutantResult[],
): DominatorSettlement[] => {
  const allResults = [...rememberedResults, ...earlyResults, ...checkedResults]
  const idTokens = textTokensOf(allResults.map((result) => result.id))
  const reasonTokens = textTokensOf(allResults.map((result) => result.statusReason ?? ''))
  const entriesOf = (results: readonly Mutant.RunMutantResult[]) =>
    listOf(results.map((result) => resultEntryCoreOf(result, idTokens, reasonTokens)))
  const settlements = arrayOf(
    core.settlements_of(entriesOf(rememberedResults), entriesOf(earlyResults), entriesOf(checkedResults)),
  )
  return settlements.map((settlement) =>
    DominatorSettlement.make({
      id: Mutant.MutantId.make(textOf(idTokens, settlement.id)),
      outcome: outcomeOfCoreSettlement(settlement, reasonTokens),
    })
  )
}

const subsumptionRulingsOf = (
  plan: MutationTestPlan,
  settlements: DominatorSettlement[],
): ReadonlyArray<SubsumptionRuling> =>
  Result.getOrElse(
    readmitSubsumed(
      ReadmitSubsumedCommand.make({
        held: plan.heldSubsumed.map((entry) =>
          HeldMutant.make({ id: entry.plan.mutant.id, dominators: entry.subsumed.dominators })
        ),
        settlements,
      }),
    ),
    (error) => absurd<ReadonlyArray<SubsumptionRuling>>(error),
  )

export interface Checkers {
  readonly releaseInBackground: Effect.Effect<Fiber.Fiber<void>, never, Scope.Scope>
  readonly handle: Option.Option<CheckerPoolHandle>
}

export const acquireCheckers = (basis: TestBasis): Effect.Effect<Checkers, never, StageServices | Scope.Scope> =>
  Effect.gen(function*() {
    const env = yield* RunEnvironment
    const checkers = yield* inOwnScope(
      checkerPoolsScoped({
        options: basis.options,
        loadedPlugins: basis.loadedPlugins,
        size: basis.concurrency.checkers,
        workingDirectory: env.basePath,
      }),
    )
    return {
      releaseInBackground: checkers.releaseInBackground,
      handle: Option.map(Option.fromNullishOr(checkers.resources), makeCheckerPoolHandle),
    }
  })

export interface ReuseAndPlanInput {
  readonly basis: TestBasis
  readonly checkerHandle: Option.Option<CheckerPoolHandle>
  readonly plannableMutants: readonly Mutant.Mutant[]
  readonly globalTestInputs: readonly string[]
  readonly observedModules: Readonly<Record<string, readonly string[]>> | undefined
}

export const reuseAndPlan = Effect.fnUntraced(function*(input: ReuseAndPlanInput) {
  const env = yield* RunEnvironment
  const basis = input.basis
  const reuse = yield* readIncrementalReuse({
    project: basis.project,
    currentMutants: input.plannableMutants,
    testCoverage: basis.testCoverage,
    basePath: env.basePath,
    force: basis.options.force,
    options: basis.options,
    globalTestInputs: input.globalTestInputs,
    observedModules: input.observedModules,
    originalFileOf: (file) => originalFileFor(basis.sandbox, file),
    programDigestOf: Option.match(input.checkerHandle, {
      onNone: () => Effect.as(Effect.void, undefined),
      onSome: (handle) => programDigestOf(handle, env.basePath),
    }),
  })
  const plan = yield* draftMutationTestPlan({
    mutants: reuse.mutants,
    testCoverage: basis.testCoverage,
    options: {
      coverageAnalysis: basis.options.coverageAnalysis,
      disableBail: basis.options.disableBail,
      timeoutMS: basis.options.timeoutMS,
      timeoutFactor: basis.options.timeoutFactor,
      ignoreStatic: basis.options.ignoreStatic,
    },
    timeOverheadMS: Duration.toMillis(basis.timeOverhead),
    priorKilledByByMutantId: reuse.priorKilledByByMutantId,
    sandbox: basis.sandbox,
    project: basis.project,
    rememberedCount: reuse.rememberedResults.length,
    reporterStage: basis.reporterStage,
  })
  return { reuse, plan }
})

const announceMutationTestPlan = Effect.fnUntraced(function*(basis: TestBasis, plan: MutationTestPlan) {
  yield* offerReporterEvent(
    basis.reporterStage,
    Reporter.MutationTestingPlanReady.make({
      total: plan.plannedTotal,
      plans: plan.plansForReporter.map((runPlan) => ({
        mutantId: runPlan.mutant.id,
        plan: runPlan.plan,
        netTime: runPlan.netTime,
        reloadEnvironment: runPlan.runOptions.reloadEnvironment,
      })),
    }),
  ).pipe(Effect.ignoreCause)
  yield* Queue.offer(
    yield* RunEvents,
    RunEvent.PlanKnown.make({
      total: plan.plansForReporter.length + plan.earlyResults.length + plan.heldSubsumed.length,
      shardPlan: null,
    }),
  )
})

export interface Settlement<Passed extends Mutant.MutantRunPlan, E> {
  readonly basis: TestBasis
  readonly checkers: Checkers
  readonly reuse: IncrementalReuse
  readonly plan: MutationTestPlan
  readonly checkedPlans: Stream.Stream<CheckedPlans<Passed>, StageError | CheckerCrash, PhaseClock>
  readonly checkReadmitted: (
    plans: readonly Mutant.RunPlan[],
  ) => Stream.Stream<CheckedPlans<Passed>, StageError | CheckerCrash, PhaseClock>
  readonly closureDigestsByMutantId: Record<string, string>
  readonly runPlanOf: (
    settling: PlanSettling,
  ) => (plan: Passed, checkMs: number) => Effect.Effect<Mutant.RunMutantResult, E>
}

export interface PlanSettling {
  readonly context: RunContext
  readonly checkpoint: CheckpointWriter
  readonly settleChecked: (reported: Mutant.RunMutantResult, checkMs: number) => Effect.Effect<Mutant.RunMutantResult>
}

export const settleMutants = Effect.fnUntraced(function*<Passed extends Mutant.MutantRunPlan, E>(
  settlement: Settlement<Passed, E>,
) {
  const { basis, reuse, plan } = settlement
  const env = yield* RunEnvironment
  const reporting = yield* MutationReporting
  const progressQueue = yield* RunEvents
  const rememberedResults = reuse.rememberedResults
  yield* Queue.offer(
    progressQueue,
    RunEvent.ReuseReported.make({
      reused: rememberedResults.length,
      ran: reuse.mutants.length,
      refused: yield* S.decodeEffect(RunEvent.ReuseRefusals)(reuse.refusalCounts).pipe(Effect.orDie),
    }),
  )
  yield* announceMutationTestPlan(basis, plan)
  const context: RunContext = {
    prev: basis,
    env,
    reporting,
    progressQueue,
    completedRef: yield* Ref.make(0),
    plannedTotal: plan.plannedTotal,
    plannedMutants: [...rememberedResults, ...reuse.mutants],
    rememberedMutantIds: rememberedResults.map((result) => result.id),
    pathService: yield* Path.Path,
    timeoutEvidence: yield* Ref.make<Readonly<Record<string, TimeoutEvidence>>>(reuse.timeoutEvidenceByMutantId),
    closureDigestsByMutantId: settlement.closureDigestsByMutantId,
    programDigest: reuse.programDigest,
  }
  const settledResults = [
    ...rememberedResults,
    ...plan.earlyResults.map((result) => withMeasuredCheckCost(result, 0)),
  ]
  yield* Effect.forEach(settledResults, (result) => announceSettledMutant(context, result), {
    concurrency: 1,
    discard: true,
  })
  const capacity = basis.concurrency.testRunners + basis.concurrency.checkers
  const runResults = yield* Effect.scoped(Effect.gen(function*() {
    const checkpoint = yield* makeCheckpointWriter(context, settledResults)
    const settleChecked = (reported: Mutant.RunMutantResult, checkMs: number) =>
      Effect.gen(function*() {
        const measured = withMeasuredCheckCost(reported, checkMs)
        yield* announceSettledMutant(context, measured)
        yield* checkpoint.record(measured)
        return measured
      })
    const runChecked = (checkedPlans: Stream.Stream<CheckedPlans<Passed>, StageError | CheckerCrash, PhaseClock>) =>
      runCheckedPlans(checkedPlans, {
        settleFailure: (mutantPlan, result, checkMs) =>
          Effect.flatMap(
            reporting.reportCheckFailure(toReportedMutant(mutantPlan.mutant), result),
            (reported) => settleChecked(reported, checkMs),
          ),
        settleIgnored: (mutantPlan, result) =>
          Effect.flatMap(
            reporting.reportIgnored(toReportedMutant(mutantPlan.mutant), result),
            (reported) => settleChecked(reported, 0),
          ),
        runPlan: settlement.runPlanOf({ context, checkpoint, settleChecked }),
        concurrency: capacity,
      }).pipe(
        Stream.runFold(
          (): Mutant.RunMutantResult[] => [],
          (acc, result) => {
            acc.push(result)
            return acc
          },
        ),
      )
    const checkedResults = yield* withPhaseSpan(
      SpanTaxonomy.Spans.mutationTestBatch,
      { total: plan.plannedTotal, testRunners: basis.concurrency.testRunners },
      () => runChecked(settlement.checkedPlans),
    )
    const rulings = subsumptionRulingsOf(
      plan,
      settlementsOf(rememberedResults, plan.earlyResults, checkedResults),
    )
    const [readmittedPlans, stillSubsumed] = Arr.separate(
      Arr.map(Arr.zip(plan.heldSubsumed, rulings), heldDispositionOf),
    )
    const stillSubsumedResults = yield* Effect.forEach(stillSubsumed, (result) => settleChecked(result, 0))
    const readmittedResults = yield* Boolean.match(Arr.isArrayEmpty(readmittedPlans), {
      onTrue: () => Effect.succeed<Mutant.RunMutantResult[]>([]),
      onFalse: () => runChecked(settlement.checkReadmitted(readmittedPlans)),
    })
    return [...checkedResults, ...stillSubsumedResults, ...readmittedResults]
  }))
  const checkerRelease = yield* settlement.checkers.releaseInBackground
  const allResults = inPlannedOrder({
    planned: context.plannedMutants,
    results: [...settledResults, ...runResults],
  })
  yield* Effect.forEach(
    mutantDetailEventsOf({ requested: requestedIdsOf(basis.options), results: allResults }),
    (detail) => Queue.offer(progressQueue, detail),
    { discard: true },
  )
  yield* Queue.offer(
    progressQueue,
    RunEvent.TceReported.make({
      equivalentToOriginal: countIgnoredByReason(allResults, TCE_EQUIVALENT_TO_ORIGINAL_REASON),
      duplicateAtSite: countIgnoredByReason(allResults, TCE_DUPLICATE_AT_SITE_REASON),
    }),
  )
  yield* phaseEntered('reporting')
  const outcomeResult = yield* reporting.reportAll(
    reportingInputOf({
      prev: basis,
      env,
      results: allResults,
      rememberedMutantIds: context.rememberedMutantIds,
      closureDigestsByMutantId: settlement.closureDigestsByMutantId,
      timeoutEvidenceByMutantId: yield* Ref.get(context.timeoutEvidence),
      programDigest: reuse.programDigest,
    }),
  )
  yield* Fiber.await(checkerRelease)
  const doneNow = yield* Clock.currentTimeMillis
  yield* Effect.logInfo(`Done in ${Duration.format(Duration.millis(doneNow - env.runStartedAt))}.`)
  return outcomeResult
})
