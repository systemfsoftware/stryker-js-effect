import Base
import ./Core.bend as Core

def placedMutantsCount(+mutants: +List<Core.Mutant>, +project: Nat, +id: Nat, +acc: Nat) -> {Core.placed_mutant_count(Core.place_mutants(mutants), project, id, acc) == Core.mutant_dep_count(mutants, project, id, acc) : Nat}:
  match mutants:
    case Nil{}:
      {==}
    case Core.Mutant{+p, +i, _, _, _} <> (+rest):
      +nextAcc = Core.add_if(Bool.and(Nat.is_eq(p, project), Nat.is_eq(i, id)), acc)
      placedMutantsCount(rest, project, id, nextAcc)

def shardPlacedCountMake(+groups: +List<Core.PlannedGroup>, +count: Nat, +project: Nat, +id: Nat, +acc: Nat) -> {Core.shard_placed_count(Core.make_shards(groups, count), project, id, acc) == Core.group_planned_count(groups, project, id, acc) : Nat}:
  match groups:
    case Nil{}:
      {==}
    case Core.PlannedGroup{_, _, _, _, +mutants} <> (+rest):
      +placedCount = Core.placed_mutant_count(Core.place_mutants(mutants), project, id, acc)
      +depCount = Core.mutant_dep_count(mutants, project, id, acc)
      +step = Equal.cong(Nat, Nat, x => Core.shard_placed_count(Core.make_shards(rest, count), project, id, x), placedCount, depCount, placedMutantsCount(mutants, project, id, acc))
      +tail = shardPlacedCountMake(rest, count, project, id, depCount)
      Equal.trans(Nat,
        Core.shard_placed_count(Core.make_shards(Core.PlannedGroup{0n, 0n, 0n, False{}, mutants} <> rest, count), project, id, acc),
        Core.shard_placed_count(Core.make_shards(rest, count), project, id, depCount),
        Core.group_planned_count(rest, project, id, depCount),
        step, tail)

def provePlanConserves(request: Core.PlanRequest, project: Nat, id: Nat) -> {Core.placed_count(Core.plan_shards(request), project, id) == Core.planned_count(request, project, id) : Nat}:
  match request:
    case Core.PlanRequest{_, _, +groups, _}:
      shardPlacedCountMake(groups, Core.plan_group_count(groups, 0n), project, id, 0n)

def mergeGapRefused(+overlap: Bool, +shards: +List<Core.PlannedShard>, +reports: +List<Core.ReportedProject>) -> {Core.merge_accepted(Core.merge_by_flags(overlap, True{}, shards, reports)) == False{} : Bool}:
  match overlap:
    case True{}:
      {==}
    case False{}:
      {==}

def proveMergeRefusesGap(shards: +List<Core.PlannedShard>, reports: +List<Core.ReportedProject>, shard: Nat, project: Nat, id: Nat, gapTrue: {Core.has_gap(shards, reports) == True{} : Bool}) -> {Core.merge_accepted(Core.merge_reports(shards, reports)) == False{} : Bool}:
  +sh = shards
  +rp = reports
  %Equal.sym(Bool, Core.has_gap(sh, rp), True{}, gapTrue) : {Core.merge_accepted(Core.merge_by_flags(Core.has_overlap(sh, rp), _, sh, rp)) == False{} : Bool}
  mergeGapRefused(Core.has_overlap(sh, rp), sh, rp)

def proveMergeRefusesOverlap(shards: +List<Core.PlannedShard>, reports: +List<Core.ReportedProject>, project: Nat, id: Nat, overlapTrue: {Core.has_overlap(shards, reports) == True{} : Bool}) -> {Core.merge_accepted(Core.merge_reports(shards, reports)) == False{} : Bool}:
  +sh = shards
  +rp = reports
  %Equal.sym(Bool, Core.has_overlap(sh, rp), True{}, overlapTrue) : {Core.merge_accepted(Core.merge_by_flags(_, Core.has_gap(sh, rp), sh, rp)) == False{} : Bool}
  {==}
