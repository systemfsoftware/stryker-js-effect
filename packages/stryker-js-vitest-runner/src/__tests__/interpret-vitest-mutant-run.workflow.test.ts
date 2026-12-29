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

describe('interpretVitestMutantRun', (it) => {
  it('Should_TimeoutWithHitLimitReason_When_HitLimitReachedOnNamedTrap', function*({ expect }) {
    const command = commandOf({
      hitCount: 1,
      hitLimit: 0,
      timeoutTrapMutantId: ACTIVE_MUTANT_ID,
    })
    const outcome = outcomeOf(command)
    yield* expect(outcome).toSatisfy(S.is(MutantTimeout), 'a timeout')
    if (S.is(MutantTimeout)(outcome)) {
      yield* expect(outcome.tests).toEqual([])
      yield* expect(outcome.reason).toEqual('Hit limit reached (1/0)')
      yield* expect(outcome.reason).toSatisfy(
        (reason) => reason?.startsWith(TestRunner.HitLimitReasonPrefix.literal) === true,
        'a reason starting with the hit limit prefix',
      )
    }
  })

  it('Should_TimeoutWithEmptyTests_When_HitLimitReachedOnTrapFile', function*({ expect }) {
    const command = commandOf({
      hitCount: 1,
      hitLimit: 0,
      activeMutantFileName: 'tests/a.ts',
      timeoutTrapFile: 'a.ts',
    })
    const outcome = outcomeOf(command)
    yield* expect(outcome).toSatisfy(S.is(MutantTimeout), 'a timeout')
    if (S.is(MutantTimeout)(outcome)) yield* expect(outcome.tests).toEqual([])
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
    const outcome = outcomeOf(command)
    yield* expect(outcome).toSatisfy(S.is(MutantKilled), 'a kill')
    yield* expect(outcome).toSatisfy((value) => !S.is(MutantTimeout)(value), 'not a timeout')
    if (S.is(MutantKilled)(outcome)) yield* expect(outcome.tests).toEqual([])
  })

  it('Should_NotTimeout_When_HitCountIsAtBound', function*({ expect }) {
    const command = commandOf({
      hitCount: 0,
      hitLimit: 0,
      timeoutTrapMutantId: ACTIVE_MUTANT_ID,
    })
    yield* expect(outcomeOf(command)).toSatisfy((value) => !S.is(MutantTimeout)(value), 'not a timeout')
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
    const outcome = outcomeOf(command)
    yield* expect(outcome).toSatisfy(S.is(MutantKilled), 'a kill')
    if (S.is(MutantKilled)(outcome)) yield* expect(outcome.tests).toEqual([])
  })

  it('Should_KillNamingTheFailedTest_When_OneTestFailed', function*({ expect }) {
    const failed = testResult('t1', 'failed', 'boom')
    const command = commandOf({ tests: [failed], hasExternalError: false })
    const outcome = outcomeOf(command)
    yield* expect(outcome).toSatisfy(S.is(MutantKilled), 'a kill')
    if (S.is(MutantKilled)(outcome)) {
      yield* expect(outcome.killerIds).toSatisfy(
        (ids) => ids?.includes(failed.id) === true,
        'the failed test id among the killer ids',
      )
      yield* expect(outcome.failureMessage).toEqual('boom')
    }
  })

  it('Should_Survive_When_NoTestFailed', function*({ expect }) {
    const command = commandOf({
      tests: [testResult('t1', 'success')],
      hasExternalError: false,
    })
    yield* expect(outcomeOf(command)).toSatisfy(S.is(MutantSurvived), 'a survivor')
  })

  it('Should_NameExternalError_When_NoTestFailedAndExternalErrorIsSet', function*({ expect }) {
    const command = commandOf({
      tests: [],
      hasExternalError: true,
      externalErrorText: 'worker exited',
    })
    const outcome = outcomeOf(command)
    yield* expect(outcome).toSatisfy(S.is(MutantDryError), 'a dry-run error')
    if (S.is(MutantDryError)(outcome)) {
      yield* expect(outcome.errorMessage).toEqual('An error occurred outside of a test run: worker exited')
    }
  })

  it('Should_ReportOnlyExecutedTests_When_ScoredOutcomeRuns', function*({ expect }) {
    const executed = testResult('t1', 'success')
    const skipped = testResult('t2', 'skipped')
    const command = commandOf({
      tests: [executed, skipped],
      hasExternalError: false,
    })
    const outcome = outcomeOf(command)
    yield* expect(outcome).toSatisfy(S.is(MutantSurvived), 'a survivor')
    if (S.is(MutantSurvived)(outcome)) {
      yield* expect(outcome.executedTests).toEqual([
        { id: executed.id, timeSpentMs: executed.timeSpentMs },
      ])
    }
  })
})
