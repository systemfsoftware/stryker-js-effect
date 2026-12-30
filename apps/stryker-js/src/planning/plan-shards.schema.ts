import core from '@systemfsoftware/stryker-js-sharding-core'

export type PlanShardsRequest = Parameters<typeof core.plan_shards>[0]
export type PlanShardsReply = ReturnType<typeof core.plan_shards>

export const planShardsCore = (request: PlanShardsRequest): PlanShardsReply => core.plan_shards(request)
