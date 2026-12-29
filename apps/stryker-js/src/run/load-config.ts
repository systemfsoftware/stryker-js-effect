import { Sandwich } from '@systemfsoftware/effect-cell-types'
import { Options } from '@systemfsoftware/stryker-js-plugin-interface'
import * as Config from 'effect/Config'
import * as Effect from 'effect/Effect'
import type * as FileSystem from 'effect/FileSystem'
import { dual } from 'effect/Function'
import * as Path from 'effect/Path'
import * as S from 'effect/Schema'

import { type OutputMode, SpanTaxonomy } from '@systemfsoftware/stryker-js-cli-contract'
import { forkOptionsSchema } from '../modules/configuration.js'
import type { ConfigEnv } from '../modules/configuration.js'
import { ConfigError } from '../modules/configuration.js'
import { describedConfigErrorOf } from '../modules/configuration.js'
import { type ConfigDocumentReadError as ConfigReadError, readConfigDocument } from '../modules/configuration.js'
import { LoadConfigCommand, resolveConfig } from '../modules/configuration.js'
import { phaseEntered } from './RunEnvironment.service.js'

export type { ConfigDocumentReadError as ConfigReadError } from '../modules/configuration.js'
export type { ValidationSchemaDocument } from '../modules/configuration.js'

export interface ConfigInvocation {
  readonly command: 'run' | 'merge'
  readonly mode: OutputMode.OutputMode
  readonly basePath: string
}

export interface LoadedConfig {
  readonly options: Options.StrykerOptions
  readonly basePath: string
}

const isCiValue = (value: string): boolean => ['', '0', 'false'].includes(value.trim().toLowerCase()) === false

const resolveConfiguredPath = (value: string, resolvePath: (path: string) => string): string =>
  value === '' ? '' : resolvePath(value)

const isCiEnvironment: Effect.Effect<boolean> = Config.String('CI').pipe(
  Effect.map(isCiValue),
  Effect.orElseSucceed(() => false),
)

export const configEnvOf = (input: {
  readonly command: 'run' | 'merge'
  readonly mode: OutputMode.OutputMode
  readonly isDryRun: boolean
}): Effect.Effect<ConfigEnv> =>
  Effect.map(isCiEnvironment, (isCi) => ({
    command: input.command,
    mode: input.mode,
    isDryRun: input.isDryRun,
    isCi,
  }))

export const forkCoreSchema = S.toJsonSchemaDocument(forkOptionsSchema).schema

export const describeErrors = (error: S.SchemaError): readonly string[] =>
  describedConfigErrorOf({ message: error.message }).errors

export const emitPreparePhaseEntered = phaseEntered('prepare')

export const failConfigWith = (message: string) =>
  Effect.fail(ConfigError.make({ message })).pipe(Effect.tapCause(() => emitPreparePhaseEntered))

export const readLoadConfig = Effect.fn(SpanTaxonomy.Spans.configLoad.name)(function*(input: {
  readonly cliOptions: Options.PartialStrykerOptions
  readonly invocation: ConfigInvocation
}) {
  const configEnv = yield* configEnvOf({
    command: input.invocation.command,
    mode: input.invocation.mode,
    isDryRun: input.cliOptions['dryRunOnly'] === true,
  })
  const loaded = yield* readConfigDocument({
    cliOptions: input.cliOptions,
    configEnv,
    basePath: input.invocation.basePath,
  })
  const command: typeof LoadConfigCommand.Encoded = {
    _tag: 'LoadConfigCommand',
    document: loaded.document,
    fileFound: loaded.fileFound,
  }
  return command
})

export const loadConfig = Sandwich.named(SpanTaxonomy.Spans.configRead.name)(readLoadConfig)
  .decide(resolveConfig)
  .write({
    ConfigFromFile: ({ options }) => Effect.succeed(options),
    ConfigFromDefaults: ({ options }) => Effect.succeed(options),
    ConfigOptionsRefused: ({ message }) =>
      Effect.fail(ConfigError.make({ message: describedConfigErrorOf({ message }).text })),
    CommandRejected: ({ issue }) => Effect.fail(ConfigError.make({ message: issue })),
  })

export const resolveOptionPaths: {
  (
    options: Options.StrykerOptions,
  ): (basePath: string) => Effect.Effect<Options.StrykerOptions, never, Path.Path>
  (
    basePath: string,
    options: Options.StrykerOptions,
  ): Effect.Effect<Options.StrykerOptions, never, Path.Path>
} = dual(2, (basePath: string, options: Options.StrykerOptions) =>
  Effect.map(Path.Path, (pathService) => {
    const priorReport = options['survivorsPriorReport']
    const htmlReporter = options.htmlReporter
    const jsonReporter = options.jsonReporter
    return {
      ...options,
      incrementalFile: pathService.resolve(basePath, options.incrementalFile),
      incrementalSources: options.incrementalSources.map((pattern) => pathService.resolve(basePath, pattern)),
      progressStreamFile: resolveConfiguredPath(
        options.progressStreamFile,
        (streamPath) => pathService.resolve(basePath, streamPath),
      ),
      tempDirName: pathService.resolve(basePath, options.tempDirName),
      htmlReporter: { ...htmlReporter, fileName: pathService.resolve(basePath, htmlReporter.fileName) },
      jsonReporter: { ...jsonReporter, fileName: pathService.resolve(basePath, jsonReporter.fileName) },
      ...(typeof priorReport === 'string'
        ? { survivorsPriorReport: pathService.resolve(basePath, priorReport) }
        : {}),
    }
  }))

export const readConfig: {
  (
    invocation: ConfigInvocation,
  ): (
    cliOptions: Options.PartialStrykerOptions,
  ) => Effect.Effect<
    Options.StrykerOptions,
    ConfigReadError,
    FileSystem.FileSystem | Path.Path
  >
  (
    cliOptions: Options.PartialStrykerOptions,
    invocation: ConfigInvocation,
  ): Effect.Effect<
    Options.StrykerOptions,
    ConfigReadError,
    FileSystem.FileSystem | Path.Path
  >
} = dual(
  2,
  (cliOptions: Options.PartialStrykerOptions, invocation: ConfigInvocation) =>
    loadConfig.run({ cliOptions, invocation }).pipe(
      Effect.flatMap((options) => resolveOptionPaths(invocation.basePath, options)),
    ),
)
