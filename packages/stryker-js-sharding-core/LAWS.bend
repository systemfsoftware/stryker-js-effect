# What holds for the shard plan, the merge of shard reports and the join of incremental shard reports.
# Laws 1,7,9 drafted by Gemini (ask 20261230T070801Z-ef8b7db8); laws 2,3,4,5,6,8 replaced by Gemini verdict
# (ask 20261230T073035Z-14dc611b), with syntax-only normalization: the `when` clause expressed as a Bend-legal
# guarded implication `{guard : Bool} -> {equality : T}`, Nat comparisons in Nat.is_gt, and law 5's bare
# List<ReportedProject> fixed to Core.ReportedProject.

import Base
import ./Core.bend as Core

# 1. Shard planning conservation
law plan_shards_conserves_planned_mutants:
  for request: Core.PlanRequest
  for project: Nat
  for id: Nat
  {Core.placed_count(Core.plan_shards(request), project, id) == Core.planned_count(request, project, id) : Nat}

# 2. Shard report merge acceptance
law merge_reports_accepts_exact_partition:
  for shards: +List<Core.PlannedShard>
  for reports: +List<Core.ReportedProject>
  for project: Nat
  for id: Nat
  {Core.merge_accepted(Core.merge_reports(shards, reports)) == True{} : Bool} -> {Core.merged_count(Core.merge_reports(shards, reports), project, id) == Core.planned_project_count(shards, project, id) : Nat}

# 3. Shard report merge refusal — gap
law merge_reports_refuses_gap:
  for shards: +List<Core.PlannedShard>
  for reports: +List<Core.ReportedProject>
  for shard: Nat
  for project: Nat
  for id: Nat
  {Core.has_gap(shards, reports) == True{} : Bool} -> {Core.merge_accepted(Core.merge_reports(shards, reports)) == False{} : Bool}

# 4. Shard report merge refusal — overlap
law merge_reports_refuses_overlap:
  for shards: +List<Core.PlannedShard>
  for reports: +List<Core.ReportedProject>
  for project: Nat
  for id: Nat
  {Core.has_overlap(shards, reports) == True{} : Bool} -> {Core.merge_accepted(Core.merge_reports(shards, reports)) == False{} : Bool}

# 5. Shard report merge refusal — invented
law merge_reports_refuses_invented:
  for shards: +List<Core.PlannedShard>
  for reports: +List<Core.ReportedProject>
  for project: Nat
  for id: Nat
  {Core.has_invented(shards, reports) == True{} : Bool} -> {Core.merge_accepted(Core.merge_reports(shards, reports)) == False{} : Bool}

# 6. Incremental mutant union conservation
law union_mutants_conserves_keys:
  for entries: +List<Core.MutantEntry>
  for file: Nat
  for mutant: Nat
  {(Nat.is_gt(Core.mutant_entry_count(entries, file, mutant), 0n)) == True{} : Bool} -> {Core.mutant_entry_count(Core.union_mutants(entries), file, mutant) == 1n : Nat}

# 7. Incremental mutant union last-value binding
law union_mutants_keeps_last_value:
  for entries: +List<Core.MutantEntry>
  for file: Nat
  for mutant: Nat
  {Core.mutant_value_of(Core.union_mutants(entries), file, mutant) == Core.last_mutant_value(entries, file, mutant) : Nat}

# 8. Incremental cost union measured-value preservation
law union_costs_preserves_measured:
  for entries: +List<Core.CostEntry>
  for mutant: Nat
  {(Nat.is_gt(Core.cost_measured_count(entries, mutant), 0n)) == True{} : Bool} -> {Core.cost_value_of(Core.union_costs(entries), mutant) == Core.first_measured_value(entries, mutant) : Nat}

# 9. Incremental test union last-value binding
law union_tests_keeps_last_value:
  for entries: +List<Core.TestEntry>
  for key: Nat
  {Core.test_value_of(Core.union_tests(entries), key) == Core.last_test_value(entries, key) : Nat}
