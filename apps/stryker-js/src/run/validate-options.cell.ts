import { Sandwich } from '@systemfsoftware/effect-cell-types'
import { SpanTaxonomy } from '@systemfsoftware/stryker-js-cli-contract'
import * as Effect from 'effect/Effect'

import { ConfigError } from '../ConfigError.schema.js'
import { describedConfigErrorOf } from './config-error-text.js'
import { validateOptionsAdmission, ValidateOptionsCommand } from './validate-options-admission.workflow.js'

const readValidateOptions = (command: ValidateOptionsCommand) => Effect.succeed(command)

export const validateOptionsCell = Sandwich.named(SpanTaxonomy.Spans.validateOptions.name)(readValidateOptions)
  .decide(validateOptionsAdmission)
  .write({
    OptionsValidated: ({ options, warnings }) =>
      Effect.forEach(warnings, (warning) => Effect.logWarning(warning), { discard: true }).pipe(Effect.as(options)),
    OptionsRefused: ({ errors, warnings }) =>
      Effect.forEach(warnings, (warning) => Effect.logWarning(warning), { discard: true }).pipe(
        Effect.flatMap(() => Effect.forEach(errors, (error) => Effect.logError(error), { discard: true })),
        Effect.flatMap(() => Effect.fail(ConfigError.make({ message: describedConfigErrorOf({ errors }).text }))),
      ),
    OptionsUndecodable: ({ message, warnings }) => {
      const described = describedConfigErrorOf({ message })
      return Effect.forEach(warnings, (warning) => Effect.logWarning(warning), { discard: true }).pipe(
        Effect.flatMap(() => Effect.forEach(described.errors, (error) => Effect.logError(error), { discard: true })),
        Effect.flatMap(() => Effect.fail(ConfigError.make({ message: described.text }))),
      )
    },
    CommandRejected: ({ issue }) => Effect.fail(ConfigError.make({ message: issue })),
  })
