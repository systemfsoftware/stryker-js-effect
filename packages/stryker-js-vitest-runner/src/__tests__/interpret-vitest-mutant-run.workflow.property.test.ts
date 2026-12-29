import { describe } from '@systemfsoftware/vitest'
import * as Result from 'effect/Result'
import * as S from 'effect/Schema'

import {
  interpretVitestMutantRun,
  MutantDryError,
  MutantKilled,
  MutantSurvived,
} from '../interpret-vitest-mutant-run.workflow.js'
import { VitestMutantRunCommand } from '../vitest-run-command.schema.js'

const hitLimitReached = (command: VitestMutantRunCommand): boolean =>
  command.hitCount !== undefined && command.hitLimit !== undefined && command.hitCount > command.hitLimit

const failedTestsOf = (command: VitestMutantRunCommand) => command.tests.filter((test) => test.status === 'failed')

describe('interpretVitestMutantRun', (it) => {
  it.prop(
    '∀t_TestResult_≡KilledIffFailed',
    {
      of: [VitestMutantRunCommand],
      subject: interpretVitestMutantRun,
      cover: { failedTest: [(command) => !hitLimitReached(command) && failedTestsOf(command).length > 0, 0.05] },
    },
    (subject, [command]) => {
      if (hitLimitReached(command)) return true
      return Result.match(subject(command), {
        onFailure: () => false,
        onSuccess: (outcome) => {
          const failed = failedTestsOf(command)
          if (failed.length > 0) {
            const first = failed[0]
            return S.is(MutantKilled)(outcome) &&
              outcome.failureMessage === first.failureMessage &&
              (command.reportAllKillers
                ? failed.every((test) => outcome.killerIds?.includes(test.id) === true)
                : outcome.killerIds?.includes(first.id) === true)
          }
          if (command.hasExternalError) return S.is(MutantDryError)(outcome)
          return S.is(MutantSurvived)(outcome)
        },
      })
    },
  )

  it.prop(
    '∀c_MutantRunCommand_≡DryErrorNamesTheExternalError',
    {
      of: [VitestMutantRunCommand],
      subject: interpretVitestMutantRun,
      cover: {
        externalErrorWithoutFailedTest: [
          (command) => !hitLimitReached(command) && command.hasExternalError && failedTestsOf(command).length === 0,
          0.05,
        ],
      },
    },
    (subject, [command]) => {
      if (hitLimitReached(command)) return true
      return Result.match(subject(command), {
        onFailure: () => false,
        onSuccess: (outcome) => {
          const failed = failedTestsOf(command)
          if (failed.length > 0 || !command.hasExternalError) return !S.is(MutantDryError)(outcome)
          return S.is(MutantDryError)(outcome) &&
            outcome.errorMessage === `An error occurred outside of a test run: ${command.externalErrorText}`
        },
      })
    },
  )

  it.prop(
    '∀c_MutantRunCommand_≡ScorableOutcomesReportEveryExecutedTest',
    {
      of: [VitestMutantRunCommand],
      subject: interpretVitestMutantRun,
      cover: {
        executedTest: [
          (command) => !hitLimitReached(command) && command.tests.some((test) => test.status !== 'skipped'),
          0.05,
        ],
      },
    },
    (subject, [command]) => {
      if (hitLimitReached(command)) return true
      return Result.match(subject(command), {
        onFailure: () => false,
        onSuccess: (outcome) => {
          const failed = failedTestsOf(command)
          if (failed.length === 0 && command.hasExternalError) {
            return !S.is(MutantKilled)(outcome) && !S.is(MutantSurvived)(outcome)
          }
          const ran = command.tests.filter((test) => test.status !== 'skipped')
          return (S.is(MutantKilled)(outcome) || S.is(MutantSurvived)(outcome)) &&
            outcome.executedTests.length === ran.length &&
            outcome.executedTests.every((executed, index) => {
              const expected = ran.at(index)
              return expected !== undefined &&
                executed.id === expected.id &&
                executed.timeSpentMs === expected.timeSpentMs
            })
        },
      })
    },
  )
})
