# The pure rules that decide when an earlier mutation run or dry-run may be reused.
# Every string the host compares (paths, digests, ids, policies) is mapped to a Nat token before it reaches
# this core, and an evidence value that was never recorded is Absent. The host only maps strings and
# numbers, decodes schemas, reads files and hashes bytes.

import Base

# ---------- Evidence ----------

# A recorded digest or token: absent when nothing was recorded, present with the host's token otherwise.
# EXTERNAL_INPUT
type Evidence is Data:
  Absent{}
  Present{token: Nat}

# Whether both evidences are present with equal tokens; two absent evidences are not present-equal.
def present_equal(+left: Evidence, +right: Evidence) -> Bool:
  match left right:
    case Present{+a} Present{+b}:
      Nat.is_eq(a, b)
    case Absent{} _:
      False{}
    case Present{_} Absent{}:
      False{}

# A Bool choice helper that picks the first value when the condition holds, else the second.
def choose_nat(cond: Bool, +a: Nat, +b: Nat) -> Nat:
  match cond:
    case True{}:
      a
    case False{}:
      b

# Whether two evidences are equal: both absent, or both present with the same token. An absent evidence
# is never equal to a present one.
def evidence_equal(+left: Evidence, +right: Evidence) -> Bool:
  match left right:
    case Absent{} Absent{}:
      True{}
    case Absent{} Present{_}:
      False{}
    case Present{_} Absent{}:
      False{}
    case Present{+a} Present{+b}:
      Nat.is_eq(a, b)

# Whether the evidence is present.
def evidence_present(+evidence: Evidence) -> Bool:
  match evidence:
    case Absent{}:
      False{}
    case Present{_}:
      True{}

# The token of a present evidence, or zero when it is absent.
def evidence_token(+evidence: Evidence) -> Nat:
  match evidence:
    case Absent{}:
      0n
    case Present{+token}:
      token

# ---------- Dry-run coverage reuse ----------

# Why persisted dry-run coverage is not reused.
type DryRunStaleReason is Data:
  StaleForced{}
  StaleRootChanged{}
  StaleRootUnrecorded{}
  StaleNoPriorCoverage{}
  StaleClosureUnavailable{}
  StaleClosureChanged{}
  StaleRunInputsChanged{}

# The saved coverage prior: none, one recorded under other roots, one with no recorded root, or one
# recorded under the current root with its test-closure evidence and run-inputs token.
# EXTERNAL_INPUT
type DryRunPrior is Data:
  PriorNone{}
  PriorOtherRoots{}
  PriorUnrecordedRoot{}
  PriorCurrentRoot{closure: Evidence, run_inputs: Nat}

# The input to the dry-run reuse decision. `current_closure` is Absent when the current closure analysis
# produced no digest.
# EXTERNAL_INPUT
type DryRunReuseCommand is Data:
  DryRunReuseCommand{prior: DryRunPrior, current_closure: Evidence, current_run_inputs: Nat, force: Bool}

# The decision: reuse the coverage for the current closure token, or run the dry run naming why.
type DryRunReuseDecision is Data:
  CoverageReused{closure: Nat}
  CoverageStale{reason: DryRunStaleReason}

# Whether the prior is recorded under the current root.
def prior_under_current_root(+prior: DryRunPrior) -> Bool:
  match prior:
    case PriorCurrentRoot{_, _}:
      True{}
    case PriorNone{}:
      False{}
    case PriorOtherRoots{}:
      False{}
    case PriorUnrecordedRoot{}:
      False{}

# Whether the prior is recorded under other roots.
def prior_under_other_roots(+prior: DryRunPrior) -> Bool:
  match prior:
    case PriorOtherRoots{}:
      True{}
    case PriorNone{}:
      False{}
    case PriorUnrecordedRoot{}:
      False{}
    case PriorCurrentRoot{_, _}:
      False{}

# Whether the prior has no recorded root.
def prior_root_unrecorded(+prior: DryRunPrior) -> Bool:
  match prior:
    case PriorUnrecordedRoot{}:
      True{}
    case PriorNone{}:
      False{}
    case PriorOtherRoots{}:
      False{}
    case PriorCurrentRoot{_, _}:
      False{}

# Whether the prior is absent.
def prior_no_coverage(+prior: DryRunPrior) -> Bool:
  match prior:
    case PriorNone{}:
      True{}
    case PriorOtherRoots{}:
      False{}
    case PriorUnrecordedRoot{}:
      False{}
    case PriorCurrentRoot{_, _}:
      False{}

# The prior's test-closure evidence, or Absent when the prior carries none.
def prior_closure(+prior: DryRunPrior) -> Evidence:
  match prior:
    case PriorCurrentRoot{+closure, _}:
      closure
    case PriorNone{}:
      Absent{}
    case PriorOtherRoots{}:
      Absent{}
    case PriorUnrecordedRoot{}:
      Absent{}

# The prior's run-inputs token, or zero when the prior carries none.
def prior_run_inputs(+prior: DryRunPrior) -> Nat:
  match prior:
    case PriorCurrentRoot{_, +run_inputs}:
      run_inputs
    case PriorNone{}:
      0n
    case PriorOtherRoots{}:
      0n
    case PriorUnrecordedRoot{}:
      0n

# The prior of a command.
def command_prior(+command: DryRunReuseCommand) -> DryRunPrior:
  match command:
    case DryRunReuseCommand{+prior, _, _, _}:
      prior

# The current test-closure evidence of a command.
def command_closure(+command: DryRunReuseCommand) -> Evidence:
  match command:
    case DryRunReuseCommand{_, +current_closure, _, _}:
      current_closure

# The current run-inputs token of a command.
def command_run_inputs(+command: DryRunReuseCommand) -> Nat:
  match command:
    case DryRunReuseCommand{_, _, +current_run_inputs, _}:
      current_run_inputs

# Whether the command forces a fresh dry run.
def command_forced(+command: DryRunReuseCommand) -> Bool:
  match command:
    case DryRunReuseCommand{_, _, _, +force}:
      force

# The decision once the prior and current closure tokens are equal.
def dry_run_inputs_equal(+current_token: Nat, +prior_run_inputs: Nat, +current_run_inputs: Nat) -> DryRunReuseDecision:
  Bool.pick(DryRunReuseDecision, Nat.is_eq(prior_run_inputs, current_run_inputs),
    CoverageReused{current_token},
    CoverageStale{StaleRunInputsChanged{}})

# The decision once the prior and current closure tokens are both present, before checking run inputs.
def dry_run_closures_present(+prior_token: Nat, +current_token: Nat, +prior_run_inputs: Nat, +current_run_inputs: Nat) -> DryRunReuseDecision:
  Bool.pick(DryRunReuseDecision, Nat.is_eq(prior_token, current_token),
    dry_run_inputs_equal(current_token, prior_run_inputs, current_run_inputs),
    CoverageStale{StaleClosureChanged{}})

# The decision for a prior recorded under the current root: force first, then closure presence and
# equality, then run-inputs equality.
def decide_current_root(+force: Bool, +current_closure: Evidence, +prior_closure: Evidence, +current_run_inputs: Nat, +prior_run_inputs: Nat) -> DryRunReuseDecision:
  match force:
    case True{}:
      CoverageStale{StaleForced{}}
    case False{}:
      match current_closure:
        case Absent{}:
          CoverageStale{StaleClosureUnavailable{}}
        case Present{+c}:
          match prior_closure:
            case Absent{}:
              CoverageStale{StaleClosureUnavailable{}}
            case Present{+p}:
              dry_run_closures_present(p, c, prior_run_inputs, current_run_inputs)

# Decide whether the saved dry-run coverage is reused. A prior under other roots is stale with rootChanged
# whatever force and digests say; a prior with no recorded root is stale with rootUnrecorded; no prior is
# stale with forced when force holds and noPriorCoverage otherwise. Under the current root, force is stale
# with forced; otherwise both the prior and the current test-closure evidence must be present (a missing
# one is stale with closureUnavailable), then equal (unequal is stale with closureChanged), then the
# run-inputs tokens equal (unequal is stale with runInputsChanged), and only then is the coverage reused
# for the current closure token.
def decide_dry_run_reuse(+command: DryRunReuseCommand) -> DryRunReuseDecision:
  match command:
    case DryRunReuseCommand{+prior, +current_closure, +current_run_inputs, +force}:
      match prior:
        case PriorOtherRoots{}:
          CoverageStale{StaleRootChanged{}}
        case PriorUnrecordedRoot{}:
          CoverageStale{StaleRootUnrecorded{}}
        case PriorNone{}:
          match force:
            case True{}:
              CoverageStale{StaleForced{}}
            case False{}:
              CoverageStale{StaleNoPriorCoverage{}}
        case PriorCurrentRoot{+prior_closure, +prior_run_inputs}:
          decide_current_root(force, current_closure, prior_closure, current_run_inputs, prior_run_inputs)

# Reflexivity of Nat token equality.
def nat_is_eq_refl(+a: Nat) -> {Nat.is_eq(a, a) == True{} : Bool}:
  match a:
    case 0n:
      {==}
    case 1n+p:
      nat_is_eq_refl(p)

# Reuse holds when the prior and current closure tokens and run inputs are all equal under the current
# root and force is off.
def dry_run_reuse_refl(+tok: Nat, +inputs: Nat) -> {decide_dry_run_reuse(DryRunReuseCommand{PriorCurrentRoot{Present{tok}, inputs}, Present{tok}, inputs, False{}}) == CoverageReused{tok} : DryRunReuseDecision}:
  +hTok = Equal.sym(Bool, Nat.is_eq(tok, tok), True{}, nat_is_eq_refl(tok))
  %hTok : {Bool.pick(DryRunReuseDecision, _, Bool.pick(DryRunReuseDecision, Cmp.is_eq(Nat.cmp(inputs, inputs)), CoverageReused{tok}, CoverageStale{StaleRunInputsChanged{}}), CoverageStale{StaleClosureChanged{}}) == CoverageReused{tok} : DryRunReuseDecision}
  +hIn = Equal.sym(Bool, Nat.is_eq(inputs, inputs), True{}, nat_is_eq_refl(inputs))
  %hIn : {Bool.pick(DryRunReuseDecision, _, CoverageReused{tok}, CoverageStale{StaleRunInputsChanged{}}) == CoverageReused{tok} : DryRunReuseDecision}
  {==}

# Whether the decision reuses the prior coverage.
def reuse_accepted(+decision: DryRunReuseDecision) -> Bool:
  match decision:
    case CoverageReused{_}:
      True{}
    case CoverageStale{_}:
      False{}

# The reused closure token, or zero when the decision is stale.
def reused_closure(+decision: DryRunReuseDecision) -> Nat:
  match decision:
    case CoverageReused{+closure}:
      closure
    case CoverageStale{_}:
      0n

# The order in which dry-run stale reasons are distinguished.
def stale_reason_rank(+reason: DryRunStaleReason) -> Nat:
  match reason:
    case StaleForced{}:
      0n
    case StaleRootChanged{}:
      1n
    case StaleRootUnrecorded{}:
      2n
    case StaleNoPriorCoverage{}:
      3n
    case StaleClosureUnavailable{}:
      4n
    case StaleClosureChanged{}:
      5n
    case StaleRunInputsChanged{}:
      6n

# Whether the decision is stale for the given reason.
def stale_reason_is(+decision: DryRunReuseDecision, +reason: DryRunStaleReason) -> Bool:
  match decision:
    case CoverageStale{+actual}:
      Nat.is_eq(stale_reason_rank(actual), stale_reason_rank(reason))
    case CoverageReused{_}:
      False{}

# ---------- Choosing among kept dry-run coverage candidates ----------

# The fallback prior when no kept candidate exists.
# EXTERNAL_INPUT
type PriorFallback is Data:
  FallbackNone{}
  FallbackOtherRoots{}
  FallbackUnrecordedRoot{}

# One kept prior coverage candidate recorded under the current root.
# EXTERNAL_INPUT
type PriorCandidate is Data:
  PriorCandidate{closure: Evidence, run_inputs: Nat}

# The chosen prior: a kept candidate at `index` of the kept list, or the fallback decision when no
# candidate is kept.
type PriorChoice is Data:
  ChoiceKept{index: Nat, decision: DryRunReuseDecision}
  ChoiceFallback{decision: DryRunReuseDecision}

# The candidate's closure evidence.
def candidate_closure(+candidate: PriorCandidate) -> Evidence:
  match candidate:
    case PriorCandidate{+closure, _}:
      closure

# The candidate's run-inputs token.
def candidate_run_inputs(+candidate: PriorCandidate) -> Nat:
  match candidate:
    case PriorCandidate{_, +run_inputs}:
      run_inputs

# The decision for one kept candidate: the dry-run reuse decision with that candidate as the
# current-root prior.
def candidate_decision(+candidate: PriorCandidate, +current_closure: Evidence, +current_run_inputs: Nat, +force: Bool) -> DryRunReuseDecision:
  match candidate:
    case PriorCandidate{+closure, +run_inputs}:
      decide_dry_run_reuse(DryRunReuseCommand{PriorCurrentRoot{closure, run_inputs}, current_closure, current_run_inputs, force})

# Whether the candidate would be reused.
def candidate_accepted(+candidate: PriorCandidate, +current_closure: Evidence, +current_run_inputs: Nat, +force: Bool) -> Bool:
  reuse_accepted(candidate_decision(candidate, current_closure, current_run_inputs, force))

# The decision for the fallback prior.
def fallback_decision(+fallback: PriorFallback, +current_closure: Evidence, +current_run_inputs: Nat, +force: Bool) -> DryRunReuseDecision:
  match fallback:
    case FallbackNone{}:
      decide_dry_run_reuse(DryRunReuseCommand{PriorNone{}, current_closure, current_run_inputs, force})
    case FallbackOtherRoots{}:
      decide_dry_run_reuse(DryRunReuseCommand{PriorOtherRoots{}, current_closure, current_run_inputs, force})
    case FallbackUnrecordedRoot{}:
      decide_dry_run_reuse(DryRunReuseCommand{PriorUnrecordedRoot{}, current_closure, current_run_inputs, force})

# How many candidates the list holds.
def candidate_count(+candidates: +List<PriorCandidate>) -> Nat:
  match candidates:
    case Nil{}:
      0n
    case _ <> (+rest):
      Nat.add(1n, candidate_count(rest))

# The candidate at the 0-based index, or a candidate with Absent closure and zero run inputs when the
# index is past the end.
def candidate_at(+candidates: +List<PriorCandidate>, +index: Nat) -> PriorCandidate:
  match candidates:
    case Nil{}:
      PriorCandidate{Absent{}, 0n}
    case (+candidate) <> (+rest):
      match index:
        case 0n:
          candidate
        case 1n+p:
          candidate_at(rest, p)

# The 0-based index of the first candidate that would be reused in candidate order, or candidate_count
# when none is reused.
def first_accepted_loop(+candidates: +List<PriorCandidate>, +current_closure: Evidence, +current_run_inputs: Nat, +force: Bool, +index: Nat) -> Nat:
  match candidates:
    case Nil{}:
      index
    case (+candidate) <> (+rest):
      +accepted = candidate_accepted(candidate, current_closure, current_run_inputs, force)
      step : Unit -> Nat = Bool.pick(Unit -> Nat, accepted,
        _ => index,
        _ => first_accepted_loop(rest, current_closure, current_run_inputs, force, Nat.add(index, 1n)))
      step(Unit{})

# The 0-based index of the first candidate that would be reused in candidate order, or candidate_count
# when none is reused.
def first_accepted_index(+candidates: +List<PriorCandidate>, +current_closure: Evidence, +current_run_inputs: Nat, +force: Bool) -> Nat:
  first_accepted_loop(candidates, current_closure, current_run_inputs, force, 0n)

# Whether any candidate would be reused.
def any_candidate_accepted(+candidates: +List<PriorCandidate>, +current_closure: Evidence, +current_run_inputs: Nat, +force: Bool) -> Bool:
  match candidates:
    case Nil{}:
      False{}
    case (+candidate) <> (+rest):
      +accepted = candidate_accepted(candidate, current_closure, current_run_inputs, force)
      step : Unit -> Bool = Bool.pick(Unit -> Bool, accepted,
        _ => True{},
        _ => any_candidate_accepted(rest, current_closure, current_run_inputs, force))
      step(Unit{})

# Choose the prior from a non-empty candidate list.
def choose_prior_nonempty(+candidates: +List<PriorCandidate>, +count: Nat, +fallback: PriorFallback, +current_closure: Evidence, +current_run_inputs: Nat, +force: Bool) -> PriorChoice:
  +accepted = first_accepted_index(candidates, current_closure, current_run_inputs, force)
  +idx = choose_nat(Nat.is_lt(accepted, count), accepted, 0n)
  ChoiceKept{idx, candidate_decision(candidate_at(candidates, idx), current_closure, current_run_inputs, force)}

# Choose the prior dispatch on whether the candidate list is empty.
def choose_prior_step(+nonempty: Bool, +candidates: +List<PriorCandidate>, +count: Nat, +fallback: PriorFallback, +current_closure: Evidence, +current_run_inputs: Nat, +force: Bool) -> PriorChoice:
  match nonempty:
    case False{}:
      ChoiceFallback{fallback_decision(fallback, current_closure, current_run_inputs, force)}
    case True{}:
      choose_prior_nonempty(candidates, count, fallback, current_closure, current_run_inputs, force)

# Choose the prior: the first kept candidate (lowest index) whose decision reuses it; else the first kept
# candidate and its decision; else the fallback decision when no candidate is kept.
def choose_prior(+candidates: +List<PriorCandidate>, +fallback: PriorFallback, +current_closure: Evidence, +current_run_inputs: Nat, +force: Bool) -> PriorChoice:
  +count = candidate_count(candidates)
  choose_prior_step(Nat.is_gt(count, 0n), candidates, count, fallback, current_closure, current_run_inputs, force)

# The decision of a prior choice.
def choice_decision(+choice: PriorChoice) -> DryRunReuseDecision:
  match choice:
    case ChoiceKept{_, +decision}:
      decision
    case ChoiceFallback{+decision}:
      decision

# The index of the chosen kept candidate, or zero for a fallback choice.
def choice_index(+choice: PriorChoice) -> Nat:
  match choice:
    case ChoiceKept{+index, _}:
      index
    case ChoiceFallback{_}:
      0n

# Whether the choice is a kept candidate.
def choice_is_kept(+choice: PriorChoice) -> Bool:
  match choice:
    case ChoiceKept{_, _}:
      True{}
    case ChoiceFallback{_}:
      False{}

# ---------- Closure evidence for the incremental reuse key ----------

# One test-file import closure. `open` says the closure reaches code outside the scanned files.
# EXTERNAL_INPUT
type ClosureDigest is Data:
  ClosureDigest{file: Nat, open: Bool, digest: Evidence}

# Which closure bytes feed one mutant's digest.
# EXTERNAL_INPUT
type DigestScope is Data:
  CoveringTests{}
  WholeSuite{}
  EmptyClosure{}

# The digest evidence for one closure: Present{project_digest} when the closure is open, else its own
# digest evidence.
def closure_entry_digest(+project_digest: Nat, +closure: ClosureDigest) -> Evidence:
  match closure:
    case ClosureDigest{_, +open, +digest}:
      match open:
        case True{}:
          Present{project_digest}
        case False{}:
          digest

# Fold over the closure list keeping the entry of the last closure whose file matches.
def covering_entry_loop(+project_digest: Nat, +closures: +List<ClosureDigest>, +file: Nat, +acc: Evidence) -> Evidence:
  match closures:
    case Nil{}:
      acc
    case ClosureDigest{+f, +open, +digest} <> (+rest):
      +entry = closure_entry_digest(project_digest, ClosureDigest{f, open, digest})
      covering_entry_loop(project_digest, rest, file, Bool.pick(Evidence, Nat.is_eq(f, file), entry, acc))

# The digest evidence for one covering test file: the closure entry digest of the last closure in the
# list whose file token equals `file`, when one exists; otherwise Present{project_digest}.
def covering_entry_digest(+project_digest: Nat, +closures: +List<ClosureDigest>, +file: Nat) -> Evidence:
  covering_entry_loop(project_digest, closures, file, Present{project_digest})

# The digest scope for a present static count once its positivity is known.
def digest_scope_static_positive(+positive: Bool) -> DigestScope:
  match positive:
    case True{}:
      WholeSuite{}
    case False{}:
      EmptyClosure{}

# The digest scope for a non-positive covering count, from the static coverage evidence.
def digest_scope_static(+static_count: Evidence) -> DigestScope:
  match static_count:
    case Absent{}:
      WholeSuite{}
    case Present{+count}:
      digest_scope_static_positive(Nat.is_gt(count, 0n))

# The digest scope once covering-count positivity is known.
def digest_scope_of(+covering_positive: Bool, +static_count: Evidence) -> DigestScope:
  match covering_positive:
    case True{}:
      CoveringTests{}
    case False{}:
      digest_scope_static(static_count)

# The digest scope for one mutant: covering tests when covering_count is positive; else the whole suite
# when the static coverage count is Absent (no static coverage map) or present with a positive count;
# else the empty closure.
def mutant_digest_scope(+static_count: Evidence, +covering_count: Nat) -> DigestScope:
  digest_scope_of(Nat.is_gt(covering_count, 0n), static_count)

# Whether a prior record's killedBy list may be carried forward: the closure digests must not have failed,
# a killedBy list must be present, and the record and current closure evidence must both be present and
# equal.
def prior_killed_by_kept(+digests_failed: Bool, +has_killed_by: Bool, +record_closure: Evidence, +current_closure: Evidence) -> Bool:
  match digests_failed:
    case True{}:
      False{}
    case False{}:
      match has_killed_by:
        case False{}:
          False{}
        case True{}:
          present_equal(record_closure, current_closure)

# ---------- Incremental diff reuse ----------

# A mutant status as the reuse rule distinguishes it.
# EXTERNAL_INPUT
type MutantStatus is Data:
  StatusKilled{}
  StatusSurvived{}
  StatusNoCoverage{}
  StatusCompileError{}
  StatusRuntimeError{}
  StatusTimeout{}
  StatusIgnored{}
  StatusPending{}

# How a prior Timeout ended.
# EXTERNAL_INPUT
type TimeoutKind is Data:
  TimeoutNone{}
  TimeoutWallClock{}
  TimeoutHitLimit{}

# One recorded prior result for one mutant. `reproductions` is zero when none was recorded.
# EXTERNAL_INPUT
type PriorRecord is Data:
  NoRecord{}
  PriorRecord{mutant: Nat, status: MutantStatus, timeout_kind: TimeoutKind, reproductions: Nat, has_subsumption: Bool, closure: Evidence, program: Evidence, engine: Nat, policy: Nat, run_inputs: Nat}

# One current mutant with the prior records recorded for its mutant token, oldest first.
# EXTERNAL_INPUT
type MutantPrior is Data:
  MutantPrior{mutant: Nat, static: Bool, has_subsumption: Bool, closure: Evidence, records: +List<PriorRecord>}

# The run-wide inputs of the incremental diff decision.
# EXTERNAL_INPUT
type DiffInputs is Data:
  DiffInputs{engine: Nat, policy: Nat, run_inputs: Nat, program: Evidence, closure_analysis_failed: Bool, force: Bool, flaky: +List<Nat>}

# The incremental diff command: the run-wide inputs and the current mutants in order.
# EXTERNAL_INPUT
type DiffCommand is Data:
  DiffCommand{inputs: DiffInputs, mutants: +List<MutantPrior>}

# Why a mutant is run instead of remembered.
type RefusalReason is Data:
  RefusalSemanticsChanged{}
  RefusalPolicyChanged{}
  RefusalRunInputsChanged{}
  RefusalClosureChanged{}
  RefusalClosureAnalysisFailed{}
  RefusalProgramChanged{}
  RefusalFlakyDependency{}
  RefusalTimeoutUnreproduced{}
  RefusalNoPriorRecord{}
  RefusalDecidedPerRun{}

# What to do with one current mutant: remember the record at `record` (0-based index in its records), or
# run it naming why.
type MutantDecision is Data:
  MutantRemembered{record: Nat}
  MutantToRun{refusal: RefusalReason}

# ---------- Incremental diff accessors ----------

# The input fields of the diff rule.
def inputs_engine(+inputs: DiffInputs) -> Nat:
  match inputs:
    case DiffInputs{+engine, _, _, _, _, _, _}:
      engine

def inputs_policy(+inputs: DiffInputs) -> Nat:
  match inputs:
    case DiffInputs{_, +policy, _, _, _, _, _}:
      policy

def inputs_run_inputs(+inputs: DiffInputs) -> Nat:
  match inputs:
    case DiffInputs{_, _, +run_inputs, _, _, _, _}:
      run_inputs

def inputs_program(+inputs: DiffInputs) -> Evidence:
  match inputs:
    case DiffInputs{_, _, _, +program, _, _, _}:
      program

def inputs_closure_analysis_failed(+inputs: DiffInputs) -> Bool:
  match inputs:
    case DiffInputs{_, _, _, _, +failed, _, _}:
      failed

def inputs_force(+inputs: DiffInputs) -> Bool:
  match inputs:
    case DiffInputs{_, _, _, _, _, +force, _}:
      force

def inputs_flaky(+inputs: DiffInputs) -> +List<Nat>:
  match inputs:
    case DiffInputs{_, _, _, _, _, _, +flaky}:
      flaky

# The inputs of a command.
def command_inputs(+command: DiffCommand) -> DiffInputs:
  match command:
    case DiffCommand{+inputs, _}:
      inputs

# The current mutant fields.
def mutant_id(+mutant: MutantPrior) -> Nat:
  match mutant:
    case MutantPrior{+mutant, _, _, _, _}:
      mutant

def mutant_is_static(+mutant: MutantPrior) -> Bool:
  match mutant:
    case MutantPrior{_, +static, _, _, _}:
      static

def mutant_subsumed(+mutant: MutantPrior) -> Bool:
  match mutant:
    case MutantPrior{_, _, +has_subsumption, _, _}:
      has_subsumption

def mutant_closure(+mutant: MutantPrior) -> Evidence:
  match mutant:
    case MutantPrior{_, _, _, +closure, _}:
      closure

def mutant_records(+mutant: MutantPrior) -> +List<PriorRecord>:
  match mutant:
    case MutantPrior{_, _, _, _, +records}:
      records

# The prior record fields. On NoRecord every evidence is Absent and every token is zero.
def record_mutant(+record: PriorRecord) -> Nat:
  match record:
    case NoRecord{}:
      0n
    case PriorRecord{+mutant, _, _, _, _, _, _, _, _, _}:
      mutant

def record_closure(+record: PriorRecord) -> Evidence:
  match record:
    case NoRecord{}:
      Absent{}
    case PriorRecord{_, _, _, _, _, +closure, _, _, _, _}:
      closure

def record_program(+record: PriorRecord) -> Evidence:
  match record:
    case NoRecord{}:
      Absent{}
    case PriorRecord{_, _, _, _, _, _, +program, _, _, _}:
      program

def record_engine(+record: PriorRecord) -> Nat:
  match record:
    case NoRecord{}:
      0n
    case PriorRecord{_, _, _, _, _, _, _, +engine, _, _}:
      engine

def record_policy(+record: PriorRecord) -> Nat:
  match record:
    case NoRecord{}:
      0n
    case PriorRecord{_, _, _, _, _, _, _, _, +policy, _}:
      policy

def record_run_inputs(+record: PriorRecord) -> Nat:
  match record:
    case NoRecord{}:
      0n
    case PriorRecord{_, _, _, _, _, _, _, _, _, +run_inputs}:
      run_inputs

# ---------- Incremental diff helpers ----------

# Whether the token occurs in the list.
def contains_nat(+xs: +List<Nat>, +key: Nat) -> Bool:
  match xs:
    case Nil{}:
      False{}
    case (+x) <> (+rest):
      Bool.pick(Bool, Nat.is_eq(x, key), True{}, contains_nat(rest, key))

# Whether the list is non-empty.
def nat_list_has(+xs: +List<Nat>) -> Bool:
  match xs:
    case Nil{}:
      False{}
    case _ <> (+rest):
      True{}

# Whether the status is one a prior result can be remembered under: Killed, Survived, NoCoverage,
# CompileError, Timeout, Ignored.
def status_is_remembered(+status: MutantStatus) -> Bool:
  match status:
    case StatusKilled{}:
      True{}
    case StatusSurvived{}:
      True{}
    case StatusNoCoverage{}:
      True{}
    case StatusCompileError{}:
      True{}
    case StatusRuntimeError{}:
      False{}
    case StatusTimeout{}:
      True{}
    case StatusIgnored{}:
      True{}
    case StatusPending{}:
      False{}

# Whether the record status times out without hit-limit for fewer than one reproduction.
def unreproduced_timeout_of(+status: MutantStatus, +kind: TimeoutKind, +reproductions: Nat) -> Bool:
  match status:
    case StatusTimeout{}:
      match kind:
        case TimeoutHitLimit{}:
          False{}
        case TimeoutNone{}:
          Nat.is_lt(reproductions, 1n)
        case TimeoutWallClock{}:
          Nat.is_lt(reproductions, 1n)
    case StatusKilled{}:
      False{}
    case StatusSurvived{}:
      False{}
    case StatusNoCoverage{}:
      False{}
    case StatusCompileError{}:
      False{}
    case StatusRuntimeError{}:
      False{}
    case StatusIgnored{}:
      False{}
    case StatusPending{}:
      False{}

# Whether the record's status is CompileError; NoRecord is not.
def record_is_compile_error(+record: PriorRecord) -> Bool:
  match record:
    case NoRecord{}:
      False{}
    case PriorRecord{_, +status, _, _, _, _, _, _, _, _}:
      match status:
        case StatusCompileError{}:
          True{}
        case StatusKilled{}:
          False{}
        case StatusSurvived{}:
          False{}
        case StatusNoCoverage{}:
          False{}
        case StatusRuntimeError{}:
          False{}
        case StatusTimeout{}:
          False{}
        case StatusIgnored{}:
          False{}
        case StatusPending{}:
          False{}

# Whether the record is a Timeout that was not a hit-limit timeout and has fewer than one reproduction.
# NoRecord is not.
def record_is_unreproduced_timeout(+record: PriorRecord) -> Bool:
  match record:
    case NoRecord{}:
      False{}
    case PriorRecord{_, +status, +kind, +reproductions, _, _, _, _, _, _}:
      unreproduced_timeout_of(status, kind, reproductions)

# Whether the record can be remembered at all: a remembered status, not an unreproduced wall-clock
# timeout, and no subsumption reference. NoRecord is never reusable.
def record_is_reusable(+record: PriorRecord) -> Bool:
  match record:
    case NoRecord{}:
      False{}
    case PriorRecord{_, +status, +kind, +reproductions, +has_subsumption, _, _, _, _, _}:
      Bool.and(Bool.not(has_subsumption), Bool.and(status_is_remembered(status), Bool.not(unreproduced_timeout_of(status, kind, reproductions))))

# Whether the record matches the current evidence for the record's status.
def record_matches_evidence(+inputs: DiffInputs, +mutant: MutantPrior, +status: MutantStatus, +r_closure: Evidence, +r_program: Evidence) -> Bool:
  match status:
    case StatusCompileError{}:
      present_equal(r_program, inputs_program(inputs))
    case StatusKilled{}:
      evidence_equal(r_closure, mutant_closure(mutant))
    case StatusSurvived{}:
      evidence_equal(r_closure, mutant_closure(mutant))
    case StatusNoCoverage{}:
      evidence_equal(r_closure, mutant_closure(mutant))
    case StatusRuntimeError{}:
      evidence_equal(r_closure, mutant_closure(mutant))
    case StatusTimeout{}:
      evidence_equal(r_closure, mutant_closure(mutant))
    case StatusIgnored{}:
      evidence_equal(r_closure, mutant_closure(mutant))
    case StatusPending{}:
      evidence_equal(r_closure, mutant_closure(mutant))

# One step of the matching-key check once the key equality is known.
def record_matches_keys_step(+same: Bool, +inputs: DiffInputs, +mutant: MutantPrior, +status: MutantStatus, +r_closure: Evidence, +r_program: Evidence) -> Bool:
  match same:
    case True{}:
      record_matches_evidence(inputs, mutant, status, r_closure, r_program)
    case False{}:
      False{}

# One step of the mutant-identity and closure-analysis check.
def record_matches_mutant_step(+same: Bool, +inputs: DiffInputs, +mutant: MutantPrior, +status: MutantStatus, +r_closure: Evidence, +r_program: Evidence, +r_engine: Nat, +r_policy: Nat, +r_run_inputs: Nat) -> Bool:
  match same:
    case True{}:
      record_matches_keys_step(Bool.and(Nat.is_eq(r_engine, inputs_engine(inputs)), Bool.and(Nat.is_eq(r_policy, inputs_policy(inputs)), Nat.is_eq(r_run_inputs, inputs_run_inputs(inputs)))), inputs, mutant, status, r_closure, r_program)
    case False{}:
      False{}

# Whether the record matches the current key for this mutant: the record is for this mutant, closure
# analysis did not fail, engine, policy and run-inputs tokens are equal, and a CompileError record has
# present equal program evidence while any other record has equal closure evidence (both absent, or both
# present with equal tokens; an absent evidence never equals a present one). NoRecord never matches.
def record_matches(+inputs: DiffInputs, +mutant: MutantPrior, +record: PriorRecord) -> Bool:
  match record:
    case NoRecord{}:
      False{}
    case PriorRecord{+r_mutant, +status, _, _, _, +r_closure, +r_program, +r_engine, +r_policy, +r_run_inputs}:
      record_matches_mutant_step(Bool.and(Nat.is_eq(r_mutant, mutant_id(mutant)), Bool.not(inputs_closure_analysis_failed(inputs))), inputs, mutant, status, r_closure, r_program, r_engine, r_policy, r_run_inputs)

# The flaky-dependence result once the mutant's static flag is known.
def flaky_dependent_static(+is_static: Bool, +flaky: +List<Nat>) -> Bool:
  match is_static:
    case False{}:
      False{}
    case True{}:
      nat_list_has(flaky)

# The flaky-dependence result once membership in the flaky list is known.
def flaky_dependent_member(+found: Bool, +flaky: +List<Nat>, +mutant: MutantPrior) -> Bool:
  match found:
    case True{}:
      True{}
    case False{}:
      flaky_dependent_static(mutant_is_static(mutant), flaky)

# Whether the mutant is flaky-dependent: its token is in the flaky list, or it is static and the flaky
# list is non-empty.
def flaky_dependent(+inputs: DiffInputs, +mutant: MutantPrior) -> Bool:
  match inputs:
    case DiffInputs{_, _, _, _, _, _, +flaky}:
      flaky_dependent_member(contains_nat(flaky, mutant_id(mutant)), flaky, mutant)

# The refusal once the closure key matched for a non-CompileError record.
def refusal_after_closure_equal(+status: MutantStatus, +kind: TimeoutKind, +reproductions: Nat) -> RefusalReason:
  Bool.pick(RefusalReason, unreproduced_timeout_of(status, kind, reproductions),
    RefusalTimeoutUnreproduced{},
    RefusalNoPriorRecord{})

# The refusal for a non-CompileError record once closure-analysis failure is known.
def refusal_after_closure_failed(+failed: Bool, +mutant: MutantPrior, +status: MutantStatus, +kind: TimeoutKind, +reproductions: Nat, +r_closure: Evidence) -> RefusalReason:
  match failed:
    case True{}:
      RefusalClosureAnalysisFailed{}
    case False{}:
      Bool.pick(RefusalReason, evidence_equal(r_closure, mutant_closure(mutant)),
        refusal_after_closure_equal(status, kind, reproductions),
        RefusalClosureChanged{})

# The refusal after the engine, policy and run-input keys all matched, for a non-CompileError record.
def refusal_after_closure_key(+inputs: DiffInputs, +mutant: MutantPrior, +status: MutantStatus, +kind: TimeoutKind, +reproductions: Nat, +r_closure: Evidence) -> RefusalReason:
  refusal_after_closure_failed(inputs_closure_analysis_failed(inputs), mutant, status, kind, reproductions, r_closure)

# The CompileError refusal once closure-analysis failure is known.
def refusal_after_compile_failed(+failed: Bool) -> RefusalReason:
  match failed:
    case True{}:
      RefusalClosureAnalysisFailed{}
    case False{}:
      RefusalNoPriorRecord{}

# The refusal after the engine, policy and run-input keys all matched, for a CompileError record.
def refusal_after_compile_program(+inputs: DiffInputs) -> RefusalReason:
  refusal_after_compile_failed(inputs_closure_analysis_failed(inputs))

# The refusal after the engine, policy and run-input keys all matched.
def refusal_after_keys(+inputs: DiffInputs, +mutant: MutantPrior, +status: MutantStatus, +kind: TimeoutKind, +reproductions: Nat, +r_closure: Evidence, +r_program: Evidence) -> RefusalReason:
  match status:
    case StatusCompileError{}:
      Bool.pick(RefusalReason, present_equal(r_program, inputs_program(inputs)),
        refusal_after_compile_program(inputs),
        RefusalProgramChanged{})
    case StatusKilled{}:
      refusal_after_closure_key(inputs, mutant, status, kind, reproductions, r_closure)
    case StatusSurvived{}:
      refusal_after_closure_key(inputs, mutant, status, kind, reproductions, r_closure)
    case StatusNoCoverage{}:
      refusal_after_closure_key(inputs, mutant, status, kind, reproductions, r_closure)
    case StatusRuntimeError{}:
      refusal_after_closure_key(inputs, mutant, status, kind, reproductions, r_closure)
    case StatusTimeout{}:
      refusal_after_closure_key(inputs, mutant, status, kind, reproductions, r_closure)
    case StatusIgnored{}:
      refusal_after_closure_key(inputs, mutant, status, kind, reproductions, r_closure)
    case StatusPending{}:
      refusal_after_closure_key(inputs, mutant, status, kind, reproductions, r_closure)

# The refusal once the run-inputs key is known to match.
def refusal_after_run_inputs(+same: Bool, +inputs: DiffInputs, +mutant: MutantPrior, +status: MutantStatus, +kind: TimeoutKind, +reproductions: Nat, +r_closure: Evidence, +r_program: Evidence) -> RefusalReason:
  match same:
    case False{}:
      RefusalRunInputsChanged{}
    case True{}:
      refusal_after_keys(inputs, mutant, status, kind, reproductions, r_closure, r_program)

# The refusal once the policy key is known to match.
def refusal_after_policy(+same: Bool, +inputs: DiffInputs, +mutant: MutantPrior, +status: MutantStatus, +kind: TimeoutKind, +reproductions: Nat, +r_closure: Evidence, +r_program: Evidence, +r_run_inputs: Nat) -> RefusalReason:
  match same:
    case False{}:
      RefusalPolicyChanged{}
    case True{}:
      refusal_after_run_inputs(Nat.is_eq(r_run_inputs, inputs_run_inputs(inputs)), inputs, mutant, status, kind, reproductions, r_closure, r_program)

# The refusal once the engine key is known to match.
def refusal_after_engine(+same: Bool, +inputs: DiffInputs, +mutant: MutantPrior, +status: MutantStatus, +kind: TimeoutKind, +reproductions: Nat, +r_closure: Evidence, +r_program: Evidence, +r_policy: Nat, +r_run_inputs: Nat) -> RefusalReason:
  match same:
    case False{}:
      RefusalSemanticsChanged{}
    case True{}:
      refusal_after_policy(Nat.is_eq(r_policy, inputs_policy(inputs)), inputs, mutant, status, kind, reproductions, r_closure, r_program, r_run_inputs)

# The refusal for a PriorRecord, in precedence order over the keys.
def refusal_for_prior_record(+inputs: DiffInputs, +mutant: MutantPrior, +status: MutantStatus, +kind: TimeoutKind, +reproductions: Nat, +r_closure: Evidence, +r_program: Evidence, +r_engine: Nat, +r_policy: Nat, +r_run_inputs: Nat) -> RefusalReason:
  refusal_after_engine(Nat.is_eq(r_engine, inputs_engine(inputs)), inputs, mutant, status, kind, reproductions, r_closure, r_program, r_policy, r_run_inputs)

# The order in which refusal reasons are distinguished.
def refusal_reason_rank(+reason: RefusalReason) -> Nat:
  match reason:
    case RefusalSemanticsChanged{}:
      0n
    case RefusalPolicyChanged{}:
      1n
    case RefusalRunInputsChanged{}:
      2n
    case RefusalClosureChanged{}:
      3n
    case RefusalClosureAnalysisFailed{}:
      4n
    case RefusalProgramChanged{}:
      5n
    case RefusalFlakyDependency{}:
      6n
    case RefusalTimeoutUnreproduced{}:
      7n
    case RefusalNoPriorRecord{}:
      8n
    case RefusalDecidedPerRun{}:
      9n

# Whether two refusal reasons name the same reason.
def refusal_reason_eq(+a: RefusalReason, +b: RefusalReason) -> Bool:
  Nat.is_eq(refusal_reason_rank(a), refusal_reason_rank(b))

# The number of prior records in a list.
def records_len(+records: +List<PriorRecord>) -> Nat:
  match records:
    case Nil{}:
      0n
    case _ <> (+rest):
      Nat.add(1n, records_len(rest))

# The record at an index, or NoRecord past the end.
def record_at_list(+records: +List<PriorRecord>, +index: Nat) -> PriorRecord:
  match records:
    case Nil{}:
      NoRecord{}
    case (+record) <> (+rest):
      match index:
        case 0n:
          record
        case 1n+p:
          record_at_list(rest, p)

# Fold to the last record, starting with the accumulator.
def last_record_loop(+records: +List<PriorRecord>, +acc: PriorRecord) -> PriorRecord:
  match records:
    case Nil{}:
      acc
    case (+record) <> (+rest):
      last_record_loop(rest, record)

# Whether a record carries a subsumption reference; NoRecord does not.
def record_has_subsumption(+record: PriorRecord) -> Bool:
  match record:
    case NoRecord{}:
      False{}
    case PriorRecord{_, _, _, _, +has_subsumption, _, _, _, _, _}:
      has_subsumption

# Fold over records tracking the newest index whose record is reusable and matches.
def newest_matching_loop(+inputs: DiffInputs, +mutant: MutantPrior, +records: +List<PriorRecord>, +index: Nat, +found: Bool, +acc: Nat) -> Nat:
  match records:
    case Nil{}:
      match found:
        case True{}:
          acc
        case False{}:
          index
    case (+record) <> (+rest):
      +ok = Bool.and(record_is_reusable(record), record_matches(inputs, mutant, record))
      step : Unit -> Nat = Bool.pick(Unit -> Nat, ok,
        _ => newest_matching_loop(inputs, mutant, rest, Nat.add(index, 1n), True{}, index),
        _ => newest_matching_loop(inputs, mutant, rest, Nat.add(index, 1n), found, acc))
      step(Unit{})

# The number of current mutants in a list.
def mutants_len(+mutants: +List<MutantPrior>) -> Nat:
  match mutants:
    case Nil{}:
      0n
    case _ <> (+rest):
      Nat.add(1n, mutants_len(rest))

# The mutant at an index, or the zeroed mutant past the end.
def mutant_at_list(+mutants: +List<MutantPrior>, +index: Nat) -> MutantPrior:
  match mutants:
    case Nil{}:
      MutantPrior{0n, False{}, False{}, Absent{}, Nil{}}
    case (+mutant) <> (+rest):
      match index:
        case 0n:
          mutant
        case 1n+p:
          mutant_at_list(rest, p)

# The refusal named for one record, in precedence order: semanticsChanged when the engine differs,
# policyChanged when the policy differs, runInputsChanged when the run inputs differ, programChanged for
# a CompileError record whose program evidence does not match, closureAnalysisFailed when closure analysis
# failed, closureChanged for a non-CompileError record whose closure evidence does not match,
# timeoutUnreproduced for an unreproduced wall-clock timeout, and noPriorRecord otherwise. NoRecord names
# noPriorRecord.
def refusal_for_record(+inputs: DiffInputs, +mutant: MutantPrior, +record: PriorRecord) -> RefusalReason:
  match record:
    case NoRecord{}:
      RefusalNoPriorRecord{}
    case PriorRecord{_, +status, +kind, +reproductions, _, +r_closure, +r_program, +r_engine, +r_policy, +r_run_inputs}:
      refusal_for_prior_record(inputs, mutant, status, kind, reproductions, r_closure, r_program, r_engine, r_policy, r_run_inputs)

# How many prior records the mutant carries.
def records_count(+mutant: MutantPrior) -> Nat:
  match mutant:
    case MutantPrior{_, _, _, _, +records}:
      records_len(records)

# The record at the 0-based index, or NoRecord when the index is past the end.
def record_at(+mutant: MutantPrior, +index: Nat) -> PriorRecord:
  match mutant:
    case MutantPrior{_, _, _, _, +records}:
      record_at_list(records, index)

# The last prior record of the mutant, or NoRecord when it has none.
def last_record(+mutant: MutantPrior) -> PriorRecord:
  match mutant:
    case MutantPrior{_, _, _, _, +records}:
      last_record_loop(records, NoRecord{})

# The refusal named for the mutant: noPriorRecord when it has no records, else refusal_for_record of its
# last record.
def refusal_for_mutant(+inputs: DiffInputs, +mutant: MutantPrior) -> RefusalReason:
  match mutant:
    case MutantPrior{_, _, _, _, +records}:
      match records:
        case Nil{}:
          RefusalNoPriorRecord{}
        case _ <> _:
          refusal_for_record(inputs, mutant, last_record(mutant))

# Whether the mutant is decided per run: it carries a subsumption, or its last record carries one.
def decided_per_run(+mutant: MutantPrior) -> Bool:
  match mutant:
    case MutantPrior{_, _, +has_subsumption, _, +records}:
      Bool.or(has_subsumption, record_has_subsumption(last_record_loop(records, NoRecord{})))

# The final refusal dispatch when the only remaining refusal is noPriorRecord.
def final_refusal_no_prior(+mutant: MutantPrior) -> RefusalReason:
  Bool.pick(RefusalReason, decided_per_run(mutant), RefusalDecidedPerRun{}, RefusalNoPriorRecord{})

# The final refusal for a refusal named from the mutant's last record.
def final_refusal_of(+reason: RefusalReason, +mutant: MutantPrior) -> RefusalReason:
  match reason:
    case RefusalNoPriorRecord{}:
      final_refusal_no_prior(mutant)
    case RefusalSemanticsChanged{}:
      RefusalSemanticsChanged{}
    case RefusalPolicyChanged{}:
      RefusalPolicyChanged{}
    case RefusalRunInputsChanged{}:
      RefusalRunInputsChanged{}
    case RefusalClosureChanged{}:
      RefusalClosureChanged{}
    case RefusalClosureAnalysisFailed{}:
      RefusalClosureAnalysisFailed{}
    case RefusalProgramChanged{}:
      RefusalProgramChanged{}
    case RefusalFlakyDependency{}:
      RefusalFlakyDependency{}
    case RefusalTimeoutUnreproduced{}:
      RefusalTimeoutUnreproduced{}
    case RefusalDecidedPerRun{}:
      RefusalDecidedPerRun{}

# The final refusal when a mutant is run: decidedPerRun replaces noPriorRecord when the mutant is decided
# per run; every other refusal stays as refusal_for_mutant names it.
def final_refusal(+inputs: DiffInputs, +mutant: MutantPrior) -> RefusalReason:
  final_refusal_of(refusal_for_mutant(inputs, mutant), mutant)

# The 0-based index of the newest (last) record that is reusable and matches, or records_count when none.
def newest_matching_index(+inputs: DiffInputs, +mutant: MutantPrior) -> Nat:
  match mutant:
    case MutantPrior{_, _, _, _, +records}:
      newest_matching_loop(inputs, mutant, records, 0n, False{}, 0n)

# The can-remember result once the subsumption flag is known.
def can_remember_sub(+subsumed: Bool, +inputs: DiffInputs, +mutant: MutantPrior) -> Bool:
  match subsumed:
    case True{}:
      False{}
    case False{}:
      Nat.is_lt(newest_matching_index(inputs, mutant), records_count(mutant))

# The can-remember result once flaky-dependence is known.
def can_remember_flaky(+flaky: Bool, +inputs: DiffInputs, +mutant: MutantPrior) -> Bool:
  match flaky:
    case True{}:
      False{}
    case False{}:
      can_remember_sub(mutant_subsumed(mutant), inputs, mutant)

# The can-remember result once the force flag is known.
def can_remember_forced(+forced: Bool, +inputs: DiffInputs, +mutant: MutantPrior) -> Bool:
  match forced:
    case True{}:
      False{}
    case False{}:
      can_remember_flaky(flaky_dependent(inputs, mutant), inputs, mutant)

# Whether a record is available to remember: not forced, not flaky-dependent, the mutant carries no
# subsumption, and newest_matching_index is less than records_count.
def can_remember(+inputs: DiffInputs, +mutant: MutantPrior) -> Bool:
  can_remember_forced(inputs_force(inputs), inputs, mutant)

# The mutant decision once rememberability is known.
def decide_mutant_remember(+remember: Bool, +inputs: DiffInputs, +mutant: MutantPrior) -> MutantDecision:
  match remember:
    case True{}:
      MutantRemembered{newest_matching_index(inputs, mutant)}
    case False{}:
      MutantToRun{final_refusal(inputs, mutant)}

# The mutant decision once flaky-dependence is known.
def decide_mutant_flaky(+flaky: Bool, +inputs: DiffInputs, +mutant: MutantPrior) -> MutantDecision:
  match flaky:
    case True{}:
      MutantToRun{RefusalFlakyDependency{}}
    case False{}:
      decide_mutant_remember(can_remember(inputs, mutant), inputs, mutant)

# The mutant decision once the force flag is known.
def decide_mutant_forced(+forced: Bool, +inputs: DiffInputs, +mutant: MutantPrior) -> MutantDecision:
  match forced:
    case True{}:
      MutantToRun{RefusalNoPriorRecord{}}
    case False{}:
      decide_mutant_flaky(flaky_dependent(inputs, mutant), inputs, mutant)

# Decide one current mutant: forced runs it naming noPriorRecord; a flaky-dependent mutant runs naming
# flakyDependency; otherwise, when a record can be remembered it is remembered at newest_matching_index,
# and otherwise the mutant runs naming final_refusal.
def decide_mutant(+inputs: DiffInputs, +mutant: MutantPrior) -> MutantDecision:
  decide_mutant_forced(inputs_force(inputs), inputs, mutant)

# An unforced mutant whose token is in a one-element flaky list runs naming flaky-dependence.
def mutant_flaky_refl(+engine: Nat, +policy: Nat, +inputs: Nat, +prog: Evidence, +failed: Bool, +id: Nat, +is_static: Bool, +sub: Bool, +closure: Evidence, +records: +List<PriorRecord>) -> {decide_mutant(DiffInputs{engine, policy, inputs, prog, failed, False{}, [id]}, MutantPrior{id, is_static, sub, closure, records}) == MutantToRun{RefusalFlakyDependency{}} : MutantDecision}:
  +hId = Equal.sym(Bool, Nat.is_eq(id, id), True{}, nat_is_eq_refl(id))
  %hId : {decide_mutant_flaky(flaky_dependent_member(Bool.pick(Bool, _, True{}, False{}), [id], MutantPrior{id, is_static, sub, closure, records}), DiffInputs{engine, policy, inputs, prog, failed, False{}, [id]}, MutantPrior{id, is_static, sub, closure, records}) == MutantToRun{RefusalFlakyDependency{}} : MutantDecision}
  {==}

# Decide every mutant in the list, in order.
def decide_mutants_loop(+inputs: DiffInputs, +mutants: +List<MutantPrior>, +acc: +List<MutantDecision>) -> +List<MutantDecision>:
  match mutants:
    case Nil{}:
      List.reverse(&2, MutantDecision, acc)
    case (+mutant) <> (+rest):
      decide_mutants_loop(inputs, rest, decide_mutant(inputs, mutant) <> acc)

# How many mutants the command holds.
def command_mutant_count(+command: DiffCommand) -> Nat:
  match command:
    case DiffCommand{_, +mutants}:
      mutants_len(mutants)

# The mutant at the 0-based index of the command's mutant list, or a mutant with token zero, false flags,
# Absent closure and an empty record list when the index is past the end.
def mutant_at(+command: DiffCommand, +index: Nat) -> MutantPrior:
  match command:
    case DiffCommand{_, +mutants}:
      mutant_at_list(mutants, index)

# Decide every current mutant in command order.
def decide_incremental_diff(+command: DiffCommand) -> +List<MutantDecision>:
  match command:
    case DiffCommand{+inputs, +mutants}:
      decide_mutants_loop(inputs, mutants, Nil{})

# How many decisions the list holds.
def decisions_count(+decisions: +List<MutantDecision>) -> Nat:
  match decisions:
    case Nil{}:
      0n
    case _ <> (+rest):
      Nat.add(1n, decisions_count(rest))

# The decision at the 0-based index, or a run naming noPriorRecord when the index is past the end.
def decision_at(+decisions: +List<MutantDecision>, +index: Nat) -> MutantDecision:
  match decisions:
    case Nil{}:
      MutantToRun{RefusalNoPriorRecord{}}
    case (+decision) <> (+rest):
      match index:
        case 0n:
          decision
        case 1n+p:
          decision_at(rest, p)

# Whether the decision remembers the mutant.
def decision_remembered(+decision: MutantDecision) -> Bool:
  match decision:
    case MutantRemembered{_}:
      True{}
    case MutantToRun{_}:
      False{}

# The remembered record index, or zero when the decision runs the mutant.
def remembered_index(+decision: MutantDecision) -> Nat:
  match decision:
    case MutantRemembered{+record}:
      record
    case MutantToRun{_}:
      0n

# Whether the decision runs the mutant naming the given refusal.
def decision_refuses(+decision: MutantDecision, +reason: RefusalReason) -> Bool:
  match decision:
    case MutantToRun{+actual}:
      refusal_reason_eq(actual, reason)
    case MutantRemembered{_}:
      False{}

# ---------- Proofs for the incremental diff length law ----------

# Adding zero on the right leaves a Nat unchanged.
def nat_add_zero_right(+n: Nat) -> {Nat.add(n, 0n) == n : Nat}:
  match n:
    case 0n:
      {==}
    case 1n+p:
      Equal.cong(Nat, Nat, x => Nat.add(1n, x), Nat.add(p, 0n), p, nat_add_zero_right(p))

# Adding a successor on either side of a sum is the same result.
def nat_add_succ_right(+a: Nat, +b: Nat) -> {Nat.add(a, Nat.add(1n, b)) == Nat.add(1n, Nat.add(a, b)) : Nat}:
  match a:
    case 0n:
      {==}
    case 1n+p:
      Equal.cong(Nat, Nat, x => Nat.add(1n, x), Nat.add(p, Nat.add(1n, b)), Nat.add(1n, Nat.add(p, b)), nat_add_succ_right(p, b))

# Reversing a list into an accumulator preserves the total decision count.
def reverse_go_count(+xs: +List<MutantDecision>, +ys: +List<MutantDecision>) -> {decisions_count(List.reverse.go(&2, MutantDecision, xs, ys)) == Nat.add(decisions_count(xs), decisions_count(ys)) : Nat}:
  match xs:
    case Nil{}:
      {==}
    case (+x) <> (+rest):
      +ih = reverse_go_count(rest, x <> ys)
      Equal.trans(
        Nat,
        decisions_count(List.reverse.go(&2, MutantDecision, rest, x <> ys)),
        Nat.add(decisions_count(rest), decisions_count(x <> ys)),
        Nat.add(Nat.add(1n, decisions_count(rest)), decisions_count(ys)),
        ih,
        nat_add_succ_right(decisions_count(rest), decisions_count(ys)))

# The decision loop returns one decision per mutant, whatever accumulator it starts with.
def decisions_loop_len(+mutants: +List<MutantPrior>, +inputs: DiffInputs, +acc: +List<MutantDecision>) -> {decisions_count(decide_mutants_loop(inputs, mutants, acc)) == Nat.add(mutants_len(mutants), decisions_count(acc)) : Nat}:
  match mutants:
    case Nil{}:
      +ih = reverse_go_count(acc, Nil{})
      Equal.trans(
        Nat,
        decisions_count(List.reverse.go(&2, MutantDecision, acc, Nil{})),
        Nat.add(decisions_count(acc), decisions_count(Nil{})),
        decisions_count(acc),
        ih,
        nat_add_zero_right(decisions_count(acc)))
    case (+mutant) <> (+rest):
      +ih = decisions_loop_len(rest, inputs, decide_mutant(inputs, mutant) <> acc)
      Equal.trans(
        Nat,
        decisions_count(decide_mutants_loop(inputs, mutant <> rest, acc)),
        Nat.add(mutants_len(rest), decisions_count(decide_mutant(inputs, mutant) <> acc)),
        Nat.add(Nat.add(1n, mutants_len(rest)), decisions_count(acc)),
        ih,
        nat_add_succ_right(mutants_len(rest), decisions_count(acc)))

# The incremental diff produces exactly one decision for every current mutant, in command order.
def decisions_length_preserved(+inputs: DiffInputs, +mutants: +List<MutantPrior>) -> {decisions_count(decide_incremental_diff(DiffCommand{inputs, mutants})) == mutants_len(mutants) : Nat}:
  +ih = decisions_loop_len(mutants, inputs, Nil{})
  Equal.trans(
    Nat,
    decisions_count(decide_mutants_loop(inputs, mutants, Nil{})),
    Nat.add(mutants_len(mutants), decisions_count(Nil{})),
    mutants_len(mutants),
    ih,
    nat_add_zero_right(mutants_len(mutants)))
