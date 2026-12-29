import type { MalformedFixtureManifest, UnresolvedCatalogSpec } from '@systemfsoftware/stryker-oracle'
import type { Config } from 'effect'
import { Schema } from 'effect'
import type { PlatformError } from 'effect/PlatformError'

export class ExitFailure extends Schema.TaggedError<ExitFailure>()('ExitFailure', {
  step: Schema.String,
  exitCode: Schema.Number,
  stderrTail: Schema.String,
}) {
  override get message(): string {
    return `${this.step}: exited ${this.exitCode}\n${this.stderrTail}`
  }
}

export class FixtureMissingFailure extends Schema.TaggedError<FixtureMissingFailure>()('FixtureMissingFailure', {
  directory: Schema.String,
}) {
  override get message(): string {
    return `fixture directory does not exist on the host: ${this.directory}`
  }
}

export class BuildArtifactsMissingFailure
  extends Schema.TaggedError<BuildArtifactsMissingFailure>()('BuildArtifactsMissingFailure', {
    packages: Schema.Array(Schema.String),
  })
{
  override get message(): string {
    return `built package outputs are missing for ${this.packages.join(', ')}; run \`pnpm build\` first`
  }
}

export class CompositionMissingFailure
  extends Schema.TaggedError<CompositionMissingFailure>()('CompositionMissingFailure', {
    path: Schema.String,
  })
{
  override get message(): string {
    return `the composed stryker install is missing ${this.path}; run \`pnpm build\` first`
  }
}

export class CoverageInstrumentationFailure
  extends Schema.TaggedError<CoverageInstrumentationFailure>()('CoverageInstrumentationFailure', {
    detail: Schema.String,
  })
{
  override get message(): string {
    return `instrumenting the composed product bundles failed: ${this.detail}`
  }
}

export class SignaledFailure extends Schema.TaggedError<SignaledFailure>()('SignaledFailure', {
  step: Schema.String,
  detail: Schema.String,
}) {
  override get message(): string {
    return `${this.step}: the process ended by signal\n${this.detail}`
  }
}

export class WorkspaceReadFailure extends Schema.TaggedError<WorkspaceReadFailure>()('WorkspaceReadFailure', {
  relativePath: Schema.String,
  detail: Schema.String,
}) {
  override get message(): string {
    return `reading ${this.relativePath} from the run workspace failed: ${this.detail}`
  }
}

export type HarnessFailure =
  | BuildArtifactsMissingFailure
  | CompositionMissingFailure
  | CoverageInstrumentationFailure
  | ExitFailure
  | FixtureMissingFailure
  | MalformedFixtureManifest
  | SignaledFailure
  | UnresolvedCatalogSpec
  | WorkspaceReadFailure

export type HarnessError = Config.ConfigError | HarnessFailure | PlatformError
