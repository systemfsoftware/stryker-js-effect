# What holds for mutant test planning, the covering test order, checked plan partition,
# settlement conservation and ignored-reason counting.
# Gemini Auto drafts 20261230T121945Z-4aa945ac (all laws), 20261230T122722Z-22a3e9e2 (replacement
# for settlements_checked_ignored_preserves_reason after the first draft called
# entry_status_reason_occurrences with an id argument the stub helper does not take), and
# 20261230T125332Z-fbf402bd (Round 2 narrow verdict replacing the three kernel-falsified laws
# plan_open_no_static_map_whole_suite_no_filter, plan_open_per_test_no_coverage_run and
# partition_checked_plans_passed_binding), frozen with syntax-only normalization: Bool constructor
# spelling True{}/False{}, Nat count guards in proposition form {count != 0n : Nat} / {count == 0n : Nat},
# and the verdict's `{i < count : Bool}` in-bounds guards written as {Nat.is_lt(i, count) == True{} : Bool}
# (the in-bounds guard on law 1 was added per the verdict's own note; the kernel confirmed the printed
# law 1 was still false on out-of-bounds default mutants).

import Base
import ./Core.bend as Core

law plan_refuses_missing_hit_counts:
  for cmd: Core.PlanCommand
  {Core.test_list_count(Core.missing_hit_count_ids(cmd)) != 0n : Nat} -> {Core.plan_mutant_tests(cmd) == Core.PlanRefusedHitCounts{Core.missing_hit_count_ids(cmd)} : Core.PlanOutcome}


law plan_accepts_when_no_missing_hit_counts:
  for cmd: Core.PlanCommand
  {Core.test_list_count(Core.missing_hit_count_ids(cmd)) == 0n : Nat} -> {Core.plan_accepted(Core.plan_mutant_tests(cmd)) == True{} : Bool}


law plan_accepted_length_and_ids:
  for cmd: Core.PlanCommand
  for i: Nat
  {Core.plan_accepted(Core.plan_mutant_tests(cmd)) == True{} : Bool} -> {Core.plan_decision_count(Core.plan_decisions(Core.plan_mutant_tests(cmd))) == Core.plan_command_mutant_count(cmd) : Nat}


law plan_accepted_decision_id_at_index:
  for cmd: Core.PlanCommand
  for i: Nat
  {Core.plan_accepted(Core.plan_mutant_tests(cmd)) == True{} : Bool} -> {Core.plan_mutant(Core.plan_decision_at(Core.plan_decisions(Core.plan_mutant_tests(cmd)), i)) == Core.mutant_input_id(Core.plan_command_mutant_at(cmd, i)) : Nat}


law plan_closed_mutant_early_carries_status:
  for cmd: Core.PlanCommand
  for i: Nat
  {Core.plan_accepted(Core.plan_mutant_tests(cmd)) == True{} : Bool} -> {Core.mutant_input_closed(Core.plan_command_mutant_at(cmd, i)) == True{} : Bool} -> {Core.plan_decision_at(Core.plan_decisions(Core.plan_mutant_tests(cmd)), i) == Core.PlanEarly{Core.mutant_input_id(Core.plan_command_mutant_at(cmd, i)), Core.mutant_input_status(Core.plan_command_mutant_at(cmd, i)), Core.EarlyCarriesStatus{}} : Core.MutantPlan}


law plan_open_per_test_no_coverage_run:
  for cmd: Core.PlanCommand
  for i: Nat
  {Nat.is_lt(i, Core.plan_command_mutant_count(cmd)) == True{} : Bool} -> {Core.plan_accepted(Core.plan_mutant_tests(cmd)) == True{} : Bool} -> {Core.mutant_input_closed(Core.plan_command_mutant_at(cmd, i)) == False{} : Bool} -> {Core.plan_command_coverage(cmd) == Core.AnalysisPerTest{} : Core.CoverageAnalysis} -> {Core.mutant_input_static(Core.plan_command_mutant_at(cmd, i)) == False{} : Bool} -> {Core.test_input_count(Core.mutant_input_covering_tests(Core.plan_command_mutant_at(cmd, i))) == 0n : Nat} -> {Core.plan_decision_at(Core.plan_decisions(Core.plan_mutant_tests(cmd)), i) == Core.PlanRun{Core.mutant_input_id(Core.plan_command_mutant_at(cmd, i)), Core.RunNoCoverage{}, Core.PlanFilter{[]}, []} : Core.MutantPlan}


law plan_open_static_ignore_static_empty_early:
  for cmd: Core.PlanCommand
  for i: Nat
  {Core.plan_accepted(Core.plan_mutant_tests(cmd)) == True{} : Bool} -> {Core.plan_command_static_coverage_present(cmd) == True{} : Bool} -> {Core.plan_command_ignore_static(cmd) == True{} : Bool} -> {Core.mutant_input_closed(Core.plan_command_mutant_at(cmd, i)) == False{} : Bool} -> {Core.mutant_input_static(Core.plan_command_mutant_at(cmd, i)) == True{} : Bool} -> {Core.test_input_count(Core.mutant_input_covering_tests(Core.plan_command_mutant_at(cmd, i))) == 0n : Nat} -> {Core.plan_decision_at(Core.plan_decisions(Core.plan_mutant_tests(cmd)), i) == Core.PlanEarly{Core.mutant_input_id(Core.plan_command_mutant_at(cmd, i)), Core.StatusIgnored{}, Core.EarlyIgnoreStatic{}} : Core.MutantPlan}


law plan_open_static_ignore_static_covering_run:
  for cmd: Core.PlanCommand
  for i: Nat
  {Core.plan_accepted(Core.plan_mutant_tests(cmd)) == True{} : Bool} -> {Core.plan_command_static_coverage_present(cmd) == True{} : Bool} -> {Core.plan_command_ignore_static(cmd) == True{} : Bool} -> {Core.mutant_input_closed(Core.plan_command_mutant_at(cmd, i)) == False{} : Bool} -> {Core.mutant_input_static(Core.plan_command_mutant_at(cmd, i)) == True{} : Bool} -> {Core.test_input_count(Core.mutant_input_covering_tests(Core.plan_command_mutant_at(cmd, i))) != 0n : Nat} -> {Core.plan_decision_at(Core.plan_decisions(Core.plan_mutant_tests(cmd)), i) == Core.PlanRun{Core.mutant_input_id(Core.plan_command_mutant_at(cmd, i)), Core.RunCoveringTests{}, Core.PlanFilter{Core.ordered_covering_tests(Core.mutant_input_covering_tests(Core.plan_command_mutant_at(cmd, i)), Core.mutant_input_prior_killers(Core.plan_command_mutant_at(cmd, i)))}, []} : Core.MutantPlan}


law plan_open_static_disabled_whole_suite_no_filter:
  for cmd: Core.PlanCommand
  for i: Nat
  {Core.plan_accepted(Core.plan_mutant_tests(cmd)) == True{} : Bool} -> {Core.plan_command_static_coverage_present(cmd) == True{} : Bool} -> {Core.plan_command_ignore_static(cmd) == False{} : Bool} -> {Core.mutant_input_closed(Core.plan_command_mutant_at(cmd, i)) == False{} : Bool} -> {Core.mutant_input_static(Core.plan_command_mutant_at(cmd, i)) == True{} : Bool} -> {Core.global_filter_present(Core.plan_command_global_filter(cmd)) == False{} : Bool} -> {Core.plan_decision_at(Core.plan_decisions(Core.plan_mutant_tests(cmd)), i) == Core.PlanRun{Core.mutant_input_id(Core.plan_command_mutant_at(cmd, i)), Core.RunWholeSuite{}, Core.PlanNoFilter{}, Core.mutant_input_prior_killers(Core.plan_command_mutant_at(cmd, i))} : Core.MutantPlan}


law plan_open_no_static_map_whole_suite_no_filter:
  for cmd: Core.PlanCommand
  for i: Nat
  {Nat.is_lt(i, Core.plan_command_mutant_count(cmd)) == True{} : Bool} -> {Core.plan_accepted(Core.plan_mutant_tests(cmd)) == True{} : Bool} -> {Core.plan_command_static_coverage_present(cmd) == False{} : Bool} -> {Core.mutant_input_closed(Core.plan_command_mutant_at(cmd, i)) == False{} : Bool} -> {Core.global_filter_present(Core.plan_command_global_filter(cmd)) == False{} : Bool} -> {Core.coverage_is_per_test(Core.plan_command_coverage(cmd)) == False{} : Bool} -> {Core.plan_decision_at(Core.plan_decisions(Core.plan_mutant_tests(cmd)), i) == Core.PlanRun{Core.mutant_input_id(Core.plan_command_mutant_at(cmd, i)), Core.RunWholeSuite{}, Core.PlanNoFilter{}, Core.mutant_input_prior_killers(Core.plan_command_mutant_at(cmd, i))} : Core.MutantPlan}


law ordered_covering_tests_no_foreign_ids:
  for tests: +List<Core.TestInput>
  for killers: +List<Nat>
  for id: Nat
  {Core.test_list_contains(Core.ordered_covering_tests(tests, killers), id) == True{} : Bool} -> {Core.test_input_contains(tests, id) == True{} : Bool}


law ordered_covering_tests_killer_first_once:
  for tests: +List<Core.TestInput>
  for killers: +List<Nat>
  {Core.has_prior_killer(tests, killers) == True{} : Bool} -> {Core.test_list_at(Core.ordered_covering_tests(tests, killers), 0n) == Core.first_prior_killer_id(tests, killers) : Nat}


law ordered_covering_tests_non_killer_multiplicity:
  for tests: +List<Core.TestInput>
  for killers: +List<Nat>
  for id: Nat
  {id != Core.first_prior_killer_id(tests, killers) : Nat} -> {Core.test_list_occurrences(Core.ordered_covering_tests(tests, killers), id) == Core.test_input_occurrences(tests, id) : Nat}


law partition_checked_plans_length_preserved:
  for entries: +List<Core.CheckedEntry>
  {Core.checked_decision_count(Core.partition_checked_plans(entries)) == Core.checked_entry_count(entries) : Nat}


law partition_checked_plans_passed_binding:
  for entries: +List<Core.CheckedEntry>
  for i: Nat
  {Nat.is_lt(i, Core.checked_entry_count(entries)) == True{} : Bool} -> {Core.check_outcome_is_passed(Core.checked_entry_outcome(Core.checked_entry_at(entries, i))) == True{} : Bool} -> {Core.checked_decision_at(Core.partition_checked_plans(entries), i) == Core.CheckedPlanPassed{Core.checked_entry_mutant(Core.checked_entry_at(entries, i)), i} : Core.CheckedPlanDecision}


law partition_checked_plans_failed_binding:
  for entries: +List<Core.CheckedEntry>
  for i: Nat
  {Core.check_outcome_is_failed(Core.checked_entry_outcome(Core.checked_entry_at(entries, i))) == True{} : Bool} -> {Core.checked_decision_at(Core.partition_checked_plans(entries), i) == Core.CheckedPlanFailed{Core.checked_entry_mutant(Core.checked_entry_at(entries, i)), i, Core.check_outcome_reason(Core.checked_entry_outcome(Core.checked_entry_at(entries, i)))} : Core.CheckedPlanDecision}


law partition_checked_plans_ignored_binding:
  for entries: +List<Core.CheckedEntry>
  for i: Nat
  {Core.check_outcome_is_ignored(Core.checked_entry_outcome(Core.checked_entry_at(entries, i))) == True{} : Bool} -> {Core.checked_decision_at(Core.partition_checked_plans(entries), i) == Core.CheckedPlanIgnored{Core.checked_entry_mutant(Core.checked_entry_at(entries, i)), i, Core.check_outcome_reason(Core.checked_entry_outcome(Core.checked_entry_at(entries, i)))} : Core.CheckedPlanDecision}


law settlements_conservation_by_id:
  for remembered: +List<Core.ResultEntry>
  for early: +List<Core.ResultEntry>
  for checked: +List<Core.ResultEntry>
  for id: Nat
  {Core.settlement_occurrences(Core.settlements_of(remembered, early, checked), id) == (Core.entry_occurrences(remembered, id) + (Core.entry_occurrences(early, id) + Core.settled_entry_occurrences(checked, id) : Nat) : Nat) : Nat}


law settlements_remembered_kind_and_status:
  for remembered: +List<Core.ResultEntry>
  for early: +List<Core.ResultEntry>
  for checked: +List<Core.ResultEntry>
  for id: Nat
  for status: Core.ResultStatus
  {Core.settlement_kind_status_occurrences(Core.settlements_of(remembered, early, checked), id, Core.SettlementRemembered{}, status) == Core.entry_status_occurrences(remembered, id, status) : Nat}


law settlements_early_ignored_at_plan:
  for remembered: +List<Core.ResultEntry>
  for early: +List<Core.ResultEntry>
  for checked: +List<Core.ResultEntry>
  for id: Nat
  {Core.settlement_kind_occurrences(Core.settlements_of(remembered, early, checked), id, Core.SettlementIgnoredAtPlan{}) == Core.entry_occurrences(early, id) : Nat}


law settlements_checked_compile_error:
  for remembered: +List<Core.ResultEntry>
  for early: +List<Core.ResultEntry>
  for checked: +List<Core.ResultEntry>
  for id: Nat
  {Core.settlement_kind_occurrences(Core.settlements_of(remembered, early, checked), id, Core.SettlementCompiledWithError{}) == Core.entry_status_occurrences(checked, id, Core.StatusCompileError{}) : Nat}


law settlements_checked_ignored_preserves_reason:
  for remembered: +List<Core.ResultEntry>
  for early: +List<Core.ResultEntry>
  for checked: +List<Core.ResultEntry>
  for id: Nat
  for reason: Nat
  {Core.settlement_kind_reason_occurrences(Core.settlements_of(remembered, early, checked), id, Core.SettlementIgnoredAtCheck{}, reason) == Core.entry_status_reason_occurrences_for_id(checked, id, Core.StatusIgnored{}, reason) : Nat}


law ignored_reason_count_matches_status_and_reason:
  for results: +List<Core.ResultEntry>
  for reason: Nat
  {Core.ignored_reason_count(results, reason) == Core.entry_status_reason_occurrences(results, Core.StatusIgnored{}, reason) : Nat}
