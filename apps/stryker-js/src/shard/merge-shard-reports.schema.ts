import core from '@systemfsoftware/stryker-js-sharding-core'

export type MergeShardReportsShards = Parameters<typeof core.merge_reports>[0]
export type MergeShardReportsReports = Parameters<typeof core.merge_reports>[1]
export type MergeShardReportsReply = ReturnType<typeof core.merge_reports>

export interface MergeShardReportsInput {
  readonly shards: MergeShardReportsShards
  readonly reports: MergeShardReportsReports
}

export const mergeShardReportsCore = (input: MergeShardReportsInput): MergeShardReportsReply =>
  core.merge_reports(input.shards, input.reports)
