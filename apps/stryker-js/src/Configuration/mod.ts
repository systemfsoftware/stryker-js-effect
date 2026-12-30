export { ConfigDocumentSchema } from '../modules/configuration.js'
export {
  extendsPropertySchema,
  ExtendsStepDocumentSchema,
  ExtendsStepStateSchema,
  forkOptionsSchema,
  ImportedModuleSchema,
  MergeCommand,
  MergeResult,
  ReadConfigCommand,
  survivorsPriorReport,
} from '../modules/configuration.js'
export type { ConfigDocumentReadError } from '../modules/configuration.js'
export type { ExtendsRefusalReason, ExtendsStepDocument, ExtendsStepState } from '../modules/configuration.js'
export { ConfigEnvSchema } from '../modules/configuration.js'
export { createDefaultOptions, defaultOptions } from '../modules/configuration.js'
export { mergeConfigs } from '../modules/configuration.js'
export type { Immutable, ImmutablePrimitive, Primitive } from '../modules/configuration.js'
export {
  ConfigError,
  ConfigFileInvalidError,
  ConfigFileNotFoundError,
  ConfigFileUnreadableError,
  ConfigFileUnsupportedError,
} from '../modules/configuration.js'
export {
  ConfigFromDefaults,
  ConfigFromFile,
  ExtendsStepCommand,
  ExtendsStepDecisionTypeId,
  ExtendsStepDone,
  ExtendsStepRead,
  ExtendsStepRefused,
  ExtendsStepResolve,
  LoadConfigDecisionTypeId,
} from '../modules/configuration.js'
export type { ExtendsStepDecision } from '../modules/configuration.js'
export { decideExtendsStep, importModule, initialExtendsStepState } from '../modules/configuration.js'
export { validateOptions } from '../modules/configuration.js'
export { FileMatcher } from '../modules/files.js'
export { loadConfigCell } from '../modules/lifecycle.js'
export type { ConfigInvocation, ValidationSchemaDocument } from '../modules/lifecycle.js'
export { describeErrors, forkCoreSchema, readConfig } from '../modules/lifecycle.js'
