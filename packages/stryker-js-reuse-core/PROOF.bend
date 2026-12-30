import Base
import ./Core.bend as Core
import ./LAWS.bend as Laws

def Laws.evidence_absent_not_equal_present(tok):
  {==}

def Laws.evidence_equal_symmetric_present(tok):
  Core.nat_is_eq_refl(tok)

def Laws.dry_run_root_other_overrides(closure, run_inputs, force):
  {==}

def Laws.dry_run_root_unrecorded_overrides(closure, run_inputs, force):
  {==}

def Laws.dry_run_no_prior_forced(closure, run_inputs):
  {==}

def Laws.dry_run_no_prior_unforced(closure, run_inputs):
  {==}

def Laws.dry_run_current_root_forced(p_closure, p_inputs, c_closure, c_inputs):
  {==}

def Laws.dry_run_current_root_absent_current_closure(p_closure, p_inputs, c_inputs):
  {==}

# From a hypothesis that Bool.not cond is True, cond itself is False.
def not_true_implies_false(cond: Bool, h: {Bool.not(cond) == True{} : Bool}) -> {cond == False{} : Bool}:
  match cond:
    case True{}:
      Equal.sym(Bool, False{}, True{}, h)
    case False{}:
      {==}

def Laws.dry_run_current_root_closure_changed(p_tok, c_tok, p_inputs, c_inputs, h):
  +hf = Equal.sym(Bool, Nat.is_eq(p_tok, c_tok), False{}, not_true_implies_false(Nat.is_eq(p_tok, c_tok), h))
  %hf : {Bool.pick(Core.DryRunReuseDecision, _, Bool.pick(Core.DryRunReuseDecision, Cmp.is_eq(Nat.cmp(p_inputs, c_inputs)), Core.CoverageReused{c_tok}, Core.CoverageStale{Core.StaleRunInputsChanged{}}), Core.CoverageStale{Core.StaleClosureChanged{}}) == Core.CoverageStale{Core.StaleClosureChanged{}} : Core.DryRunReuseDecision}
  {==}

def Laws.dry_run_current_root_inputs_changed(tok, p_inputs, c_inputs, h):
  +hTok = Equal.sym(Bool, Nat.is_eq(tok, tok), True{}, Core.nat_is_eq_refl(tok))
  %hTok : {Bool.pick(Core.DryRunReuseDecision, _, Bool.pick(Core.DryRunReuseDecision, Cmp.is_eq(Nat.cmp(p_inputs, c_inputs)), Core.CoverageReused{tok}, Core.CoverageStale{Core.StaleRunInputsChanged{}}), Core.CoverageStale{Core.StaleClosureChanged{}}) == Core.CoverageStale{Core.StaleRunInputsChanged{}} : Core.DryRunReuseDecision}
  +hf = Equal.sym(Bool, Nat.is_eq(p_inputs, c_inputs), False{}, not_true_implies_false(Nat.is_eq(p_inputs, c_inputs), h))
  %hf : {Bool.pick(Core.DryRunReuseDecision, _, Core.CoverageReused{tok}, Core.CoverageStale{Core.StaleRunInputsChanged{}}) == Core.CoverageStale{Core.StaleRunInputsChanged{}} : Core.DryRunReuseDecision}
  {==}

def Laws.dry_run_reuse_carries_current_token(tok, inputs):
  Core.dry_run_reuse_refl(tok, inputs)

def Laws.choose_prior_empty_uses_fallback(fallback, closure, inputs, force):
  {==}

def Laws.choose_prior_index_bounded(cand, fallback, closure, inputs, force):
  {==}

def Laws.closure_entry_open_uses_project_digest(proj, file, digest):
  {==}

def Laws.closure_entry_closed_uses_own_digest(proj, file, digest):
  {==}

def Laws.covering_entry_empty_uses_project_digest(proj, file):
  {==}

def Laws.prior_killed_by_absent_rejected(failed, has_kb):
  match failed has_kb:
    case True{} True{}:
      {==}
    case True{} False{}:
      {==}
    case False{} True{}:
      {==}
    case False{} False{}:
      {==}

def Laws.mutant_forced_refusal_no_prior(engine, policy, inputs, prog, failed, flaky, mutant):
  {==}

def Laws.mutant_flaky_refusal_dependency(engine, policy, inputs, prog, failed, id, is_static, sub, closure, records):
  Core.mutant_flaky_refl(engine, policy, inputs, prog, failed, id, is_static, sub, closure, records)

def Laws.incremental_diff_length_preserved(inputs, mutants):
  Core.decisions_length_preserved(inputs, mutants)
