import { Workflow } from '@systemfsoftware/effect-cell-types'
import { Mutant } from '@systemfsoftware/stryker-js-plugin-interface'
import * as Arr from 'effect/Array'
import * as Order from 'effect/Order'
import * as Record from 'effect/Record'
import * as Result from 'effect/Result'
import * as S from 'effect/Schema'

import {
  arrayOf,
  listOf,
  numberTokensOf,
  textOf,
  textTokensOf,
  tokenOfNumber,
  tokenOfText,
} from '../core/bend-core.schema.js'
import { mergeShardReportsCore } from './merge-shard-reports.schema.js'

const MergeShardReportsTypeId: unique symbol = Symbol.for('@systemfsoftware/stryker-js/MergeShardReports')
type MergeShardReportsTypeId = typeof MergeShardReportsTypeId

export const ShardMutantVerdict = S.Struct({
  id: S.String,
  status: Mutant.MutantStatusSchema,
})
export type ShardMutantVerdict = typeof ShardMutantVerdict.Type

export const PlannedShardProject = S.Struct({
  project: S.String,
  mutants: S.Array(S.String),
})
export type PlannedShardProject = typeof PlannedShardProject.Type

export const PlannedShard = S.Struct({
  index: S.Int,
  projects: S.Array(PlannedShardProject),
})
export type PlannedShard = typeof PlannedShard.Type

export const ReportedShardProject = S.Struct({
  shard: S.Int,
  project: S.String,
  mutants: S.Array(ShardMutantVerdict),
})
export type ReportedShardProject = typeof ReportedShardProject.Type

export const MergedShardProject = S.Struct({
  project: S.String,
  mutants: S.Array(ShardMutantVerdict),
})
export type MergedShardProject = typeof MergedShardProject.Type

export class MergeShardReportsCommand
  extends S.Class<MergeShardReportsCommand, { readonly brand: unique symbol }>('MergeShardReportsCommand')({
    shards: S.Array(PlannedShard),
    reports: S.Array(ReportedShardProject),
  })
{
  static readonly [Workflow.InstrumentationBrand] = {} as const
}

export class MergedShardReports
  extends S.TaggedClass<MergedShardReports, { readonly brand: unique symbol }>()('MergedShardReports', {
    projects: S.Array(MergedShardProject),
  })
{
  readonly [MergeShardReportsTypeId] = MergeShardReportsTypeId
}

export class ShardReportGap
  extends S.TaggedError<ShardReportGap, { readonly brand: unique symbol }>()('ShardReportGap', {
    mutants: S.Array(S.String),
  })
{
  readonly [MergeShardReportsTypeId] = MergeShardReportsTypeId

  override get message(): string {
    return `planned mutant(s) missing from the shard reports: ${this.mutants.join(', ')}`
  }
}

export class ShardReportOverlap
  extends S.TaggedError<ShardReportOverlap, { readonly brand: unique symbol }>()('ShardReportOverlap', {
    mutants: S.Array(S.String),
  })
{
  readonly [MergeShardReportsTypeId] = MergeShardReportsTypeId

  override get message(): string {
    return `mutant(s) reported by more than one shard: ${this.mutants.join(', ')}`
  }
}

const idOrder: Order.Order<ShardMutantVerdict> = Order.mapInput(Order.String, (mutant: ShardMutantVerdict) => mutant.id)

const reportsOfProject = (
  command: MergeShardReportsCommand,
  project: string,
): readonly ReportedShardProject[] => command.reports.filter((report) => report.project === project)

const byIdOf = (
  command: MergeShardReportsCommand,
  project: string,
): Record<string, ShardMutantVerdict> =>
  Arr.reduce(
    reportsOfProject(command, project).flatMap((report) => report.mutants),
    Record.empty<string, ShardMutantVerdict>(),
    (byId, mutant) => Record.set(byId, mutant.id, mutant),
  )

const mergedProjectsOf = (command: MergeShardReportsCommand): readonly MergedShardProject[] =>
  Arr.dedupe(command.shards.flatMap((shard) => shard.projects.map((project) => project.project))).map((project) => ({
    project,
    mutants: Arr.sort(Record.values(byIdOf(command, project)), idOrder),
  }))

const mergeDecisionOf = (
  command: MergeShardReportsCommand,
): Result.Result<MergedShardReports, ShardReportGap | ShardReportOverlap> => {
  const shardTokens = numberTokensOf([
    ...command.shards.map((shard) => shard.index),
    ...command.reports.map((report) => report.shard),
  ])
  const textTokens = textTokensOf([
    ...command.shards.flatMap((shard) => shard.projects.flatMap((project) => [project.project, ...project.mutants])),
    ...command.reports.flatMap((
      report,
    ) => [report.project, ...report.mutants.flatMap((mutant) => [mutant.id, mutant.status])]),
  ])
  const textToken = (text: string): number => tokenOfText(textTokens, text)
  const shardToken = (shard: number): number => tokenOfNumber(shardTokens, shard)
  const shards = listOf(command.shards.map((shard) => ({
    $: 'PlannedShard' as const,
    shard: shardToken(shard.index),
    projects: listOf(shard.projects.map((project) => ({
      $: 'PlannedShardProject' as const,
      project: textToken(project.project),
      mutants: listOf(project.mutants.map(textToken)),
    }))),
  })))
  const reports = listOf(command.reports.map((report) => ({
    $: 'ReportedProject' as const,
    shard: shardToken(report.shard),
    project: textToken(report.project),
    mutants: listOf(report.mutants.map((mutant) => ({
      $: 'Verdict' as const,
      id: textToken(mutant.id),
      status: textToken(mutant.status),
    }))),
  })))
  const decision = mergeShardReportsCore({ shards, reports })
  if (decision.$ === 'MergeAccepted') {
    return Result.succeed(MergedShardReports.make({ projects: mergedProjectsOf(command) }))
  }
  const mutants = arrayOf(decision.refusal.mutants).map((token) => textOf(textTokens, token))
  return decision.refusal.$ === 'RefusedGap'
    ? Result.fail(ShardReportGap.make({ mutants }))
    : Result.fail(ShardReportOverlap.make({ mutants }))
}

export const mergeShardReports = Workflow.make({
  command: MergeShardReportsCommand,
  decision: MergedShardReports,
  error: S.Union([ShardReportGap, ShardReportOverlap]),
  decide: (
    command: MergeShardReportsCommand,
  ): Result.Result<MergedShardReports, ShardReportGap | ShardReportOverlap> => mergeDecisionOf(command),
})
