import type { Mutant, Options } from '@systemfsoftware/stryker-js-plugin-interface'
import * as Arr from 'effect/Array'
import * as Cause from 'effect/Cause'
import * as Digest from 'effect/crypto/Digest'
import * as Effect from 'effect/Effect'
import * as FileSystem from 'effect/FileSystem'
import * as Match from 'effect/Match'
import * as Option from 'effect/Option'
import * as Path from 'effect/Path'
import * as Result from 'effect/Result'
import * as S from 'effect/Schema'

import {
  type CoverageRoot,
  dryRunCandidates,
  DryRunCandidatesCommand,
  type DryRunCandidatesDecision,
  type DryRunCoverage,
  DryRunCoverageReused,
  DryRunCoverageStale,
  dryRunPriorChoiceOutcomeOf,
  type DryRunPriorFallbackKind,
  type DryRunReuseDecision,
  type DryRunReuseOutcome,
  ReportedDryRunCoverageSchema,
} from '../modules/planning.js'
import { analyzeImportClosure, type ImportClosureAnalysis } from '../modules/planning.js'
import { RequireDryRunCommand } from '../modules/planning.js'
import { runInputsDigestOf } from '../modules/planning.js'
import { priorStatusesOf } from '../modules/planning.js'
import type { InstrumentDone } from './instrument.cell.js'

export type DryRunTarget = Pick<InstrumentDone, 'project' | 'options'>

const encoder = new TextEncoder()

const coverageOfReportText = (text: string): Option.Option<DryRunCoverage> =>
  Option.flatMap(
    S.decodeOption(S.fromJsonString(ReportedDryRunCoverageSchema))(text),
    (report) => Option.fromNullishOr(report.dryRunCoverage),
  )

const priorCoveragesOf = (texts: readonly string[]): readonly DryRunCoverage[] =>
  Arr.getSomes(texts.map(coverageOfReportText))

export interface RequireDryRunInput {
  readonly options: Options.StrykerOptions
  readonly mutants: readonly Pick<Mutant.Mutant, 'id' | 'static'>[]
  readonly texts: readonly string[]
  readonly kept: readonly DryRunCoverage[]
}

export const requireDryRunCommandOf = ({ options, mutants, texts, kept }: RequireDryRunInput): RequireDryRunCommand =>
  RequireDryRunCommand.make({
    dryRunOnly: options.dryRunOnly,
    ignoreStatic: options.ignoreStatic,
    hasCheckers: options.checkers.length > 0,
    mutants: mutants.map((mutant) => ({ id: mutant.id, static: mutant.static === true })),
    priorStatuses: priorStatusesOf(texts),
    priorFlakyMutantIds: Arr.dedupe(kept.flatMap((coverage) => coverage.flakyMutantIds)),
  })

const closureDigestInputOf = (analysis: ImportClosureAnalysis): string =>
  [
    ...analysis.closures.map((closure) => `${closure.testFile}\u0000${closure.digest}`).sort(),
    analysis.projectDigest,
  ].join('\n')

export const testClosureDigestOf = Effect.fnUntraced(function*(
  target: DryRunTarget,
  rootDir: string,
  globalInputs: readonly string[],
  observedModules: Readonly<Record<string, readonly string[]>> | undefined,
) {
  const digest = yield* Digest.Digest
  const analysis = yield* analyzeImportClosure({
    rootDir,
    projectFiles: Arr.dedupe([...target.project.files.keys(), ...target.project.testFiles]),
    testFiles: [...target.project.testFiles],
    globalInputs: [...globalInputs],
    ...(observedModules === undefined ? {} : { observedModules }),
  }).pipe(
    Effect.tapCause((cause) =>
      Effect.logWarning(`Import closure analysis failed; test closure digest unavailable: ${Cause.pretty(cause)}`)
    ),
    Effect.option,
  )
  return yield* Option.match(analysis, {
    onNone: () => Effect.succeed(Option.none<string>()),
    onSome: (present) => Effect.asSome(digest.digestHex(Digest.sha256, encoder.encode(closureDigestInputOf(present)))),
  })
})

const globalInputsOfCoverage = (coverage: Option.Option<DryRunCoverage>): readonly string[] =>
  Option.getOrElse(Option.map(coverage, (present) => [...present.globalTestInputs]), () => [])

const observedModulesOfCoverage = (
  coverage: Option.Option<DryRunCoverage>,
): Readonly<Record<string, readonly string[]>> | undefined =>
  Option.getOrUndefined(Option.flatMap(coverage, (present) => Option.fromUndefinedOr(present.testFileModules)))

interface PriorChoice {
  readonly prior: Option.Option<DryRunCoverage>
  readonly decision: DryRunReuseDecision
}

const decisionOfOutcome = (outcome: DryRunReuseOutcome): DryRunReuseDecision =>
  outcome.kind === 'Reused'
    ? DryRunCoverageReused.make({ testClosureDigest: outcome.testClosureDigest })
    : DryRunCoverageStale.make({ reason: outcome.reason })

const fallbackKindOf = (decision: DryRunCandidatesDecision): DryRunPriorFallbackKind =>
  Match.value(decision).pipe(
    Match.tag('CandidatesUnderOtherRoots', (): DryRunPriorFallbackKind => 'OtherRoots'),
    Match.tag('CandidatesUnrecorded', (): DryRunPriorFallbackKind => 'UnrecordedRoot'),
    Match.orElse((): DryRunPriorFallbackKind => 'None'),
  )

const priorChoiceOf = (
  kept: readonly DryRunCoverage[],
  fallback: DryRunPriorFallbackKind,
  currentTestClosureDigest: Option.Option<string>,
  runInputsDigest: string,
  force: boolean,
): PriorChoice => {
  const outcome = dryRunPriorChoiceOutcomeOf({
    kept,
    fallback,
    currentTestClosureDigest: Option.getOrUndefined(currentTestClosureDigest),
    runInputsDigest,
    force,
  })
  const prior = outcome.priorIndex === undefined ? undefined : kept[outcome.priorIndex]
  if (outcome.priorIndex !== undefined && prior === undefined) {
    throw new Error(`Reuse core selected prior index ${outcome.priorIndex} outside ${kept.length} candidates`)
  }
  return {
    prior: Option.fromUndefinedOr(prior),
    decision: decisionOfOutcome(outcome.decision),
  }
}

const coverageRootOf = (coverage: DryRunCoverage): CoverageRoot =>
  Option.match(Option.fromUndefinedOr(coverage.projectRoot), {
    onNone: (): CoverageRoot => ({ _tag: 'UnrecordedRoot' }),
    onSome: (path): CoverageRoot => ({ _tag: 'RecordedRoot', path }),
  })

const candidatesDecisionOf = (
  currentRoot: string,
  candidates: readonly DryRunCoverage[],
): DryRunCandidatesDecision =>
  Result.getOrElse(
    dryRunCandidates(DryRunCandidatesCommand.make({ currentRoot, candidates: candidates.map(coverageRootOf) })),
    (never: never) => never,
  )

const keptCoveragesOf = (
  decision: DryRunCandidatesDecision,
  candidates: readonly DryRunCoverage[],
): readonly DryRunCoverage[] =>
  Match.value(decision).pipe(
    Match.tag('CandidatesKept', ({ indices }) => Arr.getSomes(indices.map((index) => Arr.get(candidates, index)))),
    Match.orElse((): readonly DryRunCoverage[] => []),
  )

export interface CurrentRootCoverages {
  readonly candidates: readonly DryRunCoverage[]
  readonly kept: readonly DryRunCoverage[]
  readonly candidatesDecision: DryRunCandidatesDecision
  readonly currentRoot: string
}

export const currentRootCoveragesOf = Effect.fnUntraced(function*(texts: readonly string[], basePath: string) {
  const path = yield* Path.Path
  const currentRoot = path.join(basePath, '.')
  const candidates = priorCoveragesOf(texts)
  const candidatesDecision = candidatesDecisionOf(currentRoot, candidates)
  return {
    candidates,
    kept: keptCoveragesOf(candidatesDecision, candidates),
    candidatesDecision,
    currentRoot,
  } satisfies CurrentRootCoverages
})

export interface DryRunChoice extends PriorChoice, CurrentRootCoverages {
  readonly currentTestClosureDigest: Option.Option<string>
  readonly runInputsDigest: string
}

export const dryRunChoiceOf = Effect.fnUntraced(function*(
  target: DryRunTarget,
  basePath: string,
  texts: readonly string[],
) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const coverages = yield* currentRootCoveragesOf(texts, basePath)
  const runInputsDigest = yield* runInputsDigestOf(fs, path, basePath, target.options)
  const currentTestClosureDigest = yield* testClosureDigestOf(
    target,
    basePath,
    globalInputsOfCoverage(Arr.head(coverages.kept)),
    observedModulesOfCoverage(Arr.head(coverages.kept)),
  )
  const choice = priorChoiceOf(
    coverages.kept,
    fallbackKindOf(coverages.candidatesDecision),
    currentTestClosureDigest,
    runInputsDigest,
    target.options.force,
  )
  return { ...choice, ...coverages, currentTestClosureDigest, runInputsDigest } satisfies DryRunChoice
})
