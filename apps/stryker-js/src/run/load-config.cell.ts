import { Sandwich } from '@systemfsoftware/effect-cell-types'
import { Options } from '@systemfsoftware/stryker-js-plugin-interface'
import * as Effect from 'effect/Effect'

import { SpanTaxonomy } from '@systemfsoftware/stryker-js-cli-contract'
import { describedConfigErrorOf } from '../modules/configuration.js'
import { resolveConfig } from '../modules/configuration.js'
import type { StageInput } from '../modules/files.js'
import { emitPreparePhaseEntered, failConfigWith, readLoadConfig, resolveOptionPaths } from './load-config.js'
import { RunEnvironment } from './RunEnvironment.service.js'

export type { ConfigDocumentReadError as ConfigReadError } from '../modules/configuration.js'
export type { ValidationSchemaDocument } from '../modules/configuration.js'
export type { ConfigInvocation, LoadedConfig } from './load-config.js'

const readRunConfig = Effect.fn(SpanTaxonomy.Spans.configReadRun.name)(function*(
  input: StageInput & { readonly cliOptions: Options.PartialStrykerOptions },
) {
  const env = yield* RunEnvironment
  const raw = yield* readLoadConfig({
    cliOptions: input.cliOptions,
    invocation: { command: 'run', mode: env.resolvedMode.mode, basePath: env.basePath },
  }).pipe(Effect.tapCause(() => emitPreparePhaseEntered))
  return {
    ...raw,
    targetMutatePatterns: input.targetMutatePatterns,
    plannedDiff: input.plannedDiff,
    plannedMutantsFile: input.plannedMutantsFile,
    basePath: env.basePath,
  }
})

export const loadConfigCell = Sandwich.named(SpanTaxonomy.Spans.loadConfig.name)(readRunConfig)
  .decide(resolveConfig)
  .write({
    ConfigFromFile: ({ options }, raw) =>
      Effect.map(resolveOptionPaths(raw.basePath, options), (resolved) => ({
        options: resolved,
        targetMutatePatterns: raw.targetMutatePatterns,
        plannedDiff: raw.plannedDiff,
        plannedMutantsFile: raw.plannedMutantsFile,
        basePath: raw.basePath,
      })),
    ConfigFromDefaults: ({ options }, raw) =>
      Effect.map(resolveOptionPaths(raw.basePath, options), (resolved) => ({
        options: resolved,
        targetMutatePatterns: raw.targetMutatePatterns,
        plannedDiff: raw.plannedDiff,
        plannedMutantsFile: raw.plannedMutantsFile,
        basePath: raw.basePath,
      })),
    ConfigOptionsRefused: ({ message }) => failConfigWith(describedConfigErrorOf({ message }).text),
    CommandRejected: ({ issue }) => failConfigWith(issue),
  })
