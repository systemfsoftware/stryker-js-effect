import core from '@systemfsoftware/stryker-js-sharding-core'
import * as Arr from 'effect/Array'
import * as Match from 'effect/Match'
import * as Option from 'effect/Option'
import * as S from 'effect/Schema'

import { arrayOf, listOf, OpaqueToken, textOf, textTokensOf, tokenOfText } from '../core/bend-core.schema.js'

export const INCREMENTAL_PART_NAME = /^stryker-incremental.*\.json$/

type Json = S.Schema.Type<typeof S.Json>

const objectOptionOf = (value: Json | undefined): Option.Option<Record<string, Json>> =>
  Option.liftPredicate(
    value,
    (candidate): candidate is Record<string, Json> => Match.record(candidate),
  )

const objectOf = (value: Json | undefined): Record<string, Json> | undefined =>
  Option.getOrUndefined(objectOptionOf(value))

const fieldOf = (object: Record<string, Json> | undefined, key: string): Json | undefined =>
  object === undefined ? undefined : object[key]

const filesOf = (report: Record<string, Json>): Record<string, Json> =>
  Option.getOrElse(Option.fromUndefinedOr(objectOf(fieldOf(report, 'files'))), (): Record<string, Json> => ({}))

const mutantsOfFile = (file: Record<string, Json> | undefined): readonly Json[] =>
  Option.getOrElse(Option.filter(Option.fromUndefinedOr(fieldOf(file, 'mutants')), Array.isArray), () => [])

const mutantIdOf = (mutant: Json): string | undefined =>
  Option.getOrUndefined(
    Option.liftPredicate(fieldOf(objectOf(mutant), 'id'), (id): id is string => typeof id === 'string'),
  )

const mutantEntriesOf = (mutants: readonly Json[]): readonly (readonly [string, Json])[] =>
  mutants.flatMap((mutant) =>
    Option.toArray(Option.map(Option.fromUndefinedOr(mutantIdOf(mutant)), (id) => [id, mutant] as const))
  )

const opaqueValueOf = (tokens: ReadonlyMap<number, Json>, token: number): Json => {
  const validToken = Option.getOrThrowWith(
    S.decodeOption(OpaqueToken)(token),
    () => new Error(`Invalid opaque token ${token}`),
  )
  return Option.getOrThrowWith(
    Option.fromUndefinedOr(tokens.get(validToken)),
    () => new Error(`Unknown opaque token ${validToken}`),
  )
}

const opaqueValuesOf = (values: readonly Json[]): ReadonlyMap<number, Json> => {
  const tokens = new Map<number, Json>()
  for (const [token, value] of values.entries()) {
    if (tokens.has(token)) {
      throw new Error(`Opaque token collision at ${token}`)
    }
    tokens.set(token, value)
  }
  return tokens
}

const unionFileOf = (reports: readonly Record<string, Json>[], name: string): readonly [string, Json] => {
  const files = reports.flatMap((report) => Option.toArray(objectOptionOf(filesOf(report)[name])))
  const entries = files.flatMap((file) => mutantEntriesOf(mutantsOfFile(file)))
  const idTokens = textTokensOf(entries.map(([id]) => id))
  const opaque = opaqueValuesOf(entries.map(([, mutant]) => mutant))
  const kept = arrayOf(core.union_mutants(listOf(entries.map(([id], token) => ({
    $: 'MutantEntry' as const,
    file: 0,
    mutant: tokenOfText(idTokens, id),
    value: token,
  })))))
  const base = Option.getOrElse(Arr.last(files), (): Record<string, Json> => ({}))
  return [name, { ...base, mutants: kept.map((entry) => opaqueValueOf(opaque, entry.value)) }]
}

const unionFilesOf = (reports: readonly Record<string, Json>[]): Record<string, Json> =>
  Object.fromEntries(
    [...new Set(reports.flatMap((report) => Object.keys(filesOf(report))))].sort().map((name) =>
      unionFileOf(reports, name)
    ),
  )

const unionTestFilesOf = (reports: readonly Record<string, Json>[]): Record<string, Json> => {
  const entries = reports.flatMap((report) => Object.entries(objectOf(fieldOf(report, 'testFiles')) ?? {}))
  const keyTokens = textTokensOf(entries.map(([key]) => key))
  const opaque = opaqueValuesOf(entries.map(([, value]) => value))
  const kept = arrayOf(core.union_tests(listOf(entries.map(([key], token) => ({
    $: 'TestEntry' as const,
    key: tokenOfText(keyTokens, key),
    value: token,
  })))))
  return Object.fromEntries(
    kept.map((entry) => [textOf(keyTokens, entry.key), opaqueValueOf(opaque, entry.value)]),
  )
}

const costsOf = (report: Record<string, Json>): Record<string, Json> =>
  Option.getOrElse(Option.fromUndefinedOr(objectOf(fieldOf(report, 'costs'))), (): Record<string, Json> => ({}))

const hasActualMs = (entry: Json): boolean =>
  Option.getOrElse(
    Option.map(
      Option.flatMap(objectOptionOf(entry), (object) => Option.fromUndefinedOr(fieldOf(object, 'actualMs'))),
      (actualMs) => typeof actualMs === 'number' && Number.isFinite(actualMs),
    ),
    () => false,
  )

const unionCostsOf = (reports: readonly Record<string, Json>[]): Record<string, Json> => {
  const entries = reports.flatMap((report) => Object.entries(costsOf(report)))
  const mutantTokens = textTokensOf(entries.map(([mutantId]) => mutantId))
  const opaque = opaqueValuesOf(entries.map(([, entry]) => entry))
  const kept = arrayOf(core.union_costs(listOf(entries.map(([mutantId, entry], token) => ({
    $: 'CostEntry' as const,
    mutant: tokenOfText(mutantTokens, mutantId),
    measured: hasActualMs(entry),
    value: token,
  })))))
  return Object.fromEntries(
    kept.map((entry) => [textOf(mutantTokens, entry.mutant), opaqueValueOf(opaque, entry.value)]),
  )
}

const decodedReportOf = (text: string): Option.Option<Record<string, Json>> =>
  S.decodeOption(S.fromJsonString(S.Json))(text).pipe(Option.flatMap(objectOptionOf))

const DRY_RUN_COVERAGE = 'dryRunCoverage'

const dryRunCoverageFieldOf = (reports: readonly Record<string, Json>[]): Record<string, Json> =>
  Option.match(Arr.findFirst(reports, (report) => Option.fromUndefinedOr(fieldOf(report, DRY_RUN_COVERAGE))), {
    onNone: (): Record<string, Json> => ({}),
    onSome: (coverage) => ({ [DRY_RUN_COVERAGE]: coverage }),
  })

export const unionIncrementalReports = (texts: readonly string[]): string | undefined => {
  const reports = texts.flatMap((text) => Option.toArray(decodedReportOf(text)))
  const first = reports[0]
  if (first === undefined) {
    return undefined
  }
  const union = {
    ...first,
    ...dryRunCoverageFieldOf(reports),
    files: unionFilesOf(reports),
    costs: unionCostsOf(reports),
    testFiles: unionTestFilesOf(reports),
  }
  return Option.getOrUndefined(S.encodeOption(S.fromJsonString(S.Json, { space: 2 }))(union))
}

if (import.meta.vitest !== void 0) {
  const { it } = await import('@systemfsoftware/vitest')
  const Arbitrary = await import('effect/Arbitrary')
  const Equal = await import('effect/Equal')
  const Match = await import('effect/Match')
  const { MutantCost } = await import('../modules/core.js')

  type CostEntry = typeof MutantCost.Type

  const costEntryArb = Arbitrary.schema(MutantCost)
  const costEntries = Arbitrary.array(costEntryArb)

  const parsedReportOf = (text: string) =>
    S.decodeOption(S.fromJsonString(S.Struct({ incrementalVersion: S.String, costs: S.Record(S.String, MutantCost) })))(
      text,
    )

  const reportTextOf = (version: string, costs: Record<string, CostEntry>): string =>
    JSON.stringify({ incrementalVersion: version, costs })

  const entriesByParity = (entries: readonly CostEntry[], parity: number): Record<string, CostEntry> =>
    Object.fromEntries(
      entries.flatMap((entry, index) => (index % 2 === parity ? [[`m${index}`, entry] as const] : [])),
    )

  const disjointCase = Arbitrary.map(costEntries, (entries) => ({
    first: reportTextOf('first', entriesByParity(entries, 0)),
    second: reportTextOf('second', entriesByParity(entries, 1)),
    expected: Object.fromEntries(entries.map((entry, index) => [`m${index}`, entry] as const)),
  }))

  const expectedWinnerOf = (first: CostEntry, second: CostEntry): CostEntry =>
    Match.value({ firstMeasured: first.actualMs !== null, secondMeasured: second.actualMs !== null }).pipe(
      Match.when({ firstMeasured: true }, () => first),
      Match.when({ secondMeasured: true }, () => second),
      Match.orElse(() => first),
    )

  const overlapCase = Arbitrary.map(
    Arbitrary.all({ first: costEntryArb, second: costEntryArb }),
    ({ first, second }) => ({
      reports: [reportTextOf('first', { m0: first }), reportTextOf('second', { m0: second })],
      expected: expectedWinnerOf(first, second),
    }),
  )

  it.prop(
    '∀ms_DisjointCosts_≡UnionKeepsEveryShardEntry',
    { of: [disjointCase], subject: unionIncrementalReports },
    (subject, [shards]) =>
      Option.match(parsedReportOf(subject([shards.first, shards.second]) ?? ''), {
        onNone: () => false,
        onSome: (merged) => merged.incrementalVersion === 'first' && Equal.equals(merged.costs, shards.expected),
      }),
  )

  it.prop(
    '∀ab_OverlappingCosts_≡MeasuredEntryWinsAndFirstWinsTies',
    { of: [overlapCase], subject: unionIncrementalReports },
    (subject, [overlap]) =>
      Option.match(parsedReportOf(subject(overlap.reports) ?? ''), {
        onNone: () => false,
        onSome: (merged) => Equal.equals(merged.costs['m0'], overlap.expected),
      }),
  )

  const coverageCase = Arbitrary.map(
    Arbitrary.array(Arbitrary.all({ carries: Arbitrary.schema(S.Boolean), tag: Arbitrary.schema(S.String) })),
    (shards) => ({
      reports: shards.map(({ carries, tag }, index) =>
        JSON.stringify({
          incrementalVersion: `r${index}`,
          costs: {},
          ...(carries ? { dryRunCoverage: { tag } } : {}),
        })
      ),
      expected: Option.map(Arr.findFirst(shards, (shard) => shard.carries), ({ tag }) => ({ tag })),
    }),
  )

  const mergedCoverageOf = (text: string) =>
    S.decodeOption(S.fromJsonString(S.Struct({ dryRunCoverage: S.optional(S.Struct({ tag: S.String })) })))(text)

  it.prop(
    '∀s_ShardsWithAndWithoutDryRunCoverage_≡FirstCarriedCoverageSurvives',
    { of: [coverageCase], subject: unionIncrementalReports },
    (subject, [shards]) =>
      Option.match(mergedCoverageOf(subject(shards.reports) ?? ''), {
        onNone: () => shards.reports.length === 0,
        onSome: (merged) => Equal.equals(Option.fromUndefinedOr(merged.dryRunCoverage), shards.expected),
      }),
  )
}
