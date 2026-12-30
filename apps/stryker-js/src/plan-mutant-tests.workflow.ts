import { Workflow } from '@systemfsoftware/effect-cell-types'
import type {
  CoverageAnalysis,
  GlobalFilter,
  List,
  MutantPlan,
  MutantPlanInput,
  PlanCommand,
  ResultStatus,
  TestInput,
  TestPlan,
} from '@systemfsoftware/stryker-js-mutant-core'
import { Mutant } from '@systemfsoftware/stryker-js-plugin-interface'
import type { Options, TestRunner } from '@systemfsoftware/stryker-js-plugin-interface'
import * as Boolean from 'effect/Boolean'
import * as Match from 'effect/Match'
import * as Option from 'effect/Option'
import * as Record from 'effect/Record'
import * as Result from 'effect/Result'
import * as S from 'effect/Schema'

import {
  arrayOf,
  listOf,
  type NumberTokens,
  numberTokensOf,
  textOf,
  type TextTokens,
  textTokensOf,
  tokenOfNumber,
  tokenOfText,
} from './core/bend-core.schema.js'
import { PlannedMutantRunOptions } from './MutantTestPlan.schema.js'
import { MutantTestPlanCommand } from './MutantTestPlanCommand.schema.js'
import { planMutantTestsCore, testIdOf } from './planning/plan-mutant-tests.schema.js'

const MutantPlanTypeId: unique symbol = Symbol.for('@systemfsoftware/stryker-js/MutantPlan')
type MutantPlanTypeId = typeof MutantPlanTypeId

export class PlannedRunMutant
  extends S.TaggedClass<PlannedRunMutant, { readonly brand: unique symbol }>()('PlannedRunMutant', {
    mutantId: Mutant.MutantId,
    netTime: S.Finite,
    runOptions: PlannedMutantRunOptions,
    static: S.optional(S.Boolean),
    coveredBy: S.String.pipe(S.Array, S.optional),
  })
{
  readonly [MutantPlanTypeId] = MutantPlanTypeId
}

export class PlannedEarlyResultMutant
  extends S.TaggedClass<PlannedEarlyResultMutant, { readonly brand: unique symbol }>()('PlannedEarlyResultMutant', {
    mutantId: Mutant.MutantId,
    status: Mutant.MutantStatusSchema,
    statusReason: S.optional(S.String),
    static: S.optional(S.Boolean),
    coveredBy: S.String.pipe(S.Array, S.optional),
  })
{
  readonly [MutantPlanTypeId] = MutantPlanTypeId
}

export class CoveredMutantHitCountMissing
  extends S.TaggedError<CoveredMutantHitCountMissing, { readonly brand: unique symbol }>()(
    'CoveredMutantHitCountMissing',
    { missingIds: S.Array(S.String) },
  )
{
  override get message(): string {
    return `Hit count missing for covered mutants: ${this.missingIds.join(', ')}`
  }
}

export class MutantTimeoutNotFinite
  extends S.TaggedError<MutantTimeoutNotFinite, { readonly brand: unique symbol }>()('MutantTimeoutNotFinite', {
    mutantId: Mutant.MutantId,
  })
{
  override get message(): string {
    return `Computed test timeout for mutant ${this.mutantId} is not finite`
  }
}

const firstDefined = <Value>(first: Value | undefined, second: Value | undefined) =>
  Option.getOrElse(Option.fromNullishOr(first), () => second)

const staticField = (isStatic: boolean | undefined) =>
  Option.match(Option.fromUndefinedOr(isStatic), {
    onNone: () => ({} as const),
    onSome: (present) => ({ static: present } as const),
  })

const coveredByField = (coveredBy: readonly string[] | undefined) =>
  Option.match(Option.fromUndefinedOr(coveredBy), {
    onNone: () => ({} as const),
    onSome: (present) => ({ coveredBy: [...present] } as const),
  })

const testFilterField = (testFilter: readonly string[] | undefined) =>
  Option.match(Option.fromUndefinedOr(testFilter), {
    onNone: () => ({} as const),
    onSome: (present) => ({ testFilter: [...present] } as const),
  })

const nonEmptyTestFilterOf = (tests: readonly string[] | undefined): readonly string[] | undefined =>
  Option.getOrUndefined(Option.filter(Option.fromUndefinedOr(tests), (present) => present.length > 0))

const staticCoverageCountOf = (staticCoverage: Record<string, number> | undefined, mutantId: string) =>
  Option.getOrElse(
    Option.flatMap(
      Option.fromNullishOr(staticCoverage),
      (countsByMutantId) => Record.get(countsByMutantId, mutantId),
    ),
    () => 0,
  )

const hasCoverageForPlan = (staticCoverage: Record<string, number> | undefined): boolean =>
  Option.isSome(Option.fromUndefinedOr(staticCoverage))

const mutantIsStatic = (command: MutantTestPlanCommand, mutantId: Mutant.MutantId) =>
  staticCoverageCountOf(command.staticCoverage, mutantId) > 0

const calculateTotalTimeForIds = (testIds: readonly string[], testTimeById: Record<string, number>) =>
  testIds.reduce(
    (netTime, testId) => netTime + Option.getOrElse(Record.get(testTimeById, testId), () => 0),
    0,
  )

const hitLimitForCount = (hitCount: number) => hitCount * 100

const hitLimitOf = (hitCount: Option.Option<number>) => Option.map(hitCount, hitLimitForCount)

const priorKillerTestIdsOf = (
  command: MutantTestPlanCommand,
  mutantId: Mutant.MutantId,
): readonly TestRunner.TestId[] =>
  Option.getOrElse(
    Option.map(
      Option.flatMap(
        Option.fromUndefinedOr(command.priorKilledByByMutantId),
        (byMutantId) => Record.get(byMutantId, mutantId),
      ),
      (killers) => killers.filter((killer) => Record.has(command.testTimeById, killer)),
    ),
    (): readonly TestRunner.TestId[] => [],
  )

const priorKillerFieldOf = (
  priorKillers: readonly TestRunner.TestId[],
): { readonly priorKillerTestIds?: readonly TestRunner.TestId[] } =>
  Boolean.match(priorKillers.length === 0, {
    onTrue: () => ({} as const),
    onFalse: () => ({ priorKillerTestIds: priorKillers } as const),
  })

const mutantActivationOf = (testFilter: readonly string[] | undefined) =>
  Option.match(Option.fromUndefinedOr(testFilter), {
    onNone: () => 'static' as const,
    onSome: () => 'runtime' as const,
  })

const coveredByOfMutant = (mutant: Mutant.Mutant) =>
  Option.getOrUndefined(Option.map(Option.fromUndefinedOr(mutant.coveredBy), (coveredBy) => [...coveredBy]))

const reloadEnvironmentOf = (testFilter: readonly string[] | undefined, isStatic: boolean | undefined) =>
  Option.match(Option.fromUndefinedOr(testFilter), {
    onNone: () => true,
    onSome: () =>
      Option.match(Option.fromUndefinedOr(isStatic), {
        onNone: () => true,
        onSome: (flag) => flag,
      }),
  })

const MUTANT_TIMEOUT_FLOOR_MS = 100

const flooredTimeoutOf = (timeout: number): number =>
  Boolean.match(timeout < MUTANT_TIMEOUT_FLOOR_MS, {
    onTrue: () => MUTANT_TIMEOUT_FLOOR_MS,
    onFalse: () => timeout,
  })

const mutantTimeoutOf = (command: MutantTestPlanCommand, netTime: number): number =>
  flooredTimeoutOf(command.options.timeoutFactor * netTime + command.options.timeoutMS + command.timeOverheadMS)

const toRunPlan = (
  mutant: Mutant.Mutant,
  command: MutantTestPlanCommand,
  netTime: number,
  testFilter: readonly string[] | undefined,
  isStatic: boolean | undefined,
  coveredBy: readonly string[] | undefined,
  priorKillers: readonly TestRunner.TestId[],
): Result.Result<PlannedRunMutant, MutantTimeoutNotFinite> => {
  const timeout = mutantTimeoutOf(command, netTime)
  return Boolean.match(Number.isFinite(timeout), {
    onTrue: () =>
      Result.succeed(PlannedRunMutant.make({
        mutantId: mutant.id,
        netTime,
        runOptions: {
          mutantActivation: mutantActivationOf(testFilter),
          timeout,
          sandboxFileName: Option.getOrElse(
            Record.get(command.sandboxFileByName, mutant.fileName),
            () => mutant.fileName,
          ),
          disableBail: command.options.disableBail,
          reloadEnvironment: reloadEnvironmentOf(testFilter, isStatic),
          ...testFilterField(testFilter),
          ...priorKillerFieldOf(priorKillers),
          ...Option.match(hitLimitOf(Record.get(command.hitsByMutantId, mutant.id)), {
            onNone: () => ({} as const),
            onSome: (hitLimit) => ({ hitLimit } as const),
          }),
        },
        ...staticField(isStatic),
        ...coveredByField(coveredBy),
      })),
    onFalse: () => Result.fail(MutantTimeoutNotFinite.make({ mutantId: mutant.id })),
  })
}

const toEarlyResultPlan = (
  mutant: Mutant.Mutant,
  isStatic: boolean | undefined,
  status: Mutant.MutantStatus,
  statusReason: string | undefined,
  coveredBy: readonly string[] | undefined,
) =>
  PlannedEarlyResultMutant.make({
    mutantId: mutant.id,
    status,
    ...Option.match(Option.fromUndefinedOr(firstDefined(statusReason, mutant.statusReason)), {
      onNone: () => ({} as const),
      onSome: (reason) => ({ statusReason: reason } as const),
    }),
    ...staticField(isStatic),
    ...coveredByField(coveredBy),
  })

const RULE_SEPARATOR = ': '

const IGNORED_STATIC_MUTANT_REASON = `ignore-static${RULE_SEPARATOR}Static mutant (and "ignoreStatic" was enabled)`

const timeOfTestOf = (command: MutantTestPlanCommand, testId: TestRunner.TestId): number =>
  Option.getOrElse(Record.get(command.testTimeById, testId), () => 0)

const coveringTestIdsOf = (command: MutantTestPlanCommand, mutantId: Mutant.MutantId) =>
  Option.getOrElse(Record.get(command.testsByMutantId, mutantId), (): readonly TestRunner.TestId[] => [])

const isClosedMutant = (mutant: Mutant.Mutant) => Option.isSome(Option.fromUndefinedOr(mutant.status))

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

const statusByCoreTag: Readonly<Record<ResultStatus['$'], Mutant.MutantStatus>> = {
  StatusPending: 'Pending',
  StatusKilled: 'Killed',
  StatusSurvived: 'Survived',
  StatusTimeout: 'Timeout',
  StatusNoCoverage: 'NoCoverage',
  StatusCompileError: 'CompileError',
  StatusRuntimeError: 'RuntimeError',
  StatusIgnored: 'Ignored',
}

const resultStatusCoreOf = (status: Mutant.MutantStatus | undefined): ResultStatus =>
  Option.match(Option.fromUndefinedOr(status), {
    onNone: () => ({ $: 'StatusPending' }),
    onSome: (present) => coreStatusByStatus[present],
  })

const statusOfCore = (status: ResultStatus): Mutant.MutantStatus => statusByCoreTag[status.$]

const coverageAnalysisByMode: Readonly<Record<Options.CoverageAnalysisModeType, CoverageAnalysis>> = {
  off: { $: 'AnalysisOff' },
  all: { $: 'AnalysisAll' },
  perTest: { $: 'AnalysisPerTest' },
}

interface PlanTokens {
  readonly mutants: TextTokens
  readonly tests: TextTokens
  readonly timeRanks: NumberTokens
}

const planTokensOf = (command: MutantTestPlanCommand): PlanTokens => ({
  mutants: textTokensOf(command.mutants.map((mutant) => mutant.id)),
  tests: textTokensOf([
    ...command.mutants.flatMap((mutant) => coveringTestIdsOf(command, mutant.id)),
    ...Option.getOrElse(Option.fromUndefinedOr(command.globalTestFilter), (): readonly string[] => []),
    ...command.mutants.flatMap((mutant) => priorKillerTestIdsOf(command, mutant.id)),
  ]),
  timeRanks: numberTokensOf([0, ...Object.values(command.testTimeById)]),
})

const testInputCoreOf = (
  command: MutantTestPlanCommand,
  tokens: PlanTokens,
  testId: TestRunner.TestId,
  position: number,
): TestInput => ({
  $: 'TestInput',
  id: tokenOfText(tokens.tests, testId),
  time_rank: tokenOfNumber(tokens.timeRanks, timeOfTestOf(command, testId)),
  position,
})

const coveringTestsCoreOf = (
  command: MutantTestPlanCommand,
  mutant: Mutant.Mutant,
  tokens: PlanTokens,
): List<TestInput> =>
  listOf(
    coveringTestIdsOf(command, mutant.id).map((testId, position) => testInputCoreOf(command, tokens, testId, position)),
  )

const priorKillersCoreOf = (
  command: MutantTestPlanCommand,
  mutant: Mutant.Mutant,
  tokens: PlanTokens,
): List<number> => listOf(priorKillerTestIdsOf(command, mutant.id).map((testId) => tokenOfText(tokens.tests, testId)))

const mutantPlanInputCoreOf = (
  command: MutantTestPlanCommand,
  mutant: Mutant.Mutant,
  tokens: PlanTokens,
): MutantPlanInput => ({
  $: 'MutantPlanInput',
  id: tokenOfText(tokens.mutants, mutant.id),
  closed: isClosedMutant(mutant),
  status: resultStatusCoreOf(mutant.status),
  static: mutantIsStatic(command, mutant.id),
  covering_tests: coveringTestsCoreOf(command, mutant, tokens),
  prior_killers: priorKillersCoreOf(command, mutant, tokens),
  has_hit_count: Option.isSome(Record.get(command.hitsByMutantId, mutant.id)),
})

const planCommandCoreOf = (command: MutantTestPlanCommand, tokens: PlanTokens): PlanCommand => ({
  $: 'PlanCommand',
  mutants: listOf(command.mutants.map((mutant) => mutantPlanInputCoreOf(command, mutant, tokens))),
  coverage_analysis: coverageAnalysisByMode[command.options.coverageAnalysis],
  ignore_static: command.options.ignoreStatic,
  static_coverage_present: hasCoverageForPlan(command.staticCoverage),
  global_filter: Option.match(Option.fromUndefinedOr(nonEmptyTestFilterOf(command.globalTestFilter)), {
    onNone: (): GlobalFilter => ({ $: 'NoFilter' }),
    onSome: (tests): GlobalFilter => ({
      $: 'HasFilter',
      tests: listOf(tests.map((testId) => tokenOfText(tokens.tests, testId))),
    }),
  }),
})

const filterTestsOf = (
  filter: TestPlan,
  tokens: PlanTokens,
): readonly string[] | undefined => {
  if (filter.$ === 'PlanNoFilter') {
    return undefined
  }
  return arrayOf(filter.tests).map((token) => textOf(tokens.tests, token))
}

const NO_COVERAGE_NET_TIME_MS = 0

const plannedOfDecision = (
  decision: MutantPlan,
  command: MutantTestPlanCommand,
  tokens: PlanTokens,
  mutantsById: Readonly<Record<string, Mutant.Mutant>>,
): Result.Result<PlannedEarlyResultMutant | PlannedRunMutant, MutantTimeoutNotFinite> => {
  const mutantId = textOf(tokens.mutants, decision.mutant)
  const mutant = Option.getOrThrowWith(
    Option.fromNullishOr(mutantsById[mutantId]),
    () => new Error(`planner returned an unknown mutant id: ${mutantId}`),
  )
  return Match.value(decision).pipe(
    Match.discriminatorsExhaustive('$')({
      PlanEarly: (early) => {
        const status = statusOfCore(early.status)
        return Boolean.match(early.kind.$ === 'EarlyIgnoreStatic', {
          onTrue: () =>
            Result.succeed(
              toEarlyResultPlan(mutant, mutantIsStatic(command, mutant.id), status, IGNORED_STATIC_MUTANT_REASON, []),
            ),
          onFalse: () =>
            Result.succeed(
              toEarlyResultPlan(
                mutant,
                mutantIsStatic(command, mutant.id),
                status,
                mutant.statusReason,
                coveredByOfMutant(mutant),
              ),
            ),
        })
      },
      PlanRun: (run) => {
        const hasStaticMap = hasCoverageForPlan(command.staticCoverage)
        const isStatic = Boolean.match(run.kind.$ === 'RunWholeSuite', {
          onTrue: () =>
            Boolean.match(hasStaticMap, {
              onTrue: () => mutantIsStatic(command, mutant.id),
              onFalse: () => undefined,
            }),
          onFalse: () => mutantIsStatic(command, mutant.id),
        })
        const coveredBy = Boolean.match(
          Boolean.and(run.kind.$ === 'RunWholeSuite', Boolean.not(hasStaticMap)),
          {
            onTrue: () => undefined,
            onFalse: () => [...coveringTestIdsOf(command, mutant.id)],
          },
        )
        const netTime = Boolean.match(run.kind.$ === 'RunCoveringTests', {
          onTrue: () => calculateTotalTimeForIds(coveringTestIdsOf(command, mutant.id), command.testTimeById),
          onFalse: () =>
            Boolean.match(run.kind.$ === 'RunNoCoverage', {
              onTrue: () => NO_COVERAGE_NET_TIME_MS,
              onFalse: () => command.timeSpentAllTests,
            }),
        })
        const priorKillers = arrayOf(run.prior_killers).map((token) => testIdOf(textOf(tokens.tests, token)))
        return toRunPlan(
          mutant,
          command,
          netTime,
          filterTestsOf(run.filter, tokens),
          isStatic,
          coveredBy,
          priorKillers,
        )
      },
    }),
  )
}

const decide = (
  command: MutantTestPlanCommand,
): Result.Result<
  ReadonlyArray<PlannedEarlyResultMutant | PlannedRunMutant>,
  CoveredMutantHitCountMissing | MutantTimeoutNotFinite
> => {
  const tokens = planTokensOf(command)
  const outcome = planMutantTestsCore(planCommandCoreOf(command, tokens))
  return Match.value(outcome).pipe(
    Match.discriminatorsExhaustive('$')({
      PlanRefusedHitCounts: (refused) =>
        Result.fail(
          CoveredMutantHitCountMissing.make({
            missingIds: arrayOf(refused.mutants).map((token) => textOf(tokens.mutants, token)),
          }),
        ),
      PlanAccepted: (accepted) => {
        const mutantsById = Record.fromEntries(
          command.mutants.map((mutant) => [mutant.id, mutant] as const),
        )
        return arrayOf(accepted.decisions).reduce<
          Result.Result<ReadonlyArray<PlannedEarlyResultMutant | PlannedRunMutant>, MutantTimeoutNotFinite>
        >(
          (planned, decision) =>
            Result.flatMap(
              planned,
              (soFar) =>
                Result.map(plannedOfDecision(decision, command, tokens, mutantsById), (next) => [...soFar, next]),
            ),
          Result.succeed([]),
        )
      },
    }),
  )
}
export const planMutantTests = Workflow.make({
  command: MutantTestPlanCommand,
  decision: S.Array(S.Union([PlannedRunMutant, PlannedEarlyResultMutant])),
  error: S.Union([CoveredMutantHitCountMissing, MutantTimeoutNotFinite]),
  decide,
})
