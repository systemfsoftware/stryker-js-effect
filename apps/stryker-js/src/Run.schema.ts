import type { Plugin } from '@systemfsoftware/stryker-js-plugin-interface'
import * as Match from 'effect/Match'
import * as S from 'effect/Schema'

export type StageErrorTypeId = '~stryker/mutation-run/StageError'
export const StageErrorTypeId: StageErrorTypeId = '~stryker/mutation-run/StageError'

export class StageError
  extends S.TaggedError<StageError, { readonly brand: unique symbol }>(StageErrorTypeId)('StageError', {
    stage: S.Literals(['prepare', 'instrument', 'dryRun', 'dryRunNoTests', 'mutationTest']),
    reason: S.String,
    cause: S.optional(S.Defect()),
    command: S.optional(S.String),
  })
{
  readonly [StageErrorTypeId] = StageErrorTypeId

  get exitClass(): Plugin.ExitClass {
    return STAGE_PRESENTATION[this.stage].exitClass
  }

  override get message(): string {
    const failure = `${STAGE_PRESENTATION[this.stage].label} failed: ${this.reason}`
    return Match.value(this.command).pipe(
      Match.when(Match.nonEmptyString, (present) => `${failure} (command: ${present})`),
      Match.orElse(() => failure),
    )
  }
}

const STAGE_PRESENTATION: Record<
  StageError['stage'],
  { readonly label: string; readonly exitClass: Plugin.ExitClass }
> = {
  prepare: { label: 'Prepare', exitClass: 'ConfigError' },
  instrument: { label: 'Instrument', exitClass: 'RuntimeError' },
  dryRun: { label: 'Dry run', exitClass: 'RuntimeError' },
  dryRunNoTests: { label: 'Dry run', exitClass: 'ConfigError' },
  mutationTest: { label: 'Mutation testing', exitClass: 'RuntimeError' },
}

export class PrepareError extends S.TaggedError<PrepareError, { readonly brand: unique symbol }>()('PrepareError', {
  stage: S.Literal('prepare'),
  reason: S.String,
}) {
  override get message(): string {
    return this.reason
  }
}
