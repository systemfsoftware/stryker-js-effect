import Base
import ./LAWS.bend as Laws
import ./ProofTest.bend as ProofTest
import ./ProofMutant.bend as ProofMutant
import ./ProofCost.bend as ProofCost
import ./ProofPlan.bend as ProofPlan
import ./ProofMerge.bend as ProofMerge

def Laws.plan_shards_conserves_planned_mutants(request, project, id):
  ProofPlan.provePlanConserves(request, project, id)

def Laws.merge_reports_refuses_gap(shards, reports, shard, project, id, gapTrue):
  ProofPlan.proveMergeRefusesGap(shards, reports, shard, project, id, gapTrue)

def Laws.merge_reports_refuses_overlap(shards, reports, project, id, overlapTrue):
  ProofPlan.proveMergeRefusesOverlap(shards, reports, project, id, overlapTrue)

def Laws.merge_reports_accepts_exact_partition(shards, reports, project, id, accepted):
  ProofMerge.proveMergeReportsAcceptsExactPartition(shards, reports, project, id, accepted)

def Laws.merge_reports_refuses_invented(shards, reports, project, id, invented):
  ProofMerge.proveMergeReportsRefusesInvented(shards, reports, project, id, invented)

def Laws.union_mutants_conserves_keys(entries, file, mutant, guard):
  ProofMutant.proveUnionMutantsConservesKeys(entries, file, mutant, guard)

def Laws.union_mutants_keeps_last_value(entries, file, mutant):
  ProofMutant.proveUnionMutantsKeepsLastValue(entries, file, mutant)

def Laws.union_costs_preserves_measured(entries, mutant, guard):
  ProofCost.proveUnionCostsPreservesMeasured(entries, mutant, guard)

def Laws.union_tests_keeps_last_value(entries, key):
  ProofTest.proveUnionTestsKeepsLastValue(entries, key)

def ProofReady() -> {True{} == True{} : Bool}:
  {==}
