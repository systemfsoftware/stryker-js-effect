import Base
import ./Core.bend as Core
import ./LAWS.bend as Laws
import ./ProofCommon.bend as Common
import ./ProofHelpers.bend as Helpers

def Laws.plan_refuses_missing_hit_counts(cmd, h):
  +c = cmd
  Common.refusedIfNonEmpty(Core.missing_hit_count_ids(c), c, h)

def Laws.plan_accepts_when_no_missing_hit_counts(cmd, h):
  +c = cmd
  Common.acceptedIfEmpty(Core.missing_hit_count_ids(c), c, h)

def Laws.partition_checked_plans_length_preserved(entries):
  Common.partitionCount(entries, 0n)

def Laws.partition_checked_plans_failed_binding(entries, i, h):
  +es = entries
  +ix = i
  Common.failedDecisionAt(es, 0n, ix, ix, {==}, h)

def Laws.partition_checked_plans_ignored_binding(entries, i, h):
  +es = entries
  +ix = i
  Common.ignoredDecisionAt(es, 0n, ix, ix, {==}, h)

def Laws.settlements_conservation_by_id(remembered, early, checked, id):
  +rm = remembered
  +er = early
  +ck = checked
  +i = id
  +a1 = Common.settOccAppend(Core.remembered_settlements_loop(rm), Core.append_settlements(Core.early_settlements_loop(er), Core.checked_settlements_loop(ck)), i)
  +a2 = Common.settOccAppend(Core.early_settlements_loop(er), Core.checked_settlements_loop(ck), i)
  +remOccEq = Common.remOcc(rm, i)
  +earlyOccEq = Common.earlyOcc(er, i)
  +checkedOccEq = Common.checkedOcc(ck, i)
  +inner = Equal.cong(Nat, Nat, x => Nat.add(Core.settlement_occurrences(Core.remembered_settlements_loop(rm), i), Nat.add(Core.settlement_occurrences(Core.early_settlements_loop(er), i), x)), Core.settlement_occurrences(Core.checked_settlements_loop(ck), i), Core.settled_entry_occurrences(ck, i), checkedOccEq)
  +mid = Equal.cong(Nat, Nat, x => Nat.add(Core.settlement_occurrences(Core.remembered_settlements_loop(rm), i), Nat.add(x, Core.settled_entry_occurrences(ck, i))), Core.settlement_occurrences(Core.early_settlements_loop(er), i), Core.entry_occurrences(er, i), earlyOccEq)
  +outer = Equal.cong(Nat, Nat, x => Nat.add(x, Nat.add(Core.entry_occurrences(er, i), Core.settled_entry_occurrences(ck, i))), Core.settlement_occurrences(Core.remembered_settlements_loop(rm), i), Core.entry_occurrences(rm, i), remOccEq)
  +append2 = Equal.trans(Nat, Core.settlement_occurrences(Core.append_settlements(Core.remembered_settlements_loop(rm), Core.append_settlements(Core.early_settlements_loop(er), Core.checked_settlements_loop(ck))), i), Nat.add(Core.settlement_occurrences(Core.remembered_settlements_loop(rm), i), Core.settlement_occurrences(Core.append_settlements(Core.early_settlements_loop(er), Core.checked_settlements_loop(ck)), i)), Nat.add(Core.settlement_occurrences(Core.remembered_settlements_loop(rm), i), Nat.add(Core.settlement_occurrences(Core.early_settlements_loop(er), i), Core.settlement_occurrences(Core.checked_settlements_loop(ck), i))), a1, Equal.cong(Nat, Nat, x => Nat.add(Core.settlement_occurrences(Core.remembered_settlements_loop(rm), i), x), Core.settlement_occurrences(Core.append_settlements(Core.early_settlements_loop(er), Core.checked_settlements_loop(ck)), i), Nat.add(Core.settlement_occurrences(Core.early_settlements_loop(er), i), Core.settlement_occurrences(Core.checked_settlements_loop(ck), i)), a2))
  Equal.trans(Nat,
    Core.settlement_occurrences(Core.settlements_of(rm, er, ck), i),
    Nat.add(Core.settlement_occurrences(Core.remembered_settlements_loop(rm), i), Nat.add(Core.settlement_occurrences(Core.early_settlements_loop(er), i), Core.settlement_occurrences(Core.checked_settlements_loop(ck), i))),
    Nat.add(Core.entry_occurrences(rm, i), Nat.add(Core.entry_occurrences(er, i), Core.settled_entry_occurrences(ck, i))),
    append2,
    Equal.trans(Nat,
      Nat.add(Core.settlement_occurrences(Core.remembered_settlements_loop(rm), i), Nat.add(Core.settlement_occurrences(Core.early_settlements_loop(er), i), Core.settlement_occurrences(Core.checked_settlements_loop(ck), i))),
      Nat.add(Core.settlement_occurrences(Core.remembered_settlements_loop(rm), i), Nat.add(Core.settlement_occurrences(Core.early_settlements_loop(er), i), Core.settled_entry_occurrences(ck, i))),
      Nat.add(Core.entry_occurrences(rm, i), Nat.add(Core.entry_occurrences(er, i), Core.settled_entry_occurrences(ck, i))),
      inner,
      Equal.trans(Nat,
        Nat.add(Core.settlement_occurrences(Core.remembered_settlements_loop(rm), i), Nat.add(Core.settlement_occurrences(Core.early_settlements_loop(er), i), Core.settled_entry_occurrences(ck, i))),
        Nat.add(Core.settlement_occurrences(Core.remembered_settlements_loop(rm), i), Nat.add(Core.entry_occurrences(er, i), Core.settled_entry_occurrences(ck, i))),
        Nat.add(Core.entry_occurrences(rm, i), Nat.add(Core.entry_occurrences(er, i), Core.settled_entry_occurrences(ck, i))),
        mid,
        outer)))

def Laws.ignored_reason_count_matches_status_and_reason(results, reason):
  +rs = results
  +r = reason
  Common.ignoredMatches(rs, r)

def Laws.settlements_remembered_kind_and_status(remembered, early, checked, id, status):
  +rm = remembered
  +er = early
  +ck = checked
  +i = id
  +st = Core.status_tag(status)
  +a1 = Common.kindStatusOccAppend(Core.remembered_settlements_loop(rm), Core.append_settlements(Core.early_settlements_loop(er), Core.checked_settlements_loop(ck)), i, 4n, st)
  +a2 = Common.kindStatusOccAppend(Core.early_settlements_loop(er), Core.checked_settlements_loop(ck), i, 4n, st)
  +mid = Equal.cong(Nat, Nat, x => Nat.add(Core.settlement_kind_status_count_loop(Core.remembered_settlements_loop(rm), i, 4n, st), x), Core.settlement_kind_status_count_loop(Core.append_settlements(Core.early_settlements_loop(er), Core.checked_settlements_loop(ck)), i, 4n, st), Nat.add(Core.settlement_kind_status_count_loop(Core.early_settlements_loop(er), i, 4n, st), Core.settlement_kind_status_count_loop(Core.checked_settlements_loop(ck), i, 4n, st)), a2)
  +ab = Equal.trans(Nat, Core.settlement_kind_status_count_loop(Core.append_settlements(Core.remembered_settlements_loop(rm), Core.append_settlements(Core.early_settlements_loop(er), Core.checked_settlements_loop(ck))), i, 4n, st), Nat.add(Core.settlement_kind_status_count_loop(Core.remembered_settlements_loop(rm), i, 4n, st), Core.settlement_kind_status_count_loop(Core.append_settlements(Core.early_settlements_loop(er), Core.checked_settlements_loop(ck)), i, 4n, st)), Nat.add(Core.settlement_kind_status_count_loop(Core.remembered_settlements_loop(rm), i, 4n, st), Nat.add(Core.settlement_kind_status_count_loop(Core.early_settlements_loop(er), i, 4n, st), Core.settlement_kind_status_count_loop(Core.checked_settlements_loop(ck), i, 4n, st))), a1, mid)
  +pRem = Common.remKindStatusOcc(rm, i, st)
  +zEarly = Common.earlyNoRememberedStatus(er, i, st)
  +zChecked = Common.checkedNoRememberedStatus(ck, i, st)
  +c1 = Equal.cong(Nat, Nat, x => Nat.add(x, Nat.add(Core.settlement_kind_status_count_loop(Core.early_settlements_loop(er), i, 4n, st), Core.settlement_kind_status_count_loop(Core.checked_settlements_loop(ck), i, 4n, st))), Core.settlement_kind_status_count_loop(Core.remembered_settlements_loop(rm), i, 4n, st), Core.entry_status_match_loop(rm, i, st), pRem)
  +c2 = Equal.cong(Nat, Nat, x => Nat.add(Core.entry_status_match_loop(rm, i, st), Nat.add(x, Core.settlement_kind_status_count_loop(Core.checked_settlements_loop(ck), i, 4n, st))), Core.settlement_kind_status_count_loop(Core.early_settlements_loop(er), i, 4n, st), 0n, zEarly)
  +c3 = Equal.cong(Nat, Nat, x => Nat.add(Core.entry_status_match_loop(rm, i, st), Nat.add(0n, x)), Core.settlement_kind_status_count_loop(Core.checked_settlements_loop(ck), i, 4n, st), 0n, zChecked)
  +toZero = Equal.trans(Nat, Nat.add(Core.settlement_kind_status_count_loop(Core.remembered_settlements_loop(rm), i, 4n, st), Nat.add(Core.settlement_kind_status_count_loop(Core.early_settlements_loop(er), i, 4n, st), Core.settlement_kind_status_count_loop(Core.checked_settlements_loop(ck), i, 4n, st))), Nat.add(Core.entry_status_match_loop(rm, i, st), Nat.add(Core.settlement_kind_status_count_loop(Core.early_settlements_loop(er), i, 4n, st), Core.settlement_kind_status_count_loop(Core.checked_settlements_loop(ck), i, 4n, st))), Nat.add(Core.entry_status_match_loop(rm, i, st), Nat.add(0n, 0n)), c1, Equal.trans(Nat, Nat.add(Core.entry_status_match_loop(rm, i, st), Nat.add(Core.settlement_kind_status_count_loop(Core.early_settlements_loop(er), i, 4n, st), Core.settlement_kind_status_count_loop(Core.checked_settlements_loop(ck), i, 4n, st))), Nat.add(Core.entry_status_match_loop(rm, i, st), Nat.add(0n, Core.settlement_kind_status_count_loop(Core.checked_settlements_loop(ck), i, 4n, st))), Nat.add(Core.entry_status_match_loop(rm, i, st), Nat.add(0n, 0n)), c2, c3))
  Equal.trans(Nat, Core.settlement_kind_status_occurrences(Core.settlements_of(rm, er, ck), i, Core.SettlementRemembered{}, status), Nat.add(Core.entry_status_match_loop(rm, i, st), Nat.add(0n, 0n)), Core.entry_status_match_loop(rm, i, st), Equal.trans(Nat, Core.settlement_kind_status_occurrences(Core.settlements_of(rm, er, ck), i, Core.SettlementRemembered{}, status), Nat.add(Core.settlement_kind_status_count_loop(Core.remembered_settlements_loop(rm), i, 4n, st), Nat.add(Core.settlement_kind_status_count_loop(Core.early_settlements_loop(er), i, 4n, st), Core.settlement_kind_status_count_loop(Core.checked_settlements_loop(ck), i, 4n, st))), Nat.add(Core.entry_status_match_loop(rm, i, st), Nat.add(0n, 0n)), ab, toZero), Common.natAddZeroRight(Core.entry_status_match_loop(rm, i, st)))

def Laws.settlements_early_ignored_at_plan(remembered, early, checked, id):
  +rm = remembered
  +er = early
  +ck = checked
  +i = id
  +a1 = Common.kindOccAppend(Core.remembered_settlements_loop(rm), Core.append_settlements(Core.early_settlements_loop(er), Core.checked_settlements_loop(ck)), i, 2n)
  +a2 = Common.kindOccAppend(Core.early_settlements_loop(er), Core.checked_settlements_loop(ck), i, 2n)
  +mid = Equal.cong(Nat, Nat, x => Nat.add(Core.settlement_kind_count_loop(Core.remembered_settlements_loop(rm), i, 2n), x), Core.settlement_kind_count_loop(Core.append_settlements(Core.early_settlements_loop(er), Core.checked_settlements_loop(ck)), i, 2n), Nat.add(Core.settlement_kind_count_loop(Core.early_settlements_loop(er), i, 2n), Core.settlement_kind_count_loop(Core.checked_settlements_loop(ck), i, 2n)), a2)
  +ab = Equal.trans(Nat, Core.settlement_kind_count_loop(Core.append_settlements(Core.remembered_settlements_loop(rm), Core.append_settlements(Core.early_settlements_loop(er), Core.checked_settlements_loop(ck))), i, 2n), Nat.add(Core.settlement_kind_count_loop(Core.remembered_settlements_loop(rm), i, 2n), Core.settlement_kind_count_loop(Core.append_settlements(Core.early_settlements_loop(er), Core.checked_settlements_loop(ck)), i, 2n)), Nat.add(Core.settlement_kind_count_loop(Core.remembered_settlements_loop(rm), i, 2n), Nat.add(Core.settlement_kind_count_loop(Core.early_settlements_loop(er), i, 2n), Core.settlement_kind_count_loop(Core.checked_settlements_loop(ck), i, 2n))), a1, mid)
  +pEarly = Common.earlyKindOcc(er, i)
  +zRem = Common.rememberedNoIgnoredAtPlanKind(rm, i)
  +zChecked = Common.checkedNoIgnoredAtPlanKind(ck, i)
  +c1 = Equal.cong(Nat, Nat, x => Nat.add(x, Nat.add(Core.settlement_kind_count_loop(Core.early_settlements_loop(er), i, 2n), Core.settlement_kind_count_loop(Core.checked_settlements_loop(ck), i, 2n))), Core.settlement_kind_count_loop(Core.remembered_settlements_loop(rm), i, 2n), 0n, zRem)
  +c2 = Equal.cong(Nat, Nat, x => Nat.add(0n, Nat.add(x, Core.settlement_kind_count_loop(Core.checked_settlements_loop(ck), i, 2n))), Core.settlement_kind_count_loop(Core.early_settlements_loop(er), i, 2n), Core.entry_occurrences(er, i), pEarly)
  +c3 = Equal.cong(Nat, Nat, x => Nat.add(0n, Nat.add(Core.entry_occurrences(er, i), x)), Core.settlement_kind_count_loop(Core.checked_settlements_loop(ck), i, 2n), 0n, zChecked)
  +toC = Equal.trans(Nat, Nat.add(Core.settlement_kind_count_loop(Core.remembered_settlements_loop(rm), i, 2n), Nat.add(Core.settlement_kind_count_loop(Core.early_settlements_loop(er), i, 2n), Core.settlement_kind_count_loop(Core.checked_settlements_loop(ck), i, 2n))), Nat.add(0n, Nat.add(Core.settlement_kind_count_loop(Core.early_settlements_loop(er), i, 2n), Core.settlement_kind_count_loop(Core.checked_settlements_loop(ck), i, 2n))), Nat.add(0n, Nat.add(Core.entry_occurrences(er, i), 0n)), c1, Equal.trans(Nat, Nat.add(0n, Nat.add(Core.settlement_kind_count_loop(Core.early_settlements_loop(er), i, 2n), Core.settlement_kind_count_loop(Core.checked_settlements_loop(ck), i, 2n))), Nat.add(0n, Nat.add(Core.entry_occurrences(er, i), Core.settlement_kind_count_loop(Core.checked_settlements_loop(ck), i, 2n))), Nat.add(0n, Nat.add(Core.entry_occurrences(er, i), 0n)), c2, c3))
  Equal.trans(Nat, Core.settlement_kind_occurrences(Core.settlements_of(rm, er, ck), i, Core.SettlementIgnoredAtPlan{}), Nat.add(0n, Nat.add(Core.entry_occurrences(er, i), 0n)), Core.entry_occurrences(er, i), Equal.trans(Nat, Core.settlement_kind_occurrences(Core.settlements_of(rm, er, ck), i, Core.SettlementIgnoredAtPlan{}), Nat.add(Core.settlement_kind_count_loop(Core.remembered_settlements_loop(rm), i, 2n), Nat.add(Core.settlement_kind_count_loop(Core.early_settlements_loop(er), i, 2n), Core.settlement_kind_count_loop(Core.checked_settlements_loop(ck), i, 2n))), Nat.add(0n, Nat.add(Core.entry_occurrences(er, i), 0n)), ab, toC), Common.natAddZeroRight(Core.entry_occurrences(er, i)))

def Laws.settlements_checked_compile_error(remembered, early, checked, id):
  +rm = remembered
  +er = early
  +ck = checked
  +i = id
  +a1 = Common.kindOccAppend(Core.remembered_settlements_loop(rm), Core.append_settlements(Core.early_settlements_loop(er), Core.checked_settlements_loop(ck)), i, 3n)
  +a2 = Common.kindOccAppend(Core.early_settlements_loop(er), Core.checked_settlements_loop(ck), i, 3n)
  +mid = Equal.cong(Nat, Nat, x => Nat.add(Core.settlement_kind_count_loop(Core.remembered_settlements_loop(rm), i, 3n), x), Core.settlement_kind_count_loop(Core.append_settlements(Core.early_settlements_loop(er), Core.checked_settlements_loop(ck)), i, 3n), Nat.add(Core.settlement_kind_count_loop(Core.early_settlements_loop(er), i, 3n), Core.settlement_kind_count_loop(Core.checked_settlements_loop(ck), i, 3n)), a2)
  +ab = Equal.trans(Nat, Core.settlement_kind_count_loop(Core.append_settlements(Core.remembered_settlements_loop(rm), Core.append_settlements(Core.early_settlements_loop(er), Core.checked_settlements_loop(ck))), i, 3n), Nat.add(Core.settlement_kind_count_loop(Core.remembered_settlements_loop(rm), i, 3n), Core.settlement_kind_count_loop(Core.append_settlements(Core.early_settlements_loop(er), Core.checked_settlements_loop(ck)), i, 3n)), Nat.add(Core.settlement_kind_count_loop(Core.remembered_settlements_loop(rm), i, 3n), Nat.add(Core.settlement_kind_count_loop(Core.early_settlements_loop(er), i, 3n), Core.settlement_kind_count_loop(Core.checked_settlements_loop(ck), i, 3n))), a1, mid)
  +pChecked = Common.checkedCompiledOcc(ck, i)
  +zRem = Common.rememberedNoCompiledKind(rm, i)
  +zEarly = Common.earlyNoCompiledKind(er, i)
  +c1 = Equal.cong(Nat, Nat, x => Nat.add(x, Nat.add(Core.settlement_kind_count_loop(Core.early_settlements_loop(er), i, 3n), Core.settlement_kind_count_loop(Core.checked_settlements_loop(ck), i, 3n))), Core.settlement_kind_count_loop(Core.remembered_settlements_loop(rm), i, 3n), 0n, zRem)
  +c2 = Equal.cong(Nat, Nat, x => Nat.add(0n, Nat.add(x, Core.settlement_kind_count_loop(Core.checked_settlements_loop(ck), i, 3n))), Core.settlement_kind_count_loop(Core.early_settlements_loop(er), i, 3n), 0n, zEarly)
  +c3 = Equal.cong(Nat, Nat, x => Nat.add(0n, Nat.add(0n, x)), Core.settlement_kind_count_loop(Core.checked_settlements_loop(ck), i, 3n), Core.entry_status_match_loop(ck, i, 5n), pChecked)
  +toC = Equal.trans(Nat,
    Nat.add(Core.settlement_kind_count_loop(Core.remembered_settlements_loop(rm), i, 3n), Nat.add(Core.settlement_kind_count_loop(Core.early_settlements_loop(er), i, 3n), Core.settlement_kind_count_loop(Core.checked_settlements_loop(ck), i, 3n))),
    Nat.add(Core.settlement_kind_count_loop(Core.early_settlements_loop(er), i, 3n), Core.settlement_kind_count_loop(Core.checked_settlements_loop(ck), i, 3n)),
    Core.entry_status_match_loop(ck, i, 5n),
    c1,
    Equal.trans(Nat,
      Nat.add(Core.settlement_kind_count_loop(Core.early_settlements_loop(er), i, 3n), Core.settlement_kind_count_loop(Core.checked_settlements_loop(ck), i, 3n)),
      Core.settlement_kind_count_loop(Core.checked_settlements_loop(ck), i, 3n),
      Core.entry_status_match_loop(ck, i, 5n),
      c2, c3))
  Equal.trans(Nat,
    Core.settlement_kind_occurrences(Core.settlements_of(rm, er, ck), i, Core.SettlementCompiledWithError{}),
    Nat.add(Core.settlement_kind_count_loop(Core.remembered_settlements_loop(rm), i, 3n), Nat.add(Core.settlement_kind_count_loop(Core.early_settlements_loop(er), i, 3n), Core.settlement_kind_count_loop(Core.checked_settlements_loop(ck), i, 3n))),
    Core.entry_status_match_loop(ck, i, 5n),
    ab, toC)

def Laws.plan_accepted_length_and_ids(cmd, i, h):
  +c = cmd
  Common.acceptedPlanLength(Core.missing_hit_count_ids(c), c, h)

def Laws.plan_accepted_decision_id_at_index(cmd, i, h):
  +c = cmd
  +ix = i
  Common.acceptedPlanDecisionId(Core.missing_hit_count_ids(c), c, ix, h)

def Laws.plan_closed_mutant_early_carries_status(cmd, i, hAcc, hClosed):
  +c = cmd
  Common.acceptedClosedDecision(Core.missing_hit_count_ids(c), c, i, hAcc, hClosed)

def Laws.plan_open_static_ignore_static_empty_early(cmd, i, hAcc, hStaticPresent, hIgnore, hClosed, hStatic, hCount):
  +c = cmd
  Common.openStaticIgnoreEmptyAccepted(Core.missing_hit_count_ids(c), c, i, hAcc, hClosed, hStatic, hStaticPresent, hIgnore, hCount)

def Laws.plan_open_static_ignore_static_covering_run(cmd, i, hAcc, hStaticPresent, hIgnore, hClosed, hStatic, hCountNeq):
  +c = cmd
  Common.openStaticIgnoreCoveringAccepted(Core.missing_hit_count_ids(c), c, i, hAcc, hClosed, hStatic, hStaticPresent, hIgnore, hCountNeq)

def Laws.plan_open_static_disabled_whole_suite_no_filter(cmd, i, hAcc, hStaticPresent, hIgnoreFalse, hClosed, hStatic, hGlobalFalse):
  +c = cmd
  Helpers.openStaticDisabledWholeAccepted(Core.missing_hit_count_ids(c), c, i, hAcc, hClosed, hStatic, hStaticPresent, hIgnoreFalse, hGlobalFalse)

def Laws.ordered_covering_tests_no_foreign_ids(tests, killers, id, h):
  +ts = tests
  +ks = killers
  +i = id
  Helpers.orderedFromFlagsNoForeign(Core.has_prior_killer(ts, ks), Core.first_prior_killer_id(ts, ks), ts, i, h, hh => Helpers.firstKillerContainedLoop(ts, ks, hh))

def Laws.ordered_covering_tests_killer_first_once(tests, killers, hHas):
  +ts = tests
  +ks = killers
  Helpers.orderedFromFlagsKillerFirstOnce(Core.has_prior_killer(ts, ks), Core.first_prior_killer_id(ts, ks), ts, hHas)

def Laws.ordered_covering_tests_non_killer_multiplicity(tests, killers, id, hNeq):
  +ts = tests
  +ks = killers
  +i = id
  +hKillFalse = Helpers.natIsEqFalseOfNotEq(Core.first_prior_killer_id(ts, ks), i, hk => hNeq(Equal.sym(Nat, Core.first_prior_killer_id(ts, ks), i, hk)))
  Helpers.orderedFromFlagsNonKillerMult(Core.has_prior_killer(ts, ks), Core.first_prior_killer_id(ts, ks), ts, i, hKillFalse)

def Laws.plan_open_per_test_no_coverage_run(cmd, i, hLt, hAcc, hClosed, hCoverage, hStaticFalse, hCountZero):
  +c = cmd
  +ix = i
  +dec = Helpers.acceptedPlanDecisionAtGuarded(Core.missing_hit_count_ids(c), c, ix, hAcc, hLt)
  +plan = Helpers.openPerTestOne(Core.plan_command_mutant_at(c, ix), c, hClosed, hCoverage, hStaticFalse, hCountZero)
  Equal.trans(Core.MutantPlan, Core.plan_decision_at(Core.plan_decisions(Core.plan_mutant_tests(c)), ix), Core.decide_plan_one(Core.plan_command_mutant_at(c, ix), c), Core.PlanRun{Core.mutant_input_id(Core.plan_command_mutant_at(c, ix)), Core.RunNoCoverage{}, Core.PlanFilter{Nil{}}, Nil{}}, dec, plan)

def Laws.plan_open_no_static_map_whole_suite_no_filter(cmd, i, hLt, hAcc, hStaticPresentFalse, hClosed, hGlobalFalse, hCoverageNotPerTest):
  +c = cmd
  +ix = i
  +dec = Helpers.acceptedPlanDecisionAtGuarded(Core.missing_hit_count_ids(c), c, ix, hAcc, hLt)
  +plan = Helpers.openNoStaticWholeOne(Core.plan_command_mutant_at(c, ix), c, hStaticPresentFalse, hClosed, hGlobalFalse, hCoverageNotPerTest)
  Equal.trans(Core.MutantPlan, Core.plan_decision_at(Core.plan_decisions(Core.plan_mutant_tests(c)), ix), Core.decide_plan_one(Core.plan_command_mutant_at(c, ix), c), Core.PlanRun{Core.mutant_input_id(Core.plan_command_mutant_at(c, ix)), Core.RunWholeSuite{}, Core.PlanNoFilter{}, Core.mutant_input_prior_killers(Core.plan_command_mutant_at(c, ix))}, dec, plan)

def Laws.partition_checked_plans_passed_binding(entries, i, hLt, hPass):
  +es = entries
  +ix = i
  Helpers.passedDecisionAt(es, 0n, ix, ix, {==}, hPass, hLt)

def Laws.settlements_checked_ignored_preserves_reason(remembered, early, checked, id, reason):
  +rm = remembered
  +er = early
  +ck = checked
  +i = id
  +rn = reason
  +a1 = Common.kindReasonOccAppend(Core.remembered_settlements_loop(rm), Core.append_settlements(Core.early_settlements_loop(er), Core.checked_settlements_loop(ck)), i, 1n, rn)
  +a2 = Common.kindReasonOccAppend(Core.early_settlements_loop(er), Core.checked_settlements_loop(ck), i, 1n, rn)
  +mid = Equal.cong(Nat, Nat, x => Nat.add(Core.settlement_kind_reason_count_loop(Core.remembered_settlements_loop(rm), i, 1n, rn), x), Core.settlement_kind_reason_count_loop(Core.append_settlements(Core.early_settlements_loop(er), Core.checked_settlements_loop(ck)), i, 1n, rn), Nat.add(Core.settlement_kind_reason_count_loop(Core.early_settlements_loop(er), i, 1n, rn), Core.settlement_kind_reason_count_loop(Core.checked_settlements_loop(ck), i, 1n, rn)), a2)
  +ab = Equal.trans(Nat, Core.settlement_kind_reason_count_loop(Core.append_settlements(Core.remembered_settlements_loop(rm), Core.append_settlements(Core.early_settlements_loop(er), Core.checked_settlements_loop(ck))), i, 1n, rn), Nat.add(Core.settlement_kind_reason_count_loop(Core.remembered_settlements_loop(rm), i, 1n, rn), Core.settlement_kind_reason_count_loop(Core.append_settlements(Core.early_settlements_loop(er), Core.checked_settlements_loop(ck)), i, 1n, rn)), Nat.add(Core.settlement_kind_reason_count_loop(Core.remembered_settlements_loop(rm), i, 1n, rn), Nat.add(Core.settlement_kind_reason_count_loop(Core.early_settlements_loop(er), i, 1n, rn), Core.settlement_kind_reason_count_loop(Core.checked_settlements_loop(ck), i, 1n, rn))), a1, mid)
  +pChecked = Common.checkedIgnoredReasonOcc(ck, i, rn)
  +zRem = Common.rememberedNoIgnoredCheckReason(rm, i, rn)
  +zEarly = Common.earlyNoIgnoredCheckReason(er, i, rn)
  +c1 = Equal.cong(Nat, Nat, x => Nat.add(x, Nat.add(Core.settlement_kind_reason_count_loop(Core.early_settlements_loop(er), i, 1n, rn), Core.settlement_kind_reason_count_loop(Core.checked_settlements_loop(ck), i, 1n, rn))), Core.settlement_kind_reason_count_loop(Core.remembered_settlements_loop(rm), i, 1n, rn), 0n, zRem)
  +c2 = Equal.cong(Nat, Nat, x => Nat.add(0n, Nat.add(x, Core.settlement_kind_reason_count_loop(Core.checked_settlements_loop(ck), i, 1n, rn))), Core.settlement_kind_reason_count_loop(Core.early_settlements_loop(er), i, 1n, rn), 0n, zEarly)
  +c3 = Equal.cong(Nat, Nat, x => Nat.add(0n, Nat.add(0n, x)), Core.settlement_kind_reason_count_loop(Core.checked_settlements_loop(ck), i, 1n, rn), Core.entry_status_reason_id_count_loop(ck, i, 7n, rn), pChecked)
  Equal.trans(Nat, Core.settlement_kind_reason_occurrences(Core.settlements_of(rm, er, ck), i, Core.SettlementIgnoredAtCheck{}, rn), Nat.add(Core.settlement_kind_reason_count_loop(Core.remembered_settlements_loop(rm), i, 1n, rn), Nat.add(Core.settlement_kind_reason_count_loop(Core.early_settlements_loop(er), i, 1n, rn), Core.settlement_kind_reason_count_loop(Core.checked_settlements_loop(ck), i, 1n, rn))), Core.entry_status_reason_id_count_loop(ck, i, 7n, rn), ab, Equal.trans(Nat, Nat.add(Core.settlement_kind_reason_count_loop(Core.remembered_settlements_loop(rm), i, 1n, rn), Nat.add(Core.settlement_kind_reason_count_loop(Core.early_settlements_loop(er), i, 1n, rn), Core.settlement_kind_reason_count_loop(Core.checked_settlements_loop(ck), i, 1n, rn))), Nat.add(Core.settlement_kind_reason_count_loop(Core.early_settlements_loop(er), i, 1n, rn), Core.settlement_kind_reason_count_loop(Core.checked_settlements_loop(ck), i, 1n, rn)), Core.entry_status_reason_id_count_loop(ck, i, 7n, rn), c1, Equal.trans(Nat, Nat.add(Core.settlement_kind_reason_count_loop(Core.early_settlements_loop(er), i, 1n, rn), Core.settlement_kind_reason_count_loop(Core.checked_settlements_loop(ck), i, 1n, rn)), Core.settlement_kind_reason_count_loop(Core.checked_settlements_loop(ck), i, 1n, rn), Core.entry_status_reason_id_count_loop(ck, i, 7n, rn), c2, c3)))
