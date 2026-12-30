// Types of the compiled mutant core. Nats are whole numbers below 2^48, the largest
// immediate a compiled Nat carries; the compiled module throws past that.

export type List<T> = { readonly $: 'Nil' } | { readonly $: 'Con'; readonly head: T; readonly tail: List<T> }

export type ResultStatus =
  | { readonly $: 'StatusPending' }
  | { readonly $: 'StatusKilled' }
  | { readonly $: 'StatusSurvived' }
  | { readonly $: 'StatusTimeout' }
  | { readonly $: 'StatusNoCoverage' }
  | { readonly $: 'StatusCompileError' }
  | { readonly $: 'StatusRuntimeError' }
  | { readonly $: 'StatusIgnored' }

export type CoverageAnalysis =
  | { readonly $: 'AnalysisOff' }
  | { readonly $: 'AnalysisAll' }
  | { readonly $: 'AnalysisPerTest' }

export interface TestInput {
  readonly $: 'TestInput'
  readonly id: number
  readonly time_rank: number
  readonly position: number
}

export interface MutantPlanInput {
  readonly $: 'MutantPlanInput'
  readonly id: number
  readonly closed: boolean
  readonly status: ResultStatus
  readonly static: boolean
  readonly covering_tests: List<TestInput>
  readonly prior_killers: List<number>
  readonly has_hit_count: boolean
}

export type GlobalFilter =
  | { readonly $: 'NoFilter' }
  | { readonly $: 'HasFilter'; readonly tests: List<number> }

export interface PlanCommand {
  readonly $: 'PlanCommand'
  readonly mutants: List<MutantPlanInput>
  readonly coverage_analysis: CoverageAnalysis
  readonly ignore_static: boolean
  readonly static_coverage_present: boolean
  readonly global_filter: GlobalFilter
}

export type TestPlan =
  | { readonly $: 'PlanFilter'; readonly tests: List<number> }
  | { readonly $: 'PlanNoFilter' }

export type EarlyKind = { readonly $: 'EarlyCarriesStatus' } | { readonly $: 'EarlyIgnoreStatic' }

export type RunKind =
  | { readonly $: 'RunCoveringTests' }
  | { readonly $: 'RunNoCoverage' }
  | { readonly $: 'RunWholeSuite' }

export type MutantPlan =
  | {
    readonly $: 'PlanEarly'
    readonly mutant: number
    readonly status: ResultStatus
    readonly kind: EarlyKind
  }
  | {
    readonly $: 'PlanRun'
    readonly mutant: number
    readonly kind: RunKind
    readonly filter: TestPlan
    readonly prior_killers: List<number>
  }

export type PlanOutcome =
  | { readonly $: 'PlanAccepted'; readonly decisions: List<MutantPlan> }
  | { readonly $: 'PlanRefusedHitCounts'; readonly mutants: List<number> }

export type CheckOutcome =
  | { readonly $: 'CheckPassed' }
  | { readonly $: 'CheckFailed'; readonly reason: number }
  | { readonly $: 'CheckIgnored'; readonly reason: number }

export interface CheckedEntry {
  readonly $: 'CheckedEntry'
  readonly mutant: number
  readonly outcome: CheckOutcome
}

export type CheckedPlanDecision =
  | { readonly $: 'CheckedPlanPassed'; readonly mutant: number; readonly entry_index: number }
  | {
    readonly $: 'CheckedPlanFailed'
    readonly mutant: number
    readonly entry_index: number
    readonly reason: number
  }
  | {
    readonly $: 'CheckedPlanIgnored'
    readonly mutant: number
    readonly entry_index: number
    readonly reason: number
  }

export interface ResultEntry {
  readonly $: 'ResultEntry'
  readonly id: number
  readonly status: ResultStatus
  readonly reason: number
}

export type SettlementKind =
  | { readonly $: 'SettlementSettled' }
  | { readonly $: 'SettlementIgnoredAtCheck' }
  | { readonly $: 'SettlementIgnoredAtPlan' }
  | { readonly $: 'SettlementCompiledWithError' }
  | { readonly $: 'SettlementRemembered' }

export interface DominatorSettlement {
  readonly $: 'DominatorSettlement'
  readonly id: number
  readonly kind: SettlementKind
  readonly status: ResultStatus
  readonly reason: number
}

declare const core: {
  readonly mutant_input_id: (mutant: MutantPlanInput) => number
  readonly mutant_input_closed: (mutant: MutantPlanInput) => boolean
  readonly mutant_input_status: (mutant: MutantPlanInput) => ResultStatus
  readonly mutant_input_static: (mutant: MutantPlanInput) => boolean
  readonly mutant_input_covering_tests: (mutant: MutantPlanInput) => List<TestInput>
  readonly mutant_input_prior_killers: (mutant: MutantPlanInput) => List<number>
  readonly mutant_input_has_hit_count: (mutant: MutantPlanInput) => boolean
  readonly test_input_id: (test: TestInput) => number
  readonly test_input_time_rank: (test: TestInput) => number
  readonly test_input_position: (test: TestInput) => number
  readonly test_input_count: (tests: List<TestInput>) => number
  readonly test_input_at: (tests: List<TestInput>, index: number) => TestInput
  readonly test_input_occurrences: (tests: List<TestInput>, id: number) => number
  readonly test_input_contains: (tests: List<TestInput>, id: number) => boolean
  readonly test_list_count: (tests: List<number>) => number
  readonly test_list_at: (tests: List<number>, index: number) => number
  readonly test_list_occurrences: (tests: List<number>, id: number) => number
  readonly test_list_contains: (tests: List<number>, id: number) => boolean
  readonly has_prior_killer: (tests: List<TestInput>, prior_killers: List<number>) => boolean
  readonly first_prior_killer_id: (tests: List<TestInput>, prior_killers: List<number>) => number
  readonly ordered_covering_tests: (tests: List<TestInput>, prior_killers: List<number>) => List<number>
  readonly plan_command_mutants: (command: PlanCommand) => List<MutantPlanInput>
  readonly plan_command_coverage: (command: PlanCommand) => CoverageAnalysis
  readonly plan_command_ignore_static: (command: PlanCommand) => boolean
  readonly plan_command_static_coverage_present: (command: PlanCommand) => boolean
  readonly plan_command_global_filter: (command: PlanCommand) => GlobalFilter
  readonly plan_command_mutant_count: (command: PlanCommand) => number
  readonly plan_command_mutant_at: (command: PlanCommand, index: number) => MutantPlanInput
  readonly global_filter_present: (filter: GlobalFilter) => boolean
  readonly global_filter_tests: (filter: GlobalFilter) => List<number>
  readonly missing_hit_count_ids: (command: PlanCommand) => List<number>
  readonly plan_mutant_tests: (command: PlanCommand) => PlanOutcome
  readonly plan_accepted: (outcome: PlanOutcome) => boolean
  readonly plan_decisions: (outcome: PlanOutcome) => List<MutantPlan>
  readonly plan_refused_ids: (outcome: PlanOutcome) => List<number>
  readonly plan_decision_count: (decisions: List<MutantPlan>) => number
  readonly plan_decision_at: (decisions: List<MutantPlan>, index: number) => MutantPlan
  readonly plan_mutant: (decision: MutantPlan) => number
  readonly plan_is_early: (decision: MutantPlan) => boolean
  readonly plan_is_run: (decision: MutantPlan) => boolean
  readonly plan_early_status: (decision: MutantPlan) => ResultStatus
  readonly plan_early_kind: (decision: MutantPlan) => EarlyKind
  readonly plan_run_kind: (decision: MutantPlan) => RunKind
  readonly plan_filter: (decision: MutantPlan) => TestPlan
  readonly plan_filter_present: (filter: TestPlan) => boolean
  readonly plan_filter_tests: (filter: TestPlan) => List<number>
  readonly plan_tests: (decision: MutantPlan) => List<number>
  readonly plan_prior_killers: (decision: MutantPlan) => List<number>

  readonly checked_entry_mutant: (entry: CheckedEntry) => number
  readonly checked_entry_outcome: (entry: CheckedEntry) => CheckOutcome
  readonly check_outcome_is_passed: (outcome: CheckOutcome) => boolean
  readonly check_outcome_is_failed: (outcome: CheckOutcome) => boolean
  readonly check_outcome_is_ignored: (outcome: CheckOutcome) => boolean
  readonly check_outcome_reason: (outcome: CheckOutcome) => number
  readonly checked_entry_count: (entries: List<CheckedEntry>) => number
  readonly checked_entry_at: (entries: List<CheckedEntry>, index: number) => CheckedEntry
  readonly partition_checked_plans: (entries: List<CheckedEntry>) => List<CheckedPlanDecision>
  readonly checked_decision_count: (decisions: List<CheckedPlanDecision>) => number
  readonly checked_decision_at: (decisions: List<CheckedPlanDecision>, index: number) => CheckedPlanDecision
  readonly checked_decision_mutant: (decision: CheckedPlanDecision) => number
  readonly checked_decision_entry_index: (decision: CheckedPlanDecision) => number
  readonly checked_decision_reason: (decision: CheckedPlanDecision) => number
  readonly checked_decision_is_passed: (decision: CheckedPlanDecision) => boolean
  readonly checked_decision_is_failed: (decision: CheckedPlanDecision) => boolean
  readonly checked_decision_is_ignored: (decision: CheckedPlanDecision) => boolean

  readonly result_entry_id: (entry: ResultEntry) => number
  readonly result_entry_status: (entry: ResultEntry) => ResultStatus
  readonly result_entry_reason: (entry: ResultEntry) => number
  readonly entry_list_count: (entries: List<ResultEntry>) => number
  readonly entry_list_at: (entries: List<ResultEntry>, index: number) => ResultEntry
  readonly entry_occurrences: (entries: List<ResultEntry>, id: number) => number
  readonly entry_status_occurrences: (entries: List<ResultEntry>, id: number, status: ResultStatus) => number
  readonly entry_status_reason_occurrences: (entries: List<ResultEntry>, status: ResultStatus, reason: number) => number
  readonly settled_entry_occurrences: (entries: List<ResultEntry>, id: number) => number
  readonly settlements_of: (
    remembered: List<ResultEntry>,
    early: List<ResultEntry>,
    checked: List<ResultEntry>,
  ) => List<DominatorSettlement>
  readonly settlement_list_count: (settlements: List<DominatorSettlement>) => number
  readonly settlement_list_at: (settlements: List<DominatorSettlement>, index: number) => DominatorSettlement
  readonly settlement_id: (settlement: DominatorSettlement) => number
  readonly settlement_kind: (settlement: DominatorSettlement) => SettlementKind
  readonly settlement_status: (settlement: DominatorSettlement) => ResultStatus
  readonly settlement_reason: (settlement: DominatorSettlement) => number
  readonly settlement_occurrences: (settlements: List<DominatorSettlement>, id: number) => number
  readonly settlement_kind_occurrences: (
    settlements: List<DominatorSettlement>,
    id: number,
    kind: SettlementKind,
  ) => number
  readonly settlement_kind_status_occurrences: (
    settlements: List<DominatorSettlement>,
    id: number,
    kind: SettlementKind,
    status: ResultStatus,
  ) => number
  readonly settlement_kind_reason_occurrences: (
    settlements: List<DominatorSettlement>,
    id: number,
    kind: SettlementKind,
    reason: number,
  ) => number
  readonly ignored_reason_count: (results: List<ResultEntry>, reason: number) => number
  readonly status_tag: (status: ResultStatus) => number
  readonly settlement_kind_tag: (kind: SettlementKind) => number
  readonly add_if: (cond: boolean, n: number) => number
  readonly has_prior_killer_loop: (tests: List<TestInput>, prior_killers: List<number>) => boolean
  readonly first_prior_killer_id_loop: (tests: List<TestInput>, prior_killers: List<number>) => number
  readonly test_before_times: (time_less: boolean, at: number, ap: number, bt: number, bp: number) => boolean
  readonly test_before: (a: TestInput, b: TestInput) => boolean
  readonly insert_test: (item: TestInput, sorted: List<TestInput>) => List<TestInput>
  readonly sort_tests: (tests: List<TestInput>) => List<TestInput>
  readonly remove_killer_tests: (tests: List<TestInput>, has: boolean, killer: number) => List<TestInput>
  readonly test_ids_of: (tests: List<TestInput>) => List<number>
  readonly ordered_from_flags: (has: boolean, killer: number, tests: List<TestInput>) => List<number>
  readonly mutant_list_count: (mutants: List<MutantPlanInput>) => number
  readonly mutant_list_at: (mutants: List<MutantPlanInput>, index: number) => MutantPlanInput
  readonly mutant_is_covered: (mutant: MutantPlanInput) => boolean
  readonly check_missing_hit_count: (open: boolean, no_hit_count: boolean, covered: boolean) => boolean
  readonly mutant_missing_hit_count: (mutant: MutantPlanInput, static_present: boolean) => boolean
  readonly prepend_missing_id: (cond: boolean, id: number, rest_ids: List<number>) => List<number>
  readonly missing_ids_loop: (mutants: List<MutantPlanInput>, static_present: boolean) => List<number>
  readonly coverage_is_per_test: (coverage: CoverageAnalysis) => boolean
  readonly coverage_is_per_test_plan_uncovered: (
    coverage: CoverageAnalysis,
    is_static: boolean,
    tests: List<TestInput>,
  ) => boolean
  readonly place_carries: (id: number, status: ResultStatus) => MutantPlan
  readonly plan_ignored_static: (id: number) => MutantPlan
  readonly plan_no_coverage: (id: number) => MutantPlan
  readonly plan_covering_after_count: (
    has_any: boolean,
    id: number,
    prior_killers: List<number>,
    ordered: List<number>,
  ) => MutantPlan
  readonly ordered_covering_with_count: (
    id: number,
    prior_killers: List<number>,
    ordered: List<number>,
  ) => MutantPlan
  readonly plan_covering_run: (id: number, tests: List<TestInput>, prior_killers: List<number>) => MutantPlan
  readonly plan_whole_suite_with_filter: (
    id: number,
    has_filter: boolean,
    filter_tests: List<number>,
    prior_killers: List<number>,
  ) => MutantPlan
  readonly plan_whole_suite: (id: number, global_filter: GlobalFilter, prior_killers: List<number>) => MutantPlan
  readonly static_ignore_after_tests: (
    has_tests: boolean,
    id: number,
    covering_tests: List<TestInput>,
    prior_killers: List<number>,
  ) => MutantPlan
  readonly static_covered_plan: (
    id: number,
    global_filter: GlobalFilter,
    prior_killers: List<number>,
    ignore_static: boolean,
    covering_tests: List<TestInput>,
  ) => MutantPlan
  readonly decide_static_or_covering: (
    is_static: boolean,
    mutant: MutantPlanInput,
    command: PlanCommand,
  ) => MutantPlan
  readonly decide_open_static: (
    static_present: boolean,
    mutant: MutantPlanInput,
    command: PlanCommand,
  ) => MutantPlan
  readonly decide_after_uncovered: (
    uncovered: boolean,
    mutant: MutantPlanInput,
    command: PlanCommand,
  ) => MutantPlan
  readonly decide_open: (mutant: MutantPlanInput, command: PlanCommand) => MutantPlan
  readonly decide_after_closed: (
    closed: boolean,
    mutant: MutantPlanInput,
    command: PlanCommand,
  ) => MutantPlan
  readonly decide_plan_one: (mutant: MutantPlanInput, command: PlanCommand) => MutantPlan
  readonly plan_decisions_loop: (mutants: List<MutantPlanInput>, command: PlanCommand) => List<MutantPlan>
  readonly plan_by_missing: (missing: List<number>, command: PlanCommand) => PlanOutcome
  readonly checked_decision_for: (mutant: number, outcome: CheckOutcome, index: number) => CheckedPlanDecision
  readonly checked_decision_of: (entry: CheckedEntry, index: number) => CheckedPlanDecision
  readonly partition_loop: (entries: List<CheckedEntry>, index: number) => List<CheckedPlanDecision>
  readonly entry_status_match_loop: (entries: List<ResultEntry>, id: number, status_tok: number) => number
  readonly entry_status_reason_count_loop: (entries: List<ResultEntry>, status_tok: number, reason: number) => number
  readonly entry_status_reason_id_count_loop: (
    entries: List<ResultEntry>,
    id: number,
    status_tok: number,
    reason: number,
  ) => number
  readonly entry_status_reason_occurrences_for_id: (
    entries: List<ResultEntry>,
    id: number,
    status: ResultStatus,
    reason: number,
  ) => number
  readonly settled_entry_loop: (entries: List<ResultEntry>, id: number) => number
  readonly remembered_settlement: (entry: ResultEntry) => DominatorSettlement
  readonly remembered_settlements_loop: (entries: List<ResultEntry>) => List<DominatorSettlement>
  readonly early_settlement: (entry: ResultEntry) => DominatorSettlement
  readonly early_settlements_loop: (entries: List<ResultEntry>) => List<DominatorSettlement>
  readonly append_settlements: (
    left: List<DominatorSettlement>,
    right: List<DominatorSettlement>,
  ) => List<DominatorSettlement>
  readonly checked_settlement_for: (entry: ResultEntry, status: ResultStatus) => List<DominatorSettlement>
  readonly checked_settlement_list: (entry: ResultEntry) => List<DominatorSettlement>
  readonly checked_settlements_loop: (entries: List<ResultEntry>) => List<DominatorSettlement>
  readonly settlement_kind_count_loop: (
    settlements: List<DominatorSettlement>,
    id: number,
    kind_tok: number,
  ) => number
  readonly settlement_kind_status_count_loop: (
    settlements: List<DominatorSettlement>,
    id: number,
    kind_tok: number,
    status_tok: number,
  ) => number
  readonly settlement_kind_reason_count_loop: (
    settlements: List<DominatorSettlement>,
    id: number,
    kind_tok: number,
    reason: number,
  ) => number
  readonly ignored_reason_count_loop: (results: List<ResultEntry>, reason: number) => number
}

export default core
