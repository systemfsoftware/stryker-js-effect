import { describe } from '@systemfsoftware/vitest'
import * as Result from 'effect/Result'
import * as S from 'effect/Schema'

import { DryRunExternalError, interpretVitestDryRun } from '../interpret-vitest-dry-run.workflow.js'
import { VitestDryRunCommand } from '../vitest-run-command.schema.js'

const commandWithExternalError = VitestDryRunCommand.make({
  projectRoot: '/project',
  tests: [],
  hasExternalError: true,
  externalErrorText: 'worker exited',
})

const outcomeOf = (command: VitestDryRunCommand) =>
  Result.match(interpretVitestDryRun(command), {
    onFailure: () => undefined,
    onSuccess: (outcome) => outcome,
  })

type DryRunOutcome = ReturnType<typeof outcomeOf>

const namesWorkerExit = (value: DryRunOutcome): boolean =>
  S.is(DryRunExternalError)(value) &&
  value.errorMessage === 'An error occurred outside of a test run: worker exited'

describe('interpretVitestDryRun', (it) => {
  it('Should_NameExternalError_When_NoTestFailed', function*({ expect }) {
    yield* expect(outcomeOf(commandWithExternalError)).toSatisfy(
      namesWorkerExit,
      'an external error naming the worker exit',
    )
  })
})
