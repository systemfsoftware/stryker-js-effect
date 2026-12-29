import { Mutant, TestRunner } from '@systemfsoftware/stryker-js-plugin-interface'
import { describe } from '@systemfsoftware/vitest'
import * as Result from 'effect/Result'
import * as S from 'effect/Schema'

import {
  interpretVitestMutantRun,
  MutantDryError,
  MutantKilled,
  MutantSurvived,
  MutantTimeout,
} from '../interpret-vitest-mutant-run.workflow.js'
import { VitestMutantRunCommand } from '../vitest-run-command.schema.js'

const ACTIVE_MUTANT_ID = Mutant.MutantId.make('0000000000000000')
const OTHER_MUTANT_ID = Mutant.MutantId.make('0000000000000001')

const testResult = (
  id: string,
  status: 'failed' | 'skipped' | 'success',
  failureMessage = 'boom',
): TestRunner.TestResult =>
  status === 'failed'
    ? {
      id: TestRunner.TestId.make(id),
      name: id,
      timeSpentMs: 1,
      status,
      failureMessage,
    }
    : {
      id: TestRunner.TestId.make(id),
      name: id,
      timeSpentMs: 1,
      status,
    }

const commandOf = (overrides: {
  readonly tests?: readonly TestRunner.TestResult[]
  readonly hasExternalError?: boolean
  readonly externalErrorText?: string
  readonly hitCount?: number
  readonly hitLimit?: number
  readonly reportAllKillers?: boolean
  readonly activeMutantId?: Mutant.MutantId
  readonly activeMutantFileName?: string
  readonly timeoutTrapFile?: string
  readonly timeoutTrapMutantId?: Mutant.MutantId
}): VitestMutantRunCommand =>
  VitestMutantRunCommand.make({
    tests: overrides.tests ?? [],
    hasExternalError: overrides.hasExternalError ?? false,
    externalErrorText: overrides.externalErrorText ?? '',
    hitCount: overrides.hitCount ?? 0,
    hitLimit: overrides.hitLimit ?? 0,
    reportAllKillers: overrides.reportAllKillers ?? false,
    activeMutantId: overrides.activeMutantId ?? ACTIVE_MUTANT_ID,
    activeMutantFileName: Mutant.CanonicalFileName.make(overrides.activeMutantFileName ?? 'tests/a.ts'),
    timeoutTrapFile: overrides.timeoutTrapFile,
    timeoutTrapMutantId: overrides.timeoutTrapMutantId,
  })

const outcomeOf = (command: VitestMutantRunCommand) =>
  Result.match(interpretVitestMutantRun(command), {
    onFailure: () => undefined,
    onSuccess: (outcome) => outcome,
  })

type MutantRunOutcome = ReturnType<typeof outcomeOf>

const isTimeoutWithHitLimitReason = (value: MutantRunOutcome): boolean =>
  S.is(MutantTimeout)(value) &&
  value.tests.length === 0 &&
  value.reason === 'Hit limit reached (1/0)' &&
  value.reason.startsWith(TestRunner.HitLimitReasonPrefix.literal)

const isTimeoutWithEmptyTests = (value: MutantRunOutcome): boolean =>
  S.is(MutantTimeout)(value) && value.tests.length === 0

const isKillWithoutTimeout = (value: MutantRunOutcome): boolean =>
  S.is(MutantKilled)(value) && !S.is(MutantTimeout)(value) && value.tests.length === 0

const isNotTimeout = (value: MutantRunOutcome): boolean => !S.is(MutantTimeout)(value)

const isKillWithEmptyTests = (value: MutantRunOutcome): boolean => S.is(MutantKilled)(value) && value.tests.length === 0

const isKillNamingFailedTest = (failed: TestRunner.TestResult) => (value: MutantRunOutcome): boolean =>
  S.is(MutantKilled)(value) &&
  value.killerIds?.includes(failed.id) === true &&
  value.failureMessage === 'boom'

const isSurvivor = (value: MutantRunOutcome): boolean => S.is(MutantSurvived)(value)

const isDryErrorNamingWorkerExit = (value: MutantRunOutcome): boolean =>
  S.is(MutantDryError)(value) &&
  value.errorMessage === 'An error occurred outside of a test run: worker exited'

const isSurvivorReportingOnly = (executed: TestRunner.TestResult) => (value: MutantRunOutcome): boolean =>
  S.is(MutantSurvived)(value) &&
  value.executedTests.length === 1 &&
  value.executedTests.every((test) => test.id === executed.id && test.timeSpentMs === executed.timeSpentMs)

describe('interpretVitestMutantRun', (it) => {
  it('Should_TimeoutWithHitLimitReason_When_HitLimitReachedOnNamedTrap', function*({ expect }) {
    const command = commandOf({
      hitCount: 1,
      hitLimit: 0,
      timeoutTrapMutantId: ACTIVE_MUTANT_ID,
    })
    yield* expect(outcomeOf(command)).toSatisfy(
      isTimeoutWithHitLimitReason,
      'a timeout carrying the hit limit reason',
    )
  })

  it('Should_TimeoutWithEmptyTests_When_HitLimitReachedOnTrapFile', function*({ expect }) {
    const command = commandOf({
      hitCount: 1,
      hitLimit: 0,
      activeMutantFileName: 'tests/a.ts',
      timeoutTrapFile: 'a.ts',
    })
    yield* expect(outcomeOf(command)).toSatisfy(
      isTimeoutWithEmptyTests,
      'a timeout with no recorded tests',
    )
  })

  it('Should_KillWithoutTimeout_When_HitLimitReachedOnOtherMutant', function*({ expect }) {
    const command = commandOf({
      hitCount: 1,
      hitLimit: 0,
      activeMutantId: ACTIVE_MUTANT_ID,
      activeMutantFileName: 'tests/a.ts',
      timeoutTrapFile: 'b.ts',
      timeoutTrapMutantId: OTHER_MUTANT_ID,
    })
    yield* expect(outcomeOf(command)).toSatisfy(
      isKillWithoutTimeout,
      'a kill with no timeout and no recorded tests',
    )
  })

  it('Should_NotTimeout_When_HitCountIsAtBound', function*({ expect }) {
    const command = commandOf({
      hitCount: 0,
      hitLimit: 0,
      timeoutTrapMutantId: ACTIVE_MUTANT_ID,
    })
    yield* expect(outcomeOf(command)).toSatisfy(isNotTimeout, 'an outcome that is not a timeout')
  })

  it('Should_KillWithEmptyTests_When_FailedTestAndHitBoundOnOtherMutant', function*({ expect }) {
    const command = commandOf({
      tests: [testResult('t1', 'failed')],
      hitCount: 1,
      hitLimit: 0,
      activeMutantId: ACTIVE_MUTANT_ID,
      activeMutantFileName: 'tests/a.ts',
      timeoutTrapFile: 'b.ts',
      timeoutTrapMutantId: OTHER_MUTANT_ID,
    })
    yield* expect(outcomeOf(command)).toSatisfy(isKillWithEmptyTests, 'a kill with no recorded tests')
  })

  it('Should_KillNamingTheFailedTest_When_OneTestFailed', function*({ expect }) {
    const failed = testResult('t1', 'failed', 'boom')
    const command = commandOf({ tests: [failed], hasExternalError: false })
    yield* expect(outcomeOf(command)).toSatisfy(
      isKillNamingFailedTest(failed),
      'a kill naming the failed test and its failure message',
    )
  })

  it('Should_Survive_When_NoTestFailed', function*({ expect }) {
    const command = commandOf({
      tests: [testResult('t1', 'success')],
      hasExternalError: false,
    })
    yield* expect(outcomeOf(command)).toSatisfy(isSurvivor, 'a survivor')
  })

  it('Should_NameExternalError_When_NoTestFailedAndExternalErrorIsSet', function*({ expect }) {
    const command = commandOf({
      tests: [],
      hasExternalError: true,
      externalErrorText: 'worker exited',
    })
    yield* expect(outcomeOf(command)).toSatisfy(
      isDryErrorNamingWorkerExit,
      'a dry-run error naming the worker exit',
    )
  })

  it('Should_ReportOnlyExecutedTests_When_ScoredOutcomeRuns', function*({ expect }) {
    const executed = testResult('t1', 'success')
    const skipped = testResult('t2', 'skipped')
    const command = commandOf({
      tests: [executed, skipped],
      hasExternalError: false,
    })
    yield* expect(outcomeOf(command)).toSatisfy(
      isSurvivorReportingOnly(executed),
      'a survivor reporting only the executed test',
    )
  })
})
