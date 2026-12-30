// Types of the compiled reuse core. Nats are whole numbers below 2^48, the largest
// immediate a compiled Nat carries; the compiled module throws past that.

export type List<T> = { readonly $: 'Nil' } | { readonly $: 'Con'; readonly head: T; readonly tail: List<T> }

export type Evidence =
  | { readonly $: 'Absent' }
  | { readonly $: 'Present'; readonly token: number }

export type DryRunStaleReason =
  | { readonly $: 'StaleForced' }
  | { readonly $: 'StaleRootChanged' }
  | { readonly $: 'StaleRootUnrecorded' }
  | { readonly $: 'StaleNoPriorCoverage' }
  | { readonly $: 'StaleClosureUnavailable' }
  | { readonly $: 'StaleClosureChanged' }
  | { readonly $: 'StaleRunInputsChanged' }

export type DryRunPrior =
  | { readonly $: 'PriorNone' }
  | { readonly $: 'PriorOtherRoots' }
  | { readonly $: 'PriorUnrecordedRoot' }
  | {
      readonly $: 'PriorCurrentRoot'
      readonly closure: Evidence
      readonly run_inputs: number
    }

export interface DryRunReuseCommand {
  readonly $: 'DryRunReuseCommand'
  readonly prior: DryRunPrior
  readonly current_closure: Evidence
  readonly current_run_inputs: number
  readonly force: boolean
}

export type DryRunReuseDecision =
  | { readonly $: 'CoverageReused'; readonly closure: number }
  | { readonly $: 'CoverageStale'; readonly reason: DryRunStaleReason }

export type PriorFallback =
  | { readonly $: 'FallbackNone' }
  | { readonly $: 'FallbackOtherRoots' }
  | { readonly $: 'FallbackUnrecordedRoot' }

export interface PriorCandidate {
  readonly $: 'PriorCandidate'
  readonly closure: Evidence
  readonly run_inputs: number
}

export type PriorChoice =
  | { readonly $: 'ChoiceKept'; readonly index: number; readonly decision: DryRunReuseDecision }
  | { readonly $: 'ChoiceFallback'; readonly decision: DryRunReuseDecision }

export interface ClosureDigest {
  readonly $: 'ClosureDigest'
  readonly file: number
  readonly open: boolean
  readonly digest: Evidence
}

export type DigestScope =
  | { readonly $: 'CoveringTests' }
  | { readonly $: 'WholeSuite' }
  | { readonly $: 'EmptyClosure' }

export type MutantStatus =
  | { readonly $: 'StatusKilled' }
  | { readonly $: 'StatusSurvived' }
  | { readonly $: 'StatusNoCoverage' }
  | { readonly $: 'StatusCompileError' }
  | { readonly $: 'StatusRuntimeError' }
  | { readonly $: 'StatusTimeout' }
  | { readonly $: 'StatusIgnored' }
  | { readonly $: 'StatusPending' }

export type TimeoutKind =
  | { readonly $: 'TimeoutNone' }
  | { readonly $: 'TimeoutWallClock' }
  | { readonly $: 'TimeoutHitLimit' }

export type PriorRecord =
  | { readonly $: 'NoRecord' }
  | {
      readonly $: 'PriorRecord'
      readonly mutant: number
      readonly status: MutantStatus
      readonly timeout_kind: TimeoutKind
      readonly reproductions: number
      readonly has_subsumption: boolean
      readonly closure: Evidence
      readonly program: Evidence
      readonly engine: number
      readonly policy: number
      readonly run_inputs: number
    }

export interface MutantPrior {
  readonly $: 'MutantPrior'
  readonly mutant: number
  readonly static: boolean
  readonly has_subsumption: boolean
  readonly closure: Evidence
  readonly records: List<PriorRecord>
}

export interface DiffInputs {
  readonly $: 'DiffInputs'
  readonly engine: number
  readonly policy: number
  readonly run_inputs: number
  readonly program: Evidence
  readonly closure_analysis_failed: boolean
  readonly force: boolean
  readonly flaky: List<number>
}

export interface DiffCommand {
  readonly $: 'DiffCommand'
  readonly inputs: DiffInputs
  readonly mutants: List<MutantPrior>
}

export type RefusalReason =
  | { readonly $: 'RefusalSemanticsChanged' }
  | { readonly $: 'RefusalPolicyChanged' }
  | { readonly $: 'RefusalRunInputsChanged' }
  | { readonly $: 'RefusalClosureChanged' }
  | { readonly $: 'RefusalClosureAnalysisFailed' }
  | { readonly $: 'RefusalProgramChanged' }
  | { readonly $: 'RefusalFlakyDependency' }
  | { readonly $: 'RefusalTimeoutUnreproduced' }
  | { readonly $: 'RefusalNoPriorRecord' }
  | { readonly $: 'RefusalDecidedPerRun' }

export type MutantDecision =
  | { readonly $: 'MutantRemembered'; readonly record: number }
  | { readonly $: 'MutantToRun'; readonly refusal: RefusalReason }

declare const core: {
  readonly evidence_equal: (left: Evidence, right: Evidence) => boolean
  readonly evidence_present: (evidence: Evidence) => boolean
  readonly evidence_token: (evidence: Evidence) => number

  readonly prior_under_current_root: (prior: DryRunPrior) => boolean
  readonly prior_under_other_roots: (prior: DryRunPrior) => boolean
  readonly prior_root_unrecorded: (prior: DryRunPrior) => boolean
  readonly prior_no_coverage: (prior: DryRunPrior) => boolean
  readonly prior_closure: (prior: DryRunPrior) => Evidence
  readonly prior_run_inputs: (prior: DryRunPrior) => number

  readonly command_prior: (command: DryRunReuseCommand) => DryRunPrior
  readonly command_closure: (command: DryRunReuseCommand) => Evidence
  readonly command_run_inputs: (command: DryRunReuseCommand) => number
  readonly command_forced: (command: DryRunReuseCommand) => boolean

  readonly decide_dry_run_reuse: (command: DryRunReuseCommand) => DryRunReuseDecision
  readonly reuse_accepted: (decision: DryRunReuseDecision) => boolean
  readonly reused_closure: (decision: DryRunReuseDecision) => number
  readonly stale_reason_is: (decision: DryRunReuseDecision, reason: DryRunStaleReason) => boolean

  readonly candidate_closure: (candidate: PriorCandidate) => Evidence
  readonly candidate_run_inputs: (candidate: PriorCandidate) => number
  readonly candidate_decision: (
    candidate: PriorCandidate,
    current_closure: Evidence,
    current_run_inputs: number,
    force: boolean,
  ) => DryRunReuseDecision
  readonly candidate_accepted: (
    candidate: PriorCandidate,
    current_closure: Evidence,
    current_run_inputs: number,
    force: boolean,
  ) => boolean
  readonly fallback_decision: (
    fallback: PriorFallback,
    current_closure: Evidence,
    current_run_inputs: number,
    force: boolean,
  ) => DryRunReuseDecision
  readonly candidate_count: (candidates: List<PriorCandidate>) => number
  readonly candidate_at: (candidates: List<PriorCandidate>, index: number) => PriorCandidate
  readonly first_accepted_index: (
    candidates: List<PriorCandidate>,
    current_closure: Evidence,
    current_run_inputs: number,
    force: boolean,
  ) => number
  readonly any_candidate_accepted: (
    candidates: List<PriorCandidate>,
    current_closure: Evidence,
    current_run_inputs: number,
    force: boolean,
  ) => boolean
  readonly choose_prior: (
    candidates: List<PriorCandidate>,
    fallback: PriorFallback,
    current_closure: Evidence,
    current_run_inputs: number,
    force: boolean,
  ) => PriorChoice
  readonly choice_decision: (choice: PriorChoice) => DryRunReuseDecision
  readonly choice_index: (choice: PriorChoice) => number
  readonly choice_is_kept: (choice: PriorChoice) => boolean

  readonly closure_entry_digest: (project_digest: number, closure: ClosureDigest) => Evidence
  readonly covering_entry_digest: (
    project_digest: number,
    closures: List<ClosureDigest>,
    file: number,
  ) => Evidence
  readonly mutant_digest_scope: (static_count: Evidence, covering_count: number) => DigestScope
  readonly prior_killed_by_kept: (
    digests_failed: boolean,
    has_killed_by: boolean,
    record_closure: Evidence,
    current_closure: Evidence,
  ) => boolean

  readonly inputs_engine: (inputs: DiffInputs) => number
  readonly inputs_policy: (inputs: DiffInputs) => number
  readonly inputs_run_inputs: (inputs: DiffInputs) => number
  readonly inputs_program: (inputs: DiffInputs) => Evidence
  readonly inputs_closure_analysis_failed: (inputs: DiffInputs) => boolean
  readonly inputs_force: (inputs: DiffInputs) => boolean
  readonly inputs_flaky: (inputs: DiffInputs) => List<number>
  readonly command_inputs: (command: DiffCommand) => DiffInputs

  readonly mutant_id: (mutant: MutantPrior) => number
  readonly mutant_is_static: (mutant: MutantPrior) => boolean
  readonly mutant_subsumed: (mutant: MutantPrior) => boolean
  readonly mutant_closure: (mutant: MutantPrior) => Evidence
  readonly mutant_records: (mutant: MutantPrior) => List<PriorRecord>

  readonly record_mutant: (record: PriorRecord) => number
  readonly record_closure: (record: PriorRecord) => Evidence
  readonly record_program: (record: PriorRecord) => Evidence
  readonly record_engine: (record: PriorRecord) => number
  readonly record_policy: (record: PriorRecord) => number
  readonly record_run_inputs: (record: PriorRecord) => number

  readonly status_is_remembered: (status: MutantStatus) => boolean
  readonly record_is_compile_error: (record: PriorRecord) => boolean
  readonly record_is_unreproduced_timeout: (record: PriorRecord) => boolean
  readonly record_is_reusable: (record: PriorRecord) => boolean
  readonly record_matches: (inputs: DiffInputs, mutant: MutantPrior, record: PriorRecord) => boolean
  readonly flaky_dependent: (inputs: DiffInputs, mutant: MutantPrior) => boolean
  readonly refusal_for_record: (
    inputs: DiffInputs,
    mutant: MutantPrior,
    record: PriorRecord,
  ) => RefusalReason

  readonly records_count: (mutant: MutantPrior) => number
  readonly record_at: (mutant: MutantPrior, index: number) => PriorRecord
  readonly last_record: (mutant: MutantPrior) => PriorRecord
  readonly refusal_for_mutant: (inputs: DiffInputs, mutant: MutantPrior) => RefusalReason
  readonly decided_per_run: (mutant: MutantPrior) => boolean
  readonly final_refusal: (inputs: DiffInputs, mutant: MutantPrior) => RefusalReason
  readonly newest_matching_index: (inputs: DiffInputs, mutant: MutantPrior) => number
  readonly can_remember: (inputs: DiffInputs, mutant: MutantPrior) => boolean
  readonly decide_mutant: (inputs: DiffInputs, mutant: MutantPrior) => MutantDecision

  readonly command_mutant_count: (command: DiffCommand) => number
  readonly mutant_at: (command: DiffCommand, index: number) => MutantPrior
  readonly decide_incremental_diff: (command: DiffCommand) => List<MutantDecision>
  readonly decisions_count: (decisions: List<MutantDecision>) => number
  readonly decision_at: (decisions: List<MutantDecision>, index: number) => MutantDecision
  readonly decision_remembered: (decision: MutantDecision) => boolean
  readonly remembered_index: (decision: MutantDecision) => number
  readonly decision_refuses: (decision: MutantDecision, reason: RefusalReason) => boolean
}

export default core
