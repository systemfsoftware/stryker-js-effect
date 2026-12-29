import { TestRunner } from '@systemfsoftware/stryker-js-plugin-interface'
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

const hitLimitReached = (command: VitestMutantRunCommand): boolean =>
  command.hitCount !== undefined && command.hitLimit !== undefined && command.hitCount > command.hitLimit

const mutantTrapMatches = (command: VitestMutantRunCommand): boolean =>
  command.timeoutTrapMutantId === command.activeMutantId

const fileTrapMatches = (command: VitestMutantRunCommand): boolean => {
  const trapFile = command.timeoutTrapFile
  if (trapFile === undefined || trapFile.length === 0) return false
  const normalizedFile = command.activeMutantFileName.replaceAll('\\', '/')
  const needle = trapFile.replaceAll('\\', '/')
  return normalizedFile === needle || normalizedFile.endsWith(`/${needle}`)
}

const failedTestsOf = (command: VitestMutantRunCommand) => command.tests.filter((test) => test.status === 'failed')

describe('interpretVitestMutantRun', (it) => {
  it.prop(
    '→h_HitLimitOnNamedTrap_=Timeout',
    {
      of: [VitestMutantRunCommand],
      subject: interpretVitestMutantRun,
      cover: { noHitLimit: [(command) => !hitLimitReached(command), 0.05] },
    },
    (subject, [command]) => {
      const count = command.hitCount
      const limit = command.hitLimit
      if (
        count === undefined ||
        limit === undefined ||
        count <= limit ||
        !mutantTrapMatches(command)
      ) {
        return true
      }
      const expectedReason = Result.getOrElse(
        S.encodeResult(TestRunner.HitLimitReason)({ count, limit }),
        () => '',
      )
      return Result.match(subject(command), {
        onFailure: () => false,
        onSuccess: (outcome) =>
          S.is(MutantTimeout)(outcome) &&
          outcome.tests.length === 0 &&
          outcome.reason === expectedReason &&
          outcome.reason.startsWith(TestRunner.HitLimitReasonPrefix.literal),
      })
    },
  )

  it.prop(
    '→h_HitLimitOnTrapFile_=Timeout',
    {
      of: [VitestMutantRunCommand],
      subject: interpretVitestMutantRun,
      cover: { noHitLimit: [(command) => !hitLimitReached(command), 0.05] },
    },
    (subject, [command]) => {
      if (!hitLimitReached(command) || !fileTrapMatches(command)) return true
      return Result.match(subject(command), {
        onFailure: () => false,
        onSuccess: (outcome) => S.is(MutantTimeout)(outcome) && outcome.tests.length === 0,
      })
    },
  )

  it.prop(
    '→h_HitLimitOnOtherMutant_=Killed',
    {
      of: [VitestMutantRunCommand],
      subject: interpretVitestMutantRun,
      cover: { noHitLimit: [(command) => !hitLimitReached(command), 0.05] },
    },
    (subject, [command]) => {
      if (!hitLimitReached(command) || mutantTrapMatches(command) || fileTrapMatches(command)) return true
      return Result.match(subject(command), {
        onFailure: () => false,
        onSuccess: (outcome) =>
          S.is(MutantKilled)(outcome) && !S.is(MutantTimeout)(outcome) && outcome.tests.length === 0,
      })
    },
  )

  it.prop(
    '→h_HitCountAtBound_≠Timeout',
    {
      of: [VitestMutantRunCommand],
      subject: interpretVitestMutantRun,
      cover: { noHitLimit: [(command) => !hitLimitReached(command), 0.05] },
    },
    (subject, [command]) => {
      const count = command.hitCount
      const limit = command.hitLimit
      if (count === undefined || limit === undefined || count !== limit) return true
      return Result.match(subject(command), {
        onFailure: () => false,
        onSuccess: (outcome) => !S.is(MutantTimeout)(outcome),
      })
    },
  )

  it.prop(
    '→f_FailedTestPlusHitBound_=Killed',
    {
      of: [VitestMutantRunCommand],
      subject: interpretVitestMutantRun,
      cover: { noHitLimit: [(command) => !hitLimitReached(command), 0.05] },
    },
    (subject, [command]) => {
      if (
        !hitLimitReached(command) ||
        mutantTrapMatches(command) ||
        fileTrapMatches(command) ||
        failedTestsOf(command).length === 0
      ) {
        return true
      }
      return Result.match(subject(command), {
        onFailure: () => false,
        onSuccess: (outcome) => S.is(MutantKilled)(outcome) && outcome.tests.length === 0,
      })
    },
  )

  it.prop(
    '∀t_TestResult_≡KilledIffFailed',
    {
      of: [VitestMutantRunCommand],
      subject: interpretVitestMutantRun,
      cover: { noFailedTest: [(command) => !failedTestsOf(command).some((test) => test.status === 'failed'), 0.05] },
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
      cover: { noFailedTest: [(command) => !failedTestsOf(command).some((test) => test.status === 'failed'), 0.05] },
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
      cover: { noFailedTest: [(command) => !failedTestsOf(command).some((test) => test.status === 'failed'), 0.05] },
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
