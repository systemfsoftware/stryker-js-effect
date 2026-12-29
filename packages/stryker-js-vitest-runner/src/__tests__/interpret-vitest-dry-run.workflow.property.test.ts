import { describe } from '@systemfsoftware/vitest'
import * as Result from 'effect/Result'
import * as S from 'effect/Schema'

import { DryRunExternalError, interpretVitestDryRun } from '../interpret-vitest-dry-run.workflow.js'
import { VitestDryRunCommand } from '../vitest-run-command.schema.js'

const externalErrorWithoutFailedTest = (command: VitestDryRunCommand): boolean =>
  command.hasExternalError && !command.tests.some((test) => test.status === 'failed')

describe('interpretVitestDryRun', (it) => {
  it.prop(
    '∀c_DryRunCommand_≡ErrorIffExternalErrorWithoutFailure',
    {
      of: [VitestDryRunCommand],
      subject: interpretVitestDryRun,
      cover: { externalErrorWithoutFailedTest: [(command) => externalErrorWithoutFailedTest(command), 0.05] },
    },
    (subject, [command]) => {
      const failed = command.tests.some((test) => test.status === 'failed')
      return Result.match(subject(command), {
        onFailure: () => false,
        onSuccess: (outcome) => S.is(DryRunExternalError)(outcome) === (!failed && command.hasExternalError),
      })
    },
  )

  it.prop(
    '∀c_DryRunCommand_≡ErrorMessageNamesTheExternalError',
    {
      of: [VitestDryRunCommand],
      subject: interpretVitestDryRun,
      cover: { externalErrorWithoutFailedTest: [(command) => externalErrorWithoutFailedTest(command), 0.05] },
    },
    (subject, [command]) => {
      const failed = command.tests.some((test) => test.status === 'failed')
      return Result.match(subject(command), {
        onFailure: () => false,
        onSuccess: (outcome) =>
          failed || !command.hasExternalError
            ? !S.is(DryRunExternalError)(outcome)
            : S.is(DryRunExternalError)(outcome) &&
              outcome.errorMessage === `An error occurred outside of a test run: ${command.externalErrorText}`,
      })
    },
  )
})
