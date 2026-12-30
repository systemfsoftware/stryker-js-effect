// Types of the compiled shard core. Nats are whole numbers below 2^48, the largest
// immediate a compiled Nat carries; the compiled module throws past that.

export type List<T> = { readonly $: 'Nil' } | { readonly $: 'Con'; readonly head: T; readonly tail: List<T> }

export type PlanCap = { readonly $: 'Uncapped' } | { readonly $: 'Capped'; readonly value: number }

export interface Mutant {
  readonly $: 'Mutant'
  readonly project: number
  readonly id: number
  readonly cost: number
  readonly dry_run: boolean
  readonly group: number
}

export interface PlannedGroup {
  readonly $: 'PlannedGroup'
  readonly project: number
  readonly group: number
  readonly cost: number
  readonly dry_run: boolean
  readonly mutants: List<Mutant>
}

export interface DryRunCost {
  readonly $: 'DryRunCost'
  readonly project: number
  readonly cost: number
}

export interface PlanRequest {
  readonly $: 'PlanRequest'
  readonly target: number
  readonly cap: PlanCap
  readonly groups: List<PlannedGroup>
  readonly dry_costs: List<DryRunCost>
}

export interface PlacedMutant {
  readonly $: 'PlacedMutant'
  readonly project: number
  readonly id: number
}

export interface Shard {
  readonly $: 'Shard'
  readonly index: number
  readonly count: number
  readonly load: number
  readonly mutants: List<PlacedMutant>
}

export interface PlannedShardProject {
  readonly $: 'PlannedShardProject'
  readonly project: number
  readonly mutants: List<number>
}

export interface PlannedShard {
  readonly $: 'PlannedShard'
  readonly shard: number
  readonly projects: List<PlannedShardProject>
}

export interface Verdict {
  readonly $: 'Verdict'
  readonly id: number
  readonly status: number
}

export interface ReportedProject {
  readonly $: 'ReportedProject'
  readonly shard: number
  readonly project: number
  readonly mutants: List<Verdict>
}

export interface MergedVerdict {
  readonly $: 'MergedVerdict'
  readonly project: number
  readonly id: number
  readonly status: number
}

// Default merge_reports checks gaps and overlaps, matching the shipped TS merge; invented mutants
// stay out of the default path (the strict core helper keeps RefusedInvented for optional callers).
export type Refusal =
  | { readonly $: 'RefusedGap'; readonly mutants: List<number> }
  | { readonly $: 'RefusedOverlap'; readonly mutants: List<number> }
  | { readonly $: 'RefusedInvented'; readonly mutants: List<number> }

export type Merge =
  | { readonly $: 'MergeAccepted'; readonly verdicts: List<MergedVerdict> }
  | { readonly $: 'MergeRefused'; readonly refusal: Refusal }

export interface MutantEntry {
  readonly $: 'MutantEntry'
  readonly file: number
  readonly mutant: number
  readonly value: number
}

export interface CostEntry {
  readonly $: 'CostEntry'
  readonly mutant: number
  readonly measured: boolean
  readonly value: number
}

export interface TestEntry {
  readonly $: 'TestEntry'
  readonly key: number
  readonly value: number
}

declare const core: {
  readonly plan_shards: (request: PlanRequest) => List<Shard>
  readonly planned_count: (request: PlanRequest, project: number, id: number) => number
  readonly placed_count: (shards: List<Shard>, project: number, id: number) => number

  readonly planned_entry_count: (shards: List<PlannedShard>, shard: number, project: number, id: number) => number
  readonly reported_entry_count: (reports: List<ReportedProject>, shard: number, project: number, id: number) => number
  readonly planned_project_count: (shards: List<PlannedShard>, project: number, id: number) => number
  readonly reported_project_count: (reports: List<ReportedProject>, project: number, id: number) => number
  readonly merge_reports: (shards: List<PlannedShard>, reports: List<ReportedProject>) => Merge
  readonly merge_accepted: (merge: Merge) => boolean
  readonly merged_count: (merge: Merge, project: number, id: number) => number

  readonly mutant_entry_count: (entries: List<MutantEntry>, file: number, mutant: number) => number
  readonly mutant_value_of: (entries: List<MutantEntry>, file: number, mutant: number) => number
  readonly last_mutant_value: (entries: List<MutantEntry>, file: number, mutant: number) => number
  readonly union_mutants: (entries: List<MutantEntry>) => List<MutantEntry>

  readonly cost_entry_count: (entries: List<CostEntry>, mutant: number) => number
  readonly cost_measured_count: (entries: List<CostEntry>, mutant: number) => number
  readonly cost_value_of: (entries: List<CostEntry>, mutant: number) => number
  readonly first_measured_value: (entries: List<CostEntry>, mutant: number) => number
  readonly union_costs: (entries: List<CostEntry>) => List<CostEntry>

  readonly test_entry_count: (entries: List<TestEntry>, key: number) => number
  readonly test_value_of: (entries: List<TestEntry>, key: number) => number
  readonly last_test_value: (entries: List<TestEntry>, key: number) => number
  readonly union_tests: (entries: List<TestEntry>) => List<TestEntry>
}

export default core
