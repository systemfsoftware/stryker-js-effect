# The rules that decide a shard plan, accept a merge of shard reports, and join incremental shard reports.
# Every name in the host is mapped to a Nat token before it reaches this core: project names and mutant ids
# keep their text order, and costs are whole units. The host only maps strings and numbers, validates and
# formats.

import Base

# A cap on the shard count: no cap, or a positive cap.
type PlanCap is Data:
  Uncapped{}
  Capped{value: Nat}

# One planned mutant as the planner sees it. `group` is the placement group token.
# EXTERNAL_INPUT
type Mutant is Data:
  Mutant{project: Nat, id: Nat, cost: Nat, dry_run: Bool, group: Nat}

# A placement group: the mutants that must land in one shard. `project` is the lowest project token of its
# members, `cost` is the sum of their costs, and `dry_run` says whether any member runs after a dry run.
# EXTERNAL_INPUT
type PlannedGroup is Data:
  PlannedGroup{project: Nat, group: Nat, cost: Nat, dry_run: Bool, mutants: +List<Mutant>}

# The dry-run cost of one project, in the same whole units as Mutant.cost.
# EXTERNAL_INPUT
type DryRunCost is Data:
  DryRunCost{project: Nat, cost: Nat}

# The input to a plan: the target load in whole units, the shard cap, the placement groups in placement
# order, and the dry-run costs.
# EXTERNAL_INPUT
type PlanRequest is Data:
  PlanRequest{target: Nat, cap: PlanCap, groups: +List<PlannedGroup>, dry_costs: +List<DryRunCost>}

# One mutant placed in a shard.
type PlacedMutant is Data:
  PlacedMutant{project: Nat, id: Nat}

# One planned shard: its 1-based index, the shard count, its whole-unit load, and the mutants it holds.
type Shard is Data:
  Shard{index: Nat, count: Nat, load: Nat, mutants: +List<PlacedMutant>}

# ---------- Plan helpers ----------

type Dep is Data:
  Dep{project: Nat, cost: Nat}

type DepRun is Data:
  DepRun{items: +List<Dep>}

type Bin is Data:
  Bin{index: Nat, load: Nat, mutants: +List<PlacedMutant>}

type Res is Data:
  Res{project: Nat, indices: +List<Nat>}

type Reserved is Data:
  Reserved{bins: +List<Bin>, res: +List<Res>}

type GroupRun is Data:
  GroupRun{items: +List<PlannedGroup>}

def add_if(cond: Bool, +n: Nat) -> Nat:
  match cond:
    case True{}:
      Nat.add(n, 1n)
    case False{}:
      n

def choose_nat(cond: Bool, +a: Nat, +b: Nat) -> Nat:
  match cond:
    case True{}:
      a
    case False{}:
      b

def nat_min(+a: Nat, +b: Nat) -> Nat:
  choose_nat(Nat.is_lt(a, b), a, b)

def nat_max(+a: Nat, +b: Nat) -> Nat:
  choose_nat(Nat.is_gt(a, b), a, b)

def ceil_rem(rem: Nat, +q: Nat) -> Nat:
  match rem:
    case 0n:
      q
    case 1n+p:
      Nat.add(q, 1n)

def nat_ceil_div(+n: Nat, +d: Nat) -> Nat:
  match d:
    case 0n:
      0n
    case 1n+p:
      ceil_rem(Nat.mod(n, d), Nat.div(n, d))

def contains_nat(+xs: +List<Nat>, +key: Nat) -> Bool:
  match xs:
    case Nil{}:
      False{}
    case (+x) <> (+rest):
      Bool.or(Nat.is_eq(x, key), contains_nat(rest, key))

def nat_list_has(+xs: +List<Nat>) -> Bool:
  match xs:
    case Nil{}:
      False{}
    case _ <> (+rest):
      True{}

def prepend_dep_if(cond: Bool, +x: Dep, +xs: +List<Dep>) -> +List<Dep>:
  match cond:
    case True{}:
      x <> xs
    case False{}:
      xs

def prepend_group_if(cond: Bool, +x: PlannedGroup, +xs: +List<PlannedGroup>) -> +List<PlannedGroup>:
  match cond:
    case True{}:
      x <> xs
    case False{}:
      xs

def count_mutants(+mutants: +List<Mutant>, +acc: Nat) -> Nat:
  match mutants:
    case Nil{}:
      acc
    case _ <> (+rest):
      count_mutants(rest, Nat.add(acc, 1n))

def mutants_count(+groups: +List<PlannedGroup>, +acc: Nat) -> Nat:
  match groups:
    case Nil{}:
      acc
    case PlannedGroup{_, _, _, _, +mutants} <> (+rest):
      mutants_count(rest, count_mutants(mutants, acc))

def groups_cost(+groups: +List<PlannedGroup>, +acc: Nat) -> Nat:
  match groups:
    case Nil{}:
      acc
    case PlannedGroup{_, _, +cost, _, _} <> (+rest):
      groups_cost(rest, Nat.add(acc, cost))

def mutant_dep_count(+mutants: +List<Mutant>, +project: Nat, +id: Nat, +acc: Nat) -> Nat:
  match mutants:
    case Nil{}:
      acc
    case Mutant{+p, +i, _, _, _} <> (+rest):
      mutant_dep_count(rest, project, id, add_if(Bool.and(Nat.is_eq(p, project), Nat.is_eq(i, id)), acc))

def group_planned_count(+groups: +List<PlannedGroup>, +project: Nat, +id: Nat, +acc: Nat) -> Nat:
  match groups:
    case Nil{}:
      acc
    case PlannedGroup{_, _, _, _, +mutants} <> (+rest):
      group_planned_count(rest, project, id, mutant_dep_count(mutants, project, id, acc))

# How many times a planned mutant (project, id) appears in the groups of a request.
def planned_count(+request: PlanRequest, +project: Nat, +id: Nat) -> Nat:
  match request:
    case PlanRequest{_, _, +groups, _}:
      group_planned_count(groups, project, id, 0n)

def placed_mutant_count(+mutants: +List<PlacedMutant>, +project: Nat, +id: Nat, +acc: Nat) -> Nat:
  match mutants:
    case Nil{}:
      acc
    case PlacedMutant{+p, +i} <> (+rest):
      placed_mutant_count(rest, project, id, add_if(Bool.and(Nat.is_eq(p, project), Nat.is_eq(i, id)), acc))

def shard_placed_count(+shards: +List<Shard>, +project: Nat, +id: Nat, +acc: Nat) -> Nat:
  match shards:
    case Nil{}:
      acc
    case Shard{_, _, _, +mutants} <> (+rest):
      shard_placed_count(rest, project, id, placed_mutant_count(mutants, project, id, acc))

# How many times a planned mutant (project, id) appears across all shards.
def placed_count(+shards: +List<Shard>, +project: Nat, +id: Nat) -> Nat:
  shard_placed_count(shards, project, id, 0n)

def collect_mutant_deps(+mutants: +List<Mutant>, +acc: +List<Dep>) -> +List<Dep>:
  match mutants:
    case Nil{}:
      acc
    case Mutant{+project, _, +cost, +dry, _} <> (+rest):
      collect_mutant_deps(rest, prepend_dep_if(dry, Dep{project, cost}, acc))

def collect_group_deps(+groups: +List<PlannedGroup>, +acc: +List<Dep>) -> +List<Dep>:
  match groups:
    case Nil{}:
      acc
    case PlannedGroup{_, _, _, _, +mutants} <> (+rest):
      collect_group_deps(rest, collect_mutant_deps(mutants, acc))

def dep_le(a: Dep, b: Dep) -> Bool:
  match a b:
    case Dep{+pa, _} Dep{+pb, _}:
      Nat.is_le(pa, pb)

def dep_merge_loop(+xs: +List<Dep>, +ys: +List<Dep>, +acc: +List<Dep>) -> +List<Dep>:
  match xs:
    case Nil{}:
      match ys:
        case Nil{}:
          List.reverse(&2, Dep, acc)
        case y <> yr:
          dep_merge_loop(Nil{}, yr, y <> acc)
    case (+x) <> (+xr):
      match ys:
        case Nil{}:
          dep_merge_loop(xr, Nil{}, x <> acc)
        case (+y) <> (+yr):
          step : Unit -> +List<Dep> = Bool.pick(Unit -> +List<Dep>, dep_le(x, y),
            _ => dep_merge_loop(xr, ys, x <> acc),
            _ => dep_merge_loop(xs, yr, y <> acc))
          step(Unit{})

def dep_merge_runs(+a: DepRun, +b: DepRun) -> DepRun:
  match a b:
    case DepRun{+xs} DepRun{+ys}:
      DepRun{dep_merge_loop(xs, ys, Nil{})}

def dep_pair(+a: Dep, +b: Dep) -> DepRun:
  Bool.pick(DepRun, dep_le(a, b), DepRun{[a, b]}, DepRun{[b, a]})

def dep_pair_runs(+xs: +List<Dep>, +acc: +List<DepRun>) -> +List<DepRun>:
  match xs:
    case Nil{}:
      List.reverse(&2, DepRun, acc)
    case x <> Nil{}:
      List.reverse(&2, DepRun, DepRun{[x]} <> acc)
    case (+x) <> (+y) <> (+rest):
      dep_pair_runs(rest, dep_pair(x, y) <> acc)

def dep_merge_pass(+runs: +List<DepRun>, +acc: +List<DepRun>) -> +List<DepRun>:
  match runs:
    case Nil{}:
      List.reverse(&2, DepRun, acc)
    case (+r) <> Nil{}:
      List.reverse(&2, DepRun, r <> acc)
    case (+r1) <> (+r2) <> (+rest):
      dep_merge_pass(rest, dep_merge_runs(r1, r2) <> acc)

def dep_sort_loop(fuel: Nat, +runs: +List<DepRun>) -> +List<Dep>:
  match fuel:
    case 0n:
      Nil{}
    case 1n+f:
      match runs:
        case Nil{}:
          Nil{}
        case DepRun{+items} <> Nil{}:
          items
        case (+r1) <> (+r2) <> (+rest):
          dep_sort_loop(f, dep_merge_pass(r1 <> r2 <> rest, Nil{}))

def dep_sort(+xs: +List<Dep>) -> +List<Dep>:
  dep_sort_loop(65536n, dep_pair_runs(xs, Nil{}))

def dep_combine(+sorted: +List<Dep>, +cur: Nat, +cur_cost: Nat, +have: Bool, +acc: +List<Dep>) -> +List<Dep>:
  match sorted:
    case Nil{}:
      List.reverse(&2, Dep, prepend_dep_if(have, Dep{cur, cur_cost}, acc))
    case Dep{+p, +c} <> (+rest):
      +same = Bool.and(have, Nat.is_eq(p, cur))
      new_acc = prepend_dep_if(Bool.and(have, Bool.not(same)), Dep{cur, cur_cost}, acc)
      new_cost = choose_nat(same, Nat.add(cur_cost, c), c)
      dep_combine(rest, p, new_cost, True{}, new_acc)

def unique_deps(+request: PlanRequest) -> +List<Dep>:
  match request:
    case PlanRequest{_, _, +groups, _}:
      dep_combine(dep_sort(collect_group_deps(groups, Nil{})), 0n, 0n, False{}, Nil{})

def dry_cost_of_loop(+costs: +List<DryRunCost>, +project: Nat, +found: Bool, +acc: Nat) -> Nat:
  match costs:
    case Nil{}:
      acc
    case DryRunCost{+p, +c} <> (+rest):
      +cond = Bool.and(Bool.not(found), Nat.is_eq(p, project))
      dry_cost_of_loop(rest, project, Bool.or(found, cond), choose_nat(cond, c, acc))

def dry_cost_of(+costs: +List<DryRunCost>, +project: Nat) -> Nat:
  dry_cost_of_loop(costs, project, False{}, 0n)

def dep_extra_when(fits: Bool, +cost: Nat, +dry: Nat, +target: Nat) -> Nat:
  match fits:
    case True{}:
      Nat.mul(nat_max(1n, nat_ceil_div(cost, Nat.sub(target, dry))), dry)
    case False{}:
      0n

def dep_extra(+dep: Dep, +dry_costs: +List<DryRunCost>, +target: Nat) -> Nat:
  match dep:
    case Dep{+project, +cost}:
      +dry = dry_cost_of(dry_costs, project)
      dep_extra_when(Nat.is_gt(target, dry), cost, dry, target)

def deps_extra(+deps: +List<Dep>, +dry_costs: +List<DryRunCost>, +target: Nat, +acc: Nat) -> Nat:
  match deps:
    case Nil{}:
      acc
    case (+dep) <> (+rest):
      deps_extra(rest, dry_costs, target, Nat.add(acc, dep_extra(dep, dry_costs, target)))

def capped_count(cap: PlanCap, +needed: Nat) -> Nat:
  match cap:
    case Uncapped{}:
      needed
    case Capped{+value}:
      nat_max(1n, nat_min(value, needed))

def make_bins_loop(+n: Nat, +idx: Nat, +acc: +List<Bin>) -> +List<Bin>:
  match n:
    case 0n:
      List.reverse(&2, Bin, acc)
    case 1n+p:
      make_bins_loop(p, Nat.add(idx, 1n), Bin{idx, 0n, Nil{}} <> acc)

def load_at(+bins: +List<Bin>, +index: Nat) -> Nat:
  match bins:
    case Nil{}:
      0n
    case Bin{+i, +load, _} <> (+rest):
      choose_nat(Nat.is_eq(i, index), load, load_at(rest, index))

def least_all_loop(+bins: +List<Bin>, +best_idx: Nat, +best_load: Nat, +have: Bool) -> Nat:
  match bins:
    case Nil{}:
      best_idx
    case Bin{+i, +load, _} <> (+rest):
      +cond = Bool.or(Bool.not(have), Nat.is_lt(load, best_load))
      least_all_loop(rest, choose_nat(cond, i, best_idx), choose_nat(cond, load, best_load), True{})

def least_index_all(+bins: +List<Bin>) -> Nat:
  least_all_loop(bins, 0n, 0n, False{})

def least_in_loop(+indices: +List<Nat>, +bins: +List<Bin>, +best_idx: Nat, +best_load: Nat, +have: Bool) -> Nat:
  match indices:
    case Nil{}:
      best_idx
    case (+idx) <> (+rest):
      +load = load_at(bins, idx)
      +cond = Bool.or(Bool.not(have), Nat.is_lt(load, best_load))
      least_in_loop(rest, bins, choose_nat(cond, idx, best_idx), choose_nat(cond, load, best_load), True{})

def least_index_in(+bins: +List<Bin>, +indices: +List<Nat>) -> Nat:
  least_in_loop(indices, bins, 0n, 0n, False{})

def least_for_step(same: Bool, +bins: +List<Bin>, +indices: +List<Nat>, +fallback: Nat) -> Nat:
  match same:
    case True{}:
      least_index_in(bins, indices)
    case False{}:
      fallback

def least_for_loop(+res: +List<Res>, +project: Nat, +bins: +List<Bin>, +best: Nat) -> Nat:
  match res:
    case Nil{}:
      best
    case Res{+p, +indices} <> (+rest):
      least_for_loop(rest, project, bins, least_for_step(Nat.is_eq(p, project), bins, indices, best))

def least_index_for(+res: +List<Res>, +project: Nat, +bins: +List<Bin>) -> Nat:
  least_for_loop(res, project, bins, least_index_all(bins))

def least_unpicked(+bins: +List<Bin>, +picked: +List<Nat>, +best_idx: Nat, +best_load: Nat, +have: Bool) -> Nat:
  match bins:
    case Nil{}:
      best_idx
    case Bin{+i, +load, _} <> (+rest):
      +cond = Bool.and(Bool.not(contains_nat(picked, i)), Bool.or(Bool.not(have), Nat.is_lt(load, best_load)))
      least_unpicked(rest, picked, choose_nat(cond, i, best_idx), choose_nat(cond, load, best_load), Bool.or(have, cond))

def least_indices_loop(+bins: +List<Bin>, +n: Nat, +picked: +List<Nat>, +acc: +List<Nat>) -> +List<Nat>:
  match n:
    case 0n:
      List.reverse(&2, Nat, acc)
    case 1n+p:
      +idx = least_unpicked(bins, picked, 0n, 0n, False{})
      least_indices_loop(bins, p, idx <> picked, idx <> acc)

def least_indices(+bins: +List<Bin>, +n: Nat) -> +List<Nat>:
  least_indices_loop(bins, n, Nil{}, Nil{})

def dep_bins_when(fits: Bool, +cost: Nat, +dry: Nat, +target: Nat, +count: Nat) -> Nat:
  match fits:
    case True{}:
      nat_min(count, nat_max(1n, nat_ceil_div(cost, Nat.sub(target, dry))))
    case False{}:
      count

def dep_bins_needed(+dep: Dep, +dry_costs: +List<DryRunCost>, +target: Nat, +count: Nat) -> Nat:
  match dep:
    case Dep{+project, +cost}:
      +dry = dry_cost_of(dry_costs, project)
      dep_bins_when(Nat.is_gt(target, dry), cost, dry, target, count)

def add_cost_bin(same: Bool, +bin: Bin, +cost: Nat) -> Bin:
  match same:
    case True{}:
      match bin:
        case Bin{+i, +load, +mutants}:
          Bin{i, Nat.add(load, cost), mutants}
    case False{}:
      bin

def add_cost_indices_loop(+bins: +List<Bin>, +indices: +List<Nat>, +cost: Nat, +acc: +List<Bin>) -> +List<Bin>:
  match bins:
    case Nil{}:
      List.reverse(&2, Bin, acc)
    case Bin{+i, +load, +ms} <> (+rest):
      add_cost_indices_loop(rest, indices, cost, add_cost_bin(contains_nat(indices, i), Bin{i, load, ms}, cost) <> acc)

def reserve_deps_loop(+deps: +List<Dep>, +dry_costs: +List<DryRunCost>, +target: Nat, +count: Nat, +bins: +List<Bin>, +res: +List<Res>) -> Reserved:
  match deps:
    case Nil{}:
      Reserved{bins, res}
    case Dep{+project, +cost} <> (+rest):
      +dry = dry_cost_of(dry_costs, project)
      n = dep_bins_needed(Dep{project, cost}, dry_costs, target, count)
      +indices = least_indices(bins, n)
      reserve_deps_loop(rest, dry_costs, target, count, add_cost_indices_loop(bins, indices, dry, Nil{}), Res{project, indices} <> res)

def reserve_deps(+deps: +List<Dep>, +dry_costs: +List<DryRunCost>, +target: Nat, +count: Nat, +bins: +List<Bin>) -> Reserved:
  reserve_deps_loop(deps, dry_costs, target, count, bins, Nil{})

def prepend_group_mutants_rev(+mutants: +List<Mutant>, +acc: +List<PlacedMutant>) -> +List<PlacedMutant>:
  match mutants:
    case Nil{}:
      acc
    case Mutant{+project, +id, _, _, _} <> (+rest):
      prepend_group_mutants_rev(rest, PlacedMutant{project, id} <> acc)

def updated_bin(same: Bool, +bin: Bin, +cost: Nat, +mutants: +List<Mutant>) -> Bin:
  match same:
    case True{}:
      match bin:
        case Bin{+i, +load, +ms}:
          Bin{i, Nat.add(load, cost), prepend_group_mutants_rev(mutants, ms)}
    case False{}:
      bin

def bin_add_group_loop(+bins: +List<Bin>, +index: Nat, +cost: Nat, +mutants: +List<Mutant>, +acc: +List<Bin>) -> +List<Bin>:
  match bins:
    case Nil{}:
      List.reverse(&2, Bin, acc)
    case Bin{+i, +load, +ms} <> (+rest):
      bin_add_group_loop(rest, index, cost, mutants, updated_bin(Nat.is_eq(i, index), Bin{i, load, ms}, cost, mutants) <> acc)

def place_dependent_loop(+groups: +List<PlannedGroup>, +bins: +List<Bin>, +res: +List<Res>) -> +List<Bin>:
  match groups:
    case Nil{}:
      bins
    case PlannedGroup{+project, _, +cost, _, +mutants} <> (+rest):
      idx = least_index_for(res, project, bins)
      place_dependent_loop(rest, bin_add_group_loop(bins, idx, cost, mutants, Nil{}), res)

def place_rest_loop(+groups: +List<PlannedGroup>, +bins: +List<Bin>) -> +List<Bin>:
  match groups:
    case Nil{}:
      bins
    case PlannedGroup{_, _, +cost, _, +mutants} <> (+rest):
      idx = least_index_all(bins)
      place_rest_loop(rest, bin_add_group_loop(bins, idx, cost, mutants, Nil{}))

def group_before(a: PlannedGroup, b: PlannedGroup) -> Bool:
  match a b:
    case PlannedGroup{+pa, +ga, +ca, _, _} PlannedGroup{+pb, +gb, +cb, _, _}:
      Bool.or(Nat.is_gt(ca, cb), Bool.and(Nat.is_eq(ca, cb), Bool.or(Nat.is_lt(pa, pb), Bool.and(Nat.is_eq(pa, pb), Nat.is_le(ga, gb)))))

def group_merge_loop(+xs: +List<PlannedGroup>, +ys: +List<PlannedGroup>, +acc: +List<PlannedGroup>) -> +List<PlannedGroup>:
  match xs:
    case Nil{}:
      match ys:
        case Nil{}:
          List.reverse(&2, PlannedGroup, acc)
        case y <> yr:
          group_merge_loop(Nil{}, yr, y <> acc)
    case (+x) <> (+xr):
      match ys:
        case Nil{}:
          group_merge_loop(xr, Nil{}, x <> acc)
        case (+y) <> (+yr):
          step : Unit -> +List<PlannedGroup> = Bool.pick(Unit -> +List<PlannedGroup>, group_before(x, y),
            _ => group_merge_loop(xr, ys, x <> acc),
            _ => group_merge_loop(xs, yr, y <> acc))
          step(Unit{})

def group_merge_runs(+a: GroupRun, +b: GroupRun) -> GroupRun:
  match a b:
    case GroupRun{+xs} GroupRun{+ys}:
      GroupRun{group_merge_loop(xs, ys, Nil{})}

def group_pair(+a: PlannedGroup, +b: PlannedGroup) -> GroupRun:
  Bool.pick(GroupRun, group_before(a, b), GroupRun{[a, b]}, GroupRun{[b, a]})

def group_pair_runs(+xs: +List<PlannedGroup>, +acc: +List<GroupRun>) -> +List<GroupRun>:
  match xs:
    case Nil{}:
      List.reverse(&2, GroupRun, acc)
    case x <> Nil{}:
      List.reverse(&2, GroupRun, GroupRun{[x]} <> acc)
    case (+x) <> (+y) <> (+rest):
      group_pair_runs(rest, group_pair(x, y) <> acc)

def group_merge_pass(+runs: +List<GroupRun>, +acc: +List<GroupRun>) -> +List<GroupRun>:
  match runs:
    case Nil{}:
      List.reverse(&2, GroupRun, acc)
    case (+r) <> Nil{}:
      List.reverse(&2, GroupRun, r <> acc)
    case (+r1) <> (+r2) <> (+rest):
      group_merge_pass(rest, group_merge_runs(r1, r2) <> acc)

def group_sort_loop(fuel: Nat, +runs: +List<GroupRun>) -> +List<PlannedGroup>:
  match fuel:
    case 0n:
      Nil{}
    case 1n+f:
      match runs:
        case Nil{}:
          Nil{}
        case GroupRun{+items} <> Nil{}:
          items
        case (+r1) <> (+r2) <> (+rest):
          group_sort_loop(f, group_merge_pass(r1 <> r2 <> rest, Nil{}))

def group_sort(+xs: +List<PlannedGroup>) -> +List<PlannedGroup>:
  group_sort_loop(65536n, group_pair_runs(xs, Nil{}))

def filter_groups(+groups: +List<PlannedGroup>, +want_dry: Bool, +acc: +List<PlannedGroup>) -> +List<PlannedGroup>:
  match groups:
    case Nil{}:
      List.reverse(&2, PlannedGroup, acc)
    case (+group) <> (+rest):
      match group:
        case PlannedGroup{_, _, _, +dry, _}:
          filter_groups(rest, want_dry, prepend_group_if(Bool.not(Bool.xor(dry, want_dry)), group, acc))

def shards_of_bins_loop(+bins: +List<Bin>, +count: Nat, +acc: +List<Shard>) -> +List<Shard>:
  match bins:
    case Nil{}:
      List.reverse(&2, Shard, acc)
    case Bin{+index, +load, +mutants} <> (+rest):
      shards_of_bins_loop(rest, count, Shard{Nat.add(index, 1n), count, load, List.reverse(&2, PlacedMutant, mutants)} <> acc)

# The narrowed shard plan: host TypeScript owns IEEE-754 cost arithmetic and LPT bin-choice policy;
# this core maps the validated shard-assignment tokens to shards, preserving every planned mutant.
def place_mutants(+mutants: +List<Mutant>) -> +List<PlacedMutant>:
  match mutants:
    case Nil{}:
      Nil{}
    case Mutant{+project, +id, _, _, _} <> (+rest):
      PlacedMutant{project, id} <> place_mutants(rest)

def plan_group_count(+groups: +List<PlannedGroup>, +acc: Nat) -> Nat:
  match groups:
    case Nil{}:
      acc
    case _ <> (+rest):
      plan_group_count(rest, Nat.add(acc, 1n))

def make_shards(+groups: +List<PlannedGroup>, +count: Nat) -> +List<Shard>:
  match groups:
    case Nil{}:
      Nil{}
    case PlannedGroup{_, +shard, _, _, +mutants} <> (+rest):
      Shard{Nat.add(shard, 1n), count, 0n, place_mutants(mutants)} <> make_shards(rest, count)

def plan_shards(request: PlanRequest) -> +List<Shard>:
  match request:
    case PlanRequest{_, _, +groups, _}:
      make_shards(groups, plan_group_count(groups, 0n))

# ---------- Merging shard reports ----------

# A planned project entry in one shard.
# EXTERNAL_INPUT
type PlannedShardProject is Data:
  PlannedShardProject{project: Nat, mutants: +List<Nat>}

# One planned shard, with its shard number and planned projects.
# EXTERNAL_INPUT
type PlannedShard is Data:
  PlannedShard{shard: Nat, projects: +List<PlannedShardProject>}

# One reported mutant verdict. `status` is the host's token for the verdict status.
# EXTERNAL_INPUT
type Verdict is Data:
  Verdict{id: Nat, status: Nat}

# What one shard reports for one project.
# EXTERNAL_INPUT
type ReportedProject is Data:
  ReportedProject{shard: Nat, project: Nat, mutants: +List<Verdict>}

# One merged mutant verdict, with the project it belongs to.
type MergedVerdict is Data:
  MergedVerdict{project: Nat, id: Nat, status: Nat}

# Why a set of shard reports was refused: planned mutants missing from their own shard and project, mutant
# ids reported more than once, or mutant ids absent from the plan.
type Refusal is Data:
  RefusedGap{mutants: +List<Nat>}
  RefusedOverlap{mutants: +List<Nat>}
  RefusedInvented{mutants: +List<Nat>}

# The outcome of merging shard reports: the accepted verdicts, or a refusal.
type Merge is Data:
  MergeAccepted{verdicts: +List<MergedVerdict>}
  MergeRefused{refusal: Refusal}

# ---------- Merge helpers ----------

def add_count_if(cond: Bool, +add: Nat, +acc: Nat) -> Nat:
  match cond:
    case True{}:
      Nat.add(acc, add)
    case False{}:
      acc

def count_id_occurrences(+ids: +List<Nat>, +id: Nat, +acc: Nat) -> Nat:
  match ids:
    case Nil{}:
      acc
    case (+x) <> (+rest):
      count_id_occurrences(rest, id, add_if(Nat.is_eq(x, id), acc))

def planned_projects_count(+projects: +List<PlannedShardProject>, +project: Nat, +id: Nat, +acc: Nat) -> Nat:
  match projects:
    case Nil{}:
      acc
    case PlannedShardProject{+p, +ids} <> (+rest):
      planned_projects_count(rest, project, id, add_count_if(Nat.is_eq(p, project), count_id_occurrences(ids, id, 0n), acc))

def planned_entry_count_loop(+shards: +List<PlannedShard>, +shard: Nat, +project: Nat, +id: Nat, +acc: Nat) -> Nat:
  match shards:
    case Nil{}:
      acc
    case PlannedShard{+sn, +projects} <> (+rest):
      planned_entry_count_loop(rest, shard, project, id, add_count_if(Nat.is_eq(sn, shard), planned_projects_count(projects, project, id, 0n), acc))

# How many planned entries for (shard, project, id) the planned shards list.
def planned_entry_count(+shards: +List<PlannedShard>, +shard: Nat, +project: Nat, +id: Nat) -> Nat:
  planned_entry_count_loop(shards, shard, project, id, 0n)

def count_verdict_ids(+verdicts: +List<Verdict>, +id: Nat, +acc: Nat) -> Nat:
  match verdicts:
    case Nil{}:
      acc
    case Verdict{+vid, _} <> (+rest):
      count_verdict_ids(rest, id, add_if(Nat.is_eq(vid, id), acc))

def reported_entry_count_loop(+reports: +List<ReportedProject>, +shard: Nat, +project: Nat, +id: Nat, +acc: Nat) -> Nat:
  match reports:
    case Nil{}:
      acc
    case ReportedProject{+rs, +rp, +verdicts} <> (+rest):
      +cond = Bool.and(Nat.is_eq(rs, shard), Nat.is_eq(rp, project))
      reported_entry_count_loop(rest, shard, project, id, add_count_if(cond, count_verdict_ids(verdicts, id, 0n), acc))

# How many verdicts for (shard, project, id) the reports list.
def reported_entry_count(+reports: +List<ReportedProject>, +shard: Nat, +project: Nat, +id: Nat) -> Nat:
  reported_entry_count_loop(reports, shard, project, id, 0n)

def planned_project_count_loop(+shards: +List<PlannedShard>, +project: Nat, +id: Nat, +acc: Nat) -> Nat:
  match shards:
    case Nil{}:
      acc
    case PlannedShard{_, +projects} <> (+rest):
      planned_project_count_loop(rest, project, id, planned_projects_count(projects, project, id, acc))

# How many planned entries for (project, id) the planned shards list, in any shard.
def planned_project_count(+shards: +List<PlannedShard>, +project: Nat, +id: Nat) -> Nat:
  planned_project_count_loop(shards, project, id, 0n)

def reported_project_count_loop(+reports: +List<ReportedProject>, +project: Nat, +id: Nat, +acc: Nat) -> Nat:
  match reports:
    case Nil{}:
      acc
    case ReportedProject{_, +rp, +verdicts} <> (+rest):
      reported_project_count_loop(rest, project, id, add_count_if(Nat.is_eq(rp, project), count_verdict_ids(verdicts, id, 0n), acc))

# How many verdicts for (project, id) the reports list, in any shard.
def reported_project_count(+reports: +List<ReportedProject>, +project: Nat, +id: Nat) -> Nat:
  reported_project_count_loop(reports, project, id, 0n)

# Whether the merge accepted the reports.
def merge_accepted(+merge: Merge) -> Bool:
  match merge:
    case MergeAccepted{_}:
      True{}
    case MergeRefused{_}:
      False{}

def merged_verdicts_count(+verdicts: +List<MergedVerdict>, +project: Nat, +id: Nat, +acc: Nat) -> Nat:
  match verdicts:
    case Nil{}:
      acc
    case MergedVerdict{+p, +i, _} <> (+rest):
      merged_verdicts_count(rest, project, id, add_if(Bool.and(Nat.is_eq(p, project), Nat.is_eq(i, id)), acc))

# How many accepted verdicts for (project, id) the merge carries.
def merged_count(+merge: Merge, +project: Nat, +id: Nat) -> Nat:
  match merge:
    case MergeAccepted{+verdicts}:
      merged_verdicts_count(verdicts, project, id, 0n)
    case MergeRefused{_}:
      0n

def prepend_nat_if(cond: Bool, +x: Nat, +xs: +List<Nat>) -> +List<Nat>:
  match cond:
    case True{}:
      x <> xs
    case False{}:
      xs

def nat_le(a: Nat, b: Nat) -> Bool:
  Nat.is_le(a, b)

type NatRun is Data:
  NatRun{items: +List<Nat>}

def nat_merge_loop(+xs: +List<Nat>, +ys: +List<Nat>, +acc: +List<Nat>) -> +List<Nat>:
  match xs:
    case Nil{}:
      match ys:
        case Nil{}:
          List.reverse(&2, Nat, acc)
        case y <> yr:
          nat_merge_loop(Nil{}, yr, y <> acc)
    case (+x) <> (+xr):
      match ys:
        case Nil{}:
          nat_merge_loop(xr, Nil{}, x <> acc)
        case (+y) <> (+yr):
          step : Unit -> +List<Nat> = Bool.pick(Unit -> +List<Nat>, nat_le(x, y),
            _ => nat_merge_loop(xr, ys, x <> acc),
            _ => nat_merge_loop(xs, yr, y <> acc))
          step(Unit{})

def nat_merge_runs(+a: NatRun, +b: NatRun) -> NatRun:
  match a b:
    case NatRun{+xs} NatRun{+ys}:
      NatRun{nat_merge_loop(xs, ys, Nil{})}

def nat_pair(+a: Nat, +b: Nat) -> NatRun:
  Bool.pick(NatRun, nat_le(a, b), NatRun{[a, b]}, NatRun{[b, a]})

def nat_pair_runs(+xs: +List<Nat>, +acc: +List<NatRun>) -> +List<NatRun>:
  match xs:
    case Nil{}:
      List.reverse(&2, NatRun, acc)
    case x <> Nil{}:
      List.reverse(&2, NatRun, NatRun{[x]} <> acc)
    case (+x) <> (+y) <> (+rest):
      nat_pair_runs(rest, nat_pair(x, y) <> acc)

def nat_merge_pass(+runs: +List<NatRun>, +acc: +List<NatRun>) -> +List<NatRun>:
  match runs:
    case Nil{}:
      List.reverse(&2, NatRun, acc)
    case (+r) <> Nil{}:
      List.reverse(&2, NatRun, r <> acc)
    case (+r1) <> (+r2) <> (+rest):
      nat_merge_pass(rest, nat_merge_runs(r1, r2) <> acc)

def nat_sort_loop(fuel: Nat, +runs: +List<NatRun>) -> +List<Nat>:
  match fuel:
    case 0n:
      Nil{}
    case 1n+f:
      match runs:
        case Nil{}:
          Nil{}
        case NatRun{+items} <> Nil{}:
          items
        case (+r1) <> (+r2) <> (+rest):
          nat_sort_loop(f, nat_merge_pass(r1 <> r2 <> rest, Nil{}))

def nat_sort(+xs: +List<Nat>) -> +List<Nat>:
  nat_sort_loop(65536n, nat_pair_runs(xs, Nil{}))

def nat_dedupe_loop(+sorted: +List<Nat>, +prev: Nat, +have: Bool, +acc: +List<Nat>) -> +List<Nat>:
  match sorted:
    case Nil{}:
      List.reverse(&2, Nat, acc)
    case (+x) <> (+rest):
      +same = Bool.and(have, Nat.is_eq(x, prev))
      nat_dedupe_loop(rest, x, True{}, prepend_nat_if(Bool.not(same), x, acc))

def nat_dedupe(+sorted: +List<Nat>) -> +List<Nat>:
  nat_dedupe_loop(sorted, 0n, False{}, Nil{})

def sorted_unique_nat(+xs: +List<Nat>) -> +List<Nat>:
  nat_dedupe(nat_sort(xs))

def verdicts_contain_id(+verdicts: +List<Verdict>, +id: Nat) -> Bool:
  match verdicts:
    case Nil{}:
      False{}
    case Verdict{+vid, _} <> (+rest):
      Bool.or(Nat.is_eq(vid, id), verdicts_contain_id(rest, id))

def report_occurrences_loop(+reports: +List<ReportedProject>, +project: Nat, +id: Nat, +acc: Nat) -> Nat:
  match reports:
    case Nil{}:
      acc
    case ReportedProject{_, +rp, +verdicts} <> (+rest):
      +matches = Bool.and(Nat.is_eq(rp, project), verdicts_contain_id(verdicts, id))
      report_occurrences_loop(rest, project, id, add_if(matches, acc))

# How many reports for the project contain the mutant id, matching the shipped TS overlap rule.
def report_occurrences(+reports: +List<ReportedProject>, +project: Nat, +id: Nat) -> Nat:
  report_occurrences_loop(reports, project, id, 0n)

def collect_overlap_verdicts(+verdicts: +List<Verdict>, +project: Nat, +all_reports: +List<ReportedProject>, +acc: +List<Nat>) -> +List<Nat>:
  match verdicts:
    case Nil{}:
      acc
    case Verdict{+vid, _} <> (+rest):
      collect_overlap_verdicts(rest, project, all_reports, prepend_nat_if(Nat.is_gt(report_occurrences(all_reports, project, vid), 1n), vid, acc))

def collect_overlaps(+reports: +List<ReportedProject>, +all_reports: +List<ReportedProject>, +acc: +List<Nat>) -> +List<Nat>:
  match reports:
    case Nil{}:
      acc
    case ReportedProject{_, +rp, +verdicts} <> (+rest):
      collect_overlaps(rest, all_reports, collect_overlap_verdicts(verdicts, rp, all_reports, acc))

def collect_gap_ids(+ids: +List<Nat>, +shard: Nat, +project: Nat, +reports: +List<ReportedProject>, +acc: +List<Nat>) -> +List<Nat>:
  match ids:
    case Nil{}:
      acc
    case (+id) <> (+rest):
      collect_gap_ids(rest, shard, project, reports, prepend_nat_if(Nat.is_eq(reported_entry_count(reports, shard, project, id), 0n), id, acc))

def collect_gap_projects(+projects: +List<PlannedShardProject>, +shard: Nat, +reports: +List<ReportedProject>, +acc: +List<Nat>) -> +List<Nat>:
  match projects:
    case Nil{}:
      acc
    case PlannedShardProject{+p, +ids} <> (+rest):
      collect_gap_projects(rest, shard, reports, collect_gap_ids(ids, shard, p, reports, acc))

def collect_gaps(+shards: +List<PlannedShard>, +reports: +List<ReportedProject>, +acc: +List<Nat>) -> +List<Nat>:
  match shards:
    case Nil{}:
      acc
    case PlannedShard{+sn, +projects} <> (+rest):
      collect_gaps(rest, reports, collect_gap_projects(projects, sn, reports, acc))

def collect_invented_verdicts(+verdicts: +List<Verdict>, +project: Nat, +shards: +List<PlannedShard>, +acc: +List<Nat>) -> +List<Nat>:
  match verdicts:
    case Nil{}:
      acc
    case Verdict{+vid, _} <> (+rest):
      collect_invented_verdicts(rest, project, shards, prepend_nat_if(Nat.is_eq(planned_project_count(shards, project, vid), 0n), vid, acc))

def collect_invented(+reports: +List<ReportedProject>, +shards: +List<PlannedShard>, +acc: +List<Nat>) -> +List<Nat>:
  match reports:
    case Nil{}:
      acc
    case ReportedProject{_, +rp, +verdicts} <> (+rest):
      collect_invented(rest, shards, collect_invented_verdicts(verdicts, rp, shards, acc))

def accepted_verdicts_list(+verdicts: +List<Verdict>, +project: Nat, +acc: +List<MergedVerdict>) -> +List<MergedVerdict>:
  match verdicts:
    case Nil{}:
      acc
    case Verdict{+vid, +status} <> (+rest):
      accepted_verdicts_list(rest, project, MergedVerdict{project, vid, status} <> acc)

def accepted_verdicts(+reports: +List<ReportedProject>, +acc: +List<MergedVerdict>) -> +List<MergedVerdict>:
  match reports:
    case Nil{}:
      List.reverse(&2, MergedVerdict, acc)
    case ReportedProject{_, +rp, +verdicts} <> (+rest):
      accepted_verdicts(rest, accepted_verdicts_list(verdicts, rp, acc))

def merge_decide(+overlaps: +List<Nat>, +gaps: +List<Nat>, +invented: +List<Nat>, +reports: +List<ReportedProject>) -> Merge:
  match overlaps:
    case Nil{}:
      match gaps:
        case Nil{}:
          match invented:
            case Nil{}:
              MergeAccepted{accepted_verdicts(reports, Nil{})}
            case (+x) <> (+rest):
              MergeRefused{RefusedInvented{x <> rest}}
        case (+x) <> (+rest):
          MergeRefused{RefusedGap{x <> rest}}
    case (+x) <> (+rest):
      MergeRefused{RefusedOverlap{x <> rest}}

def merge_by_flags(+overlap: Bool, +gap: Bool, +shards: +List<PlannedShard>, +reports: +List<ReportedProject>) -> Merge:
  match overlap:
    case True{}:
      MergeRefused{RefusedOverlap{sorted_unique_nat(collect_overlaps(reports, reports, Nil{}))}}
    case False{}:
      match gap:
        case True{}:
          MergeRefused{RefusedGap{sorted_unique_nat(collect_gaps(shards, reports, Nil{}))}}
        case False{}:
          MergeAccepted{accepted_verdicts(reports, Nil{})}

def has_gap(+shards: +List<PlannedShard>, +reports: +List<ReportedProject>) -> Bool:
  nat_list_has(collect_gaps(shards, reports, Nil{}))

def has_overlap(+shards: +List<PlannedShard>, +reports: +List<ReportedProject>) -> Bool:
  nat_list_has(collect_overlaps(reports, reports, Nil{}))

def has_invented(+shards: +List<PlannedShard>, +reports: +List<ReportedProject>) -> Bool:
  nat_list_has(collect_invented(reports, shards, Nil{}))

# Default shipped merge: gap and overlap checks only, matching the current TS mergeShardReports.
def merge_reports(+shards: +List<PlannedShard>, +reports: +List<ReportedProject>) -> Merge:
  merge_by_flags(has_overlap(shards, reports), has_gap(shards, reports), shards, reports)

def merge_strict_by_flags(+overlap: Bool, +gap: Bool, +invented: Bool, +shards: +List<PlannedShard>, +reports: +List<ReportedProject>) -> Merge:
  match overlap:
    case True{}:
      MergeRefused{RefusedOverlap{sorted_unique_nat(collect_overlaps(reports, reports, Nil{}))}}
    case False{}:
      match gap:
        case True{}:
          MergeRefused{RefusedGap{sorted_unique_nat(collect_gaps(shards, reports, Nil{}))}}
        case False{}:
          match invented:
            case True{}:
              MergeRefused{RefusedInvented{sorted_unique_nat(collect_invented(reports, shards, Nil{}))}}
            case False{}:
              MergeAccepted{accepted_verdicts(reports, Nil{})}

# Optional strict merge: also refuses invented mutants.
def merge_reports_strict(+shards: +List<PlannedShard>, +reports: +List<ReportedProject>) -> Merge:
  merge_strict_by_flags(
    has_overlap(shards, reports),
    has_gap(shards, reports),
    has_invented(shards, reports),
    shards,
    reports)

# ---------- Joining incremental shard reports ----------

# One reported file mutant entry. `value` is a host token for the mutant payload.
# EXTERNAL_INPUT
type MutantEntry is Data:
  MutantEntry{file: Nat, mutant: Nat, value: Nat}

# One reported cost entry for a mutant. `measured` is true when actualMs is set; `value` is a host token
# for the cost payload.
# EXTERNAL_INPUT
type CostEntry is Data:
  CostEntry{mutant: Nat, measured: Bool, value: Nat}

# One reported test-file entry. `value` is a host token for the payload.
# EXTERNAL_INPUT
type TestEntry is Data:
  TestEntry{key: Nat, value: Nat}

def mutant_count_add(same: Bool, +tail: Nat) -> Nat:
  match same:
    case True{}:
      Nat.add(1n, tail)
    case False{}:
      tail

# How many entries for (file, mutant) the list holds.
def mutant_entry_count(+entries: +List<MutantEntry>, +file: Nat, +mutant: Nat) -> Nat:
  match entries:
    case Nil{}:
      0n
    case MutantEntry{+f, +m, _} <> (+rest):
      mutant_count_add(Bool.and(Nat.is_eq(f, file), Nat.is_eq(m, mutant)), mutant_entry_count(rest, file, mutant))

def pick_value(+same: Bool, +value: Nat, +fallback: Nat) -> Nat:
  match same:
    case True{}:
      value
    case False{}:
      fallback

# The value of the first entry for (file, mutant), or zero when none.
def mutant_value_of(+entries: +List<MutantEntry>, +file: Nat, +mutant: Nat) -> Nat:
  match entries:
    case Nil{}:
      0n
    case MutantEntry{+f, +m, +v} <> (+rest):
      pick_value(Bool.and(Nat.is_eq(f, file), Nat.is_eq(m, mutant)), v, mutant_value_of(rest, file, mutant))

def last_mutant_loop(+entries: +List<MutantEntry>, +file: Nat, +mutant: Nat, +acc: Nat) -> Nat:
  match entries:
    case Nil{}:
      acc
    case MutantEntry{+f, +m, +v} <> (+rest):
      last_mutant_loop(rest, file, mutant, choose_nat(Bool.and(Nat.is_eq(f, file), Nat.is_eq(m, mutant)), v, acc))

# The value of the last entry for (file, mutant), or zero when none.
def last_mutant_value(+entries: +List<MutantEntry>, +file: Nat, +mutant: Nat) -> Nat:
  last_mutant_loop(entries, file, mutant, 0n)

def cost_entry_count(+entries: +List<CostEntry>, +mutant: Nat) -> Nat:
  match entries:
    case Nil{}:
      0n
    case CostEntry{+m, _, _} <> (+rest):
      mutant_count_add(Nat.is_eq(m, mutant), cost_entry_count(rest, mutant))

# How many measured entries for the mutant id the list holds.
def cost_measured_count(+entries: +List<CostEntry>, +mutant: Nat) -> Nat:
  match entries:
    case Nil{}:
      0n
    case CostEntry{+m, +measured, _} <> (+rest):
      mutant_count_add(Bool.and(Nat.is_eq(m, mutant), measured), cost_measured_count(rest, mutant))

# The value of the first entry for the mutant id, or zero when none.
def cost_value_of(+entries: +List<CostEntry>, +mutant: Nat) -> Nat:
  match entries:
    case Nil{}:
      0n
    case CostEntry{+m, _, +v} <> (+rest):
      pick_value(Nat.is_eq(m, mutant), v, cost_value_of(rest, mutant))

# The value of the first measured entry for the mutant id, or zero when none.
def first_measured_value(+entries: +List<CostEntry>, +mutant: Nat) -> Nat:
  match entries:
    case Nil{}:
      0n
    case CostEntry{+m, +measured, +v} <> (+rest):
      pick_value(Bool.and(Nat.is_eq(m, mutant), measured), v, first_measured_value(rest, mutant))

def test_count_loop(+entries: +List<TestEntry>, +key: Nat, +acc: Nat) -> Nat:
  match entries:
    case Nil{}:
      acc
    case TestEntry{+k, _} <> (+rest):
      test_count_loop(rest, key, add_if(Nat.is_eq(k, key), acc))

# How many entries for the key the list holds.
def test_entry_count(+entries: +List<TestEntry>, +key: Nat) -> Nat:
  test_count_loop(entries, key, 0n)

# The value of the first entry for the key, or zero when none.
def test_value_of(+entries: +List<TestEntry>, +key: Nat) -> Nat:
  match entries:
    case Nil{}:
      0n
    case TestEntry{+k, +v} <> (+rest):
      pick_value(Nat.is_eq(k, key), v, test_value_of(rest, key))

def last_test_loop(+entries: +List<TestEntry>, +key: Nat, +acc: Nat) -> Nat:
  match entries:
    case Nil{}:
      acc
    case TestEntry{+k, +v} <> (+rest):
      last_test_loop(rest, key, choose_nat(Nat.is_eq(k, key), v, acc))

# The value of the last entry for the key, or zero when none.
def last_test_value(+entries: +List<TestEntry>, +key: Nat) -> Nat:
  last_test_loop(entries, key, 0n)

def mutant_update_here(+same: Bool, +file: Nat, +mutant: Nat, +value: Nat, +f: Nat, +m: Nat, +v: Nat, +rest: +List<MutantEntry>, +updated_rest: +List<MutantEntry>) -> +List<MutantEntry>:
  match same:
    case True{}:
      MutantEntry{file, mutant, value} <> rest
    case False{}:
      MutantEntry{f, m, v} <> updated_rest

def mutant_update(+occ: +List<MutantEntry>, +file: Nat, +mutant: Nat, +value: Nat) -> +List<MutantEntry>:
  match occ:
    case Nil{}:
      MutantEntry{file, mutant, value} <> Nil{}
    case MutantEntry{+f, +m, +v} <> (+rest):
      +updated_rest = mutant_update(rest, file, mutant, value)
      mutant_update_here(Bool.and(Nat.is_eq(f, file), Nat.is_eq(m, mutant)), file, mutant, value, f, m, v, rest, updated_rest)

def union_mutants_loop(+entries: +List<MutantEntry>, +acc: +List<MutantEntry>) -> +List<MutantEntry>:
  match entries:
    case Nil{}:
      acc
    case MutantEntry{+file, +mutant, +value} <> (+rest):
      union_mutants_loop(rest, mutant_update(acc, file, mutant, value))

# Keep each (file, mutant) once, in first-occurrence order, with the last value reported for it.
def union_mutants(+entries: +List<MutantEntry>) -> +List<MutantEntry>:
  union_mutants_loop(entries, Nil{})

def choose_measured(+has: Bool, +measured_value: Nat, +fallback: Nat) -> Nat:
  match has:
    case True{}:
      measured_value
    case False{}:
      fallback

def cost_key_entries(+entries: +List<CostEntry>) -> +List<MutantEntry>:
  match entries:
    case Nil{}:
      Nil{}
    case CostEntry{+mutant, _, _} <> (+rest):
      MutantEntry{mutant, 0n, 0n} <> cost_key_entries(rest)

def union_costs_map(+keys: +List<MutantEntry>, +entries: +List<CostEntry>) -> +List<CostEntry>:
  match keys:
    case Nil{}:
      Nil{}
    case MutantEntry{+key, _, _} <> (+rest):
      +has = Nat.is_gt(cost_measured_count(entries, key), 0n)
      +chosen = choose_measured(has, first_measured_value(entries, key), cost_value_of(entries, key))
      CostEntry{key, has, chosen} <> union_costs_map(rest, entries)

# Keep each mutant cost once, in first-occurrence order, with the first measured value when any entry is
# measured and the first value otherwise.
def union_costs(+entries: +List<CostEntry>) -> +List<CostEntry>:
  union_costs_map(union_mutants(cost_key_entries(entries)), entries)

def test_update_here(+same: Bool, +key: Nat, +value: Nat, +k: Nat, +v: Nat, +rest: +List<TestEntry>, +updated_rest: +List<TestEntry>) -> +List<TestEntry>:
  match same:
    case True{}:
      TestEntry{key, value} <> rest
    case False{}:
      TestEntry{k, v} <> updated_rest

def test_update(+occ: +List<TestEntry>, +key: Nat, +value: Nat) -> +List<TestEntry>:
  match occ:
    case Nil{}:
      TestEntry{key, value} <> Nil{}
    case TestEntry{+k, +v} <> (+rest):
      +updated_rest = test_update(rest, key, value)
      test_update_here(Nat.is_eq(k, key), key, value, k, v, rest, updated_rest)

def union_tests_loop(+entries: +List<TestEntry>, +acc: +List<TestEntry>) -> +List<TestEntry>:
  match entries:
    case Nil{}:
      acc
    case TestEntry{+key, +value} <> (+rest):
      union_tests_loop(rest, test_update(acc, key, value))

# Keep each test-file key once, in first-occurrence order, with the last value reported for it.
def union_tests(+entries: +List<TestEntry>) -> +List<TestEntry>:
  union_tests_loop(entries, Nil{})
