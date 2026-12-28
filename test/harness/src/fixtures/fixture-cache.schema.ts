import * as Schema from 'effect/Schema'

export const FixtureKeys = Schema.Record(Schema.String, Schema.String)

export type FixtureKeys = typeof FixtureKeys.Type

export const WorkspacePackage = Schema.Struct({
  name: Schema.String,
  dir: Schema.String,
})

export type WorkspacePackage = typeof WorkspacePackage.Type

export const BakeOutcome = Schema.Struct({
  root: Schema.String,
  keys: FixtureKeys,
  lease: Schema.String,
  compositionDir: Schema.String,
  coverageRoots: Schema.Array(Schema.String),
  packages: Schema.Array(WorkspacePackage),
})

export type BakeOutcome = typeof BakeOutcome.Type
