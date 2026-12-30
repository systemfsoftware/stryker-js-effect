# Laws for the reuse core (dry-run coverage reuse and incremental diff reuse).
# Drafted by Gemini (Helium High: design) in ask 20261230T080741Z-1d187669.
# Extracted from that reply's `bend_law` blocks with syntax-only normalization
# (imports; constructor spelling only where Bend requires the bare form).
# Ask 20261230T083747Z-e92b13c5 (Round 2 Helium Medium: verdict) replaced laws 9 and 10, which the
# kernel showed false without a disequality premise; their guard `{Bool.not(...) : Bool} -> {...}`
# is written in the only guard form Bend accepts, a named hypothesis `for h: {Bool.not(...) == True{} : Bool}`.

import Base
import ./Core.bend as Core

# 1. Missing evidence is never equal to present evidence
law evidence_absent_not_equal_present:
  for tok: Nat
  {Core.evidence_equal(Core.Absent{}, Core.Present{tok}) == False{} : Bool}

# 2. Two present evidences with the same token are equal
law evidence_equal_symmetric_present:
  for tok: Nat
  {Core.evidence_equal(Core.Present{tok}, Core.Present{tok}) == True{} : Bool}

# 3. Prior under other roots always refuses with StaleRootChanged
law dry_run_root_other_overrides:
  for closure: Core.Evidence
  for run_inputs: Nat
  for force: Bool
  {Core.decide_dry_run_reuse(Core.DryRunReuseCommand{Core.PriorOtherRoots{}, closure, run_inputs, force}) == Core.CoverageStale{Core.StaleRootChanged{}} : Core.DryRunReuseDecision}

# 4. Prior with an unrecorded root always refuses with StaleRootUnrecorded
law dry_run_root_unrecorded_overrides:
  for closure: Core.Evidence
  for run_inputs: Nat
  for force: Bool
  {Core.decide_dry_run_reuse(Core.DryRunReuseCommand{Core.PriorUnrecordedRoot{}, closure, run_inputs, force}) == Core.CoverageStale{Core.StaleRootUnrecorded{}} : Core.DryRunReuseDecision}

# 5. A forced command with no prior refuses with StaleForced
law dry_run_no_prior_forced:
  for closure: Core.Evidence
  for run_inputs: Nat
  {Core.decide_dry_run_reuse(Core.DryRunReuseCommand{Core.PriorNone{}, closure, run_inputs, True{}}) == Core.CoverageStale{Core.StaleForced{}} : Core.DryRunReuseDecision}

# 6. An unforced command with no prior refuses with StaleNoPriorCoverage
law dry_run_no_prior_unforced:
  for closure: Core.Evidence
  for run_inputs: Nat
  {Core.decide_dry_run_reuse(Core.DryRunReuseCommand{Core.PriorNone{}, closure, run_inputs, False{}}) == Core.CoverageStale{Core.StaleNoPriorCoverage{}} : Core.DryRunReuseDecision}

# 7. Under the current root, a forced command refuses with StaleForced
law dry_run_current_root_forced:
  for p_closure: Core.Evidence
  for p_inputs: Nat
  for c_closure: Core.Evidence
  for c_inputs: Nat
  {Core.decide_dry_run_reuse(Core.DryRunReuseCommand{Core.PriorCurrentRoot{p_closure, p_inputs}, c_closure, c_inputs, True{}}) == Core.CoverageStale{Core.StaleForced{}} : Core.DryRunReuseDecision}

# 8. Under the current root without force, an absent current closure refuses with StaleClosureUnavailable
law dry_run_current_root_absent_current_closure:
  for p_closure: Core.Evidence
  for p_inputs: Nat
  for c_inputs: Nat
  {Core.decide_dry_run_reuse(Core.DryRunReuseCommand{Core.PriorCurrentRoot{p_closure, p_inputs}, Core.Absent{}, c_inputs, False{}}) == Core.CoverageStale{Core.StaleClosureUnavailable{}} : Core.DryRunReuseDecision}

# 9. Under the current root without force, distinct present closure tokens refuse with StaleClosureChanged
law dry_run_current_root_closure_changed:
  for p_tok: Nat
  for c_tok: Nat
  for p_inputs: Nat
  for c_inputs: Nat
  for h: {Bool.not(Nat.is_eq(p_tok, c_tok)) == True{} : Bool}
  {Core.decide_dry_run_reuse(Core.DryRunReuseCommand{Core.PriorCurrentRoot{Core.Present{p_tok}, p_inputs}, Core.Present{c_tok}, c_inputs, False{}}) == Core.CoverageStale{Core.StaleClosureChanged{}} : Core.DryRunReuseDecision}

# 10. Under the current root with matching present closure but differing run inputs, refuses with StaleRunInputsChanged
law dry_run_current_root_inputs_changed:
  for tok: Nat
  for p_inputs: Nat
  for c_inputs: Nat
  for h: {Bool.not(Nat.is_eq(p_inputs, c_inputs)) == True{} : Bool}
  {Core.decide_dry_run_reuse(Core.DryRunReuseCommand{Core.PriorCurrentRoot{Core.Present{tok}, p_inputs}, Core.Present{tok}, c_inputs, False{}}) == Core.CoverageStale{Core.StaleRunInputsChanged{}} : Core.DryRunReuseDecision}

# 11. Matching present closure and matching run inputs reuse the current closure token
law dry_run_reuse_carries_current_token:
  for tok: Nat
  for inputs: Nat
  {Core.decide_dry_run_reuse(Core.DryRunReuseCommand{Core.PriorCurrentRoot{Core.Present{tok}, inputs}, Core.Present{tok}, inputs, False{}}) == Core.CoverageReused{tok} : Core.DryRunReuseDecision}

# 12. An empty candidate list chooses the fallback decision with index 0
law choose_prior_empty_uses_fallback:
  for fallback: Core.PriorFallback
  for closure: Core.Evidence
  for inputs: Nat
  for force: Bool
  {Core.choose_prior(Nil{}, fallback, closure, inputs, force) == Core.ChoiceFallback{Core.fallback_decision(fallback, closure, inputs, force)} : Core.PriorChoice}

# 13. When a kept candidate is chosen, choice_is_kept holds
law choose_prior_index_bounded:
  for cand: Core.PriorCandidate
  for fallback: Core.PriorFallback
  for closure: Core.Evidence
  for inputs: Nat
  for force: Bool
  {Core.choice_is_kept(Core.choose_prior(Con{cand, Nil{}}, fallback, closure, inputs, force)) == True{} : Bool}

# 14. An open closure always yields Present{project_digest}
law closure_entry_open_uses_project_digest:
  for proj: Nat
  for file: Nat
  for digest: Core.Evidence
  {Core.closure_entry_digest(proj, Core.ClosureDigest{file, True{}, digest}) == Core.Present{proj} : Core.Evidence}

# 15. A closed closure yields its own digest evidence
law closure_entry_closed_uses_own_digest:
  for proj: Nat
  for file: Nat
  for digest: Core.Evidence
  {Core.closure_entry_digest(proj, Core.ClosureDigest{file, False{}, digest}) == digest : Core.Evidence}

# 16. An empty closure list yields Present{project_digest} for any covering file
law covering_entry_empty_uses_project_digest:
  for proj: Nat
  for file: Nat
  {Core.covering_entry_digest(proj, Nil{}, file) == Core.Present{proj} : Core.Evidence}

# 17. Absent closure evidence never permits carrying forward killed_by
law prior_killed_by_absent_rejected:
  for failed: Bool
  for has_kb: Bool
  {Core.prior_killed_by_kept(failed, has_kb, Core.Absent{}, Core.Absent{}) == False{} : Bool}

# 18. A forced mutant always produces MutantToRun{RefusalNoPriorRecord}
law mutant_forced_refusal_no_prior:
  for engine: Nat
  for policy: Nat
  for inputs: Nat
  for prog: Core.Evidence
  for failed: Bool
  for flaky: +List<Nat>
  for mutant: Core.MutantPrior
  {Core.decide_mutant(Core.DiffInputs{engine, policy, inputs, prog, failed, True{}, flaky}, mutant) == Core.MutantToRun{Core.RefusalNoPriorRecord{}} : Core.MutantDecision}

# 19. An unforced mutant whose token is in flaky produces MutantToRun{RefusalFlakyDependency}
law mutant_flaky_refusal_dependency:
  for engine: Nat
  for policy: Nat
  for inputs: Nat
  for prog: Core.Evidence
  for failed: Bool
  for id: Nat
  for is_static: Bool
  for sub: Bool
  for closure: Core.Evidence
  for records: +List<Core.PriorRecord>
  {Core.decide_mutant(Core.DiffInputs{engine, policy, inputs, prog, failed, False{}, Con{id, Nil{}}}, Core.MutantPrior{id, is_static, sub, closure, records}) == Core.MutantToRun{Core.RefusalFlakyDependency{}} : Core.MutantDecision}

# 20. decide_incremental_diff returns one decision per mutant
law incremental_diff_length_preserved:
  for inputs: Core.DiffInputs
  for mutants: +List<Core.MutantPrior>
  {Core.decisions_count(Core.decide_incremental_diff(Core.DiffCommand{inputs, mutants})) == Core.command_mutant_count(Core.DiffCommand{inputs, mutants}) : Nat}
