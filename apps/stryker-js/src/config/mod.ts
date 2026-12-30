import type { Options } from '@systemfsoftware/stryker-js-plugin-interface'

export type PartialStrykerOptions = Options.PartialStrykerOptions
export type StrykerOptions = Options.StrykerOptions

export { defineConfig } from '../modules/configuration.js'
export { mergeConfig } from '../modules/configuration.js'

export { ConfigEnvSchema } from '../modules/configuration.js'
export type {
  ConfigEnv,
  Immutable,
  ImmutablePrimitive,
  Primitive,
  StrykerConfig,
  StrykerConfigExport,
  StrykerConfigFn,
} from '../modules/configuration.js'
