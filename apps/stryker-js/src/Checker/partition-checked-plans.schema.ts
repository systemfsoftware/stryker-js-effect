import core from '@systemfsoftware/stryker-js-mutant-core'
import { Mutant } from '@systemfsoftware/stryker-js-plugin-interface'

export type PartitionCheckedPlansRequest = Parameters<typeof core.partition_checked_plans>[0]
export type PartitionCheckedPlansReply = ReturnType<typeof core.partition_checked_plans>

export const partitionCheckedPlansCore = (
  entries: PartitionCheckedPlansRequest,
): PartitionCheckedPlansReply => core.partition_checked_plans(entries)

export type MutantId = Mutant.MutantId
export const mutantIdOf = (text: string): MutantId => Mutant.MutantId.make(text)
