import * as S from 'effect/Schema'

export const BakedFirstRunMeta = S.Struct({
  exitSuccess: S.Boolean,
  reuseJson: S.NullOr(S.String),
  testRunnerStartups: S.Finite,
  dryRunTestRunners: S.Finite,
})
