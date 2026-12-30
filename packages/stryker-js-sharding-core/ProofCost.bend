import Base
import ./Core.bend as Core
import ./ProofMutant.bend as P

def hasCostKey(+keys: +List<Core.MutantEntry>, +query: Nat) -> Bool:
  match keys:
    case Nil{}:
      False{}
    case Core.MutantEntry{+file, _, _} <> (+rest):
      Bool.or(Nat.is_eq(file, query), hasCostKey(rest, query))

def hasCostEntry(+entries: +List<Core.CostEntry>, +query: Nat) -> Bool:
  match entries:
    case Nil{}:
      False{}
    case Core.CostEntry{+mutant, _, _} <> (+rest):
      Bool.or(Nat.is_eq(mutant, query), hasCostEntry(rest, query))

def hasCostMeasured(+entries: +List<Core.CostEntry>, +query: Nat) -> Bool:
  match entries:
    case Nil{}:
      False{}
    case Core.CostEntry{+mutant, +measured, _} <> (+rest):
      Bool.or(Bool.and(Nat.is_eq(mutant, query), measured), hasCostMeasured(rest, query))

def orComm(+a: Bool, +b: Bool) -> {Bool.or(a, b) == Bool.or(b, a) : Bool}:
  match a b:
    case True{} True{}:
      {==}
    case True{} False{}:
      {==}
    case False{} True{}:
      {==}
    case False{} False{}:
      {==}

def orAssoc(+a: Bool, +b: Bool, +c: Bool) -> {Bool.or(Bool.or(a, b), c) == Bool.or(a, Bool.or(b, c)) : Bool}:
  match a b c:
    case True{} True{} True{}:
      {==}
    case True{} True{} False{}:
      {==}
    case True{} False{} True{}:
      {==}
    case True{} False{} False{}:
      {==}
    case False{} True{} True{}:
      {==}
    case False{} True{} False{}:
      {==}
    case False{} False{} True{}:
      {==}
    case False{} False{} False{}:
      {==}

def orSelf(+a: Bool, +b: Bool) -> {Bool.or(a, Bool.or(a, b)) == Bool.or(a, b) : Bool}:
  match a b:
    case True{} True{}:
      {==}
    case True{} False{}:
      {==}
    case False{} True{}:
      {==}
    case False{} False{}:
      {==}

def positiveOrRest(+cond: Bool, +tail: Nat, +restHas: Bool, +guard: {Nat.is_gt(Core.mutant_count_add(cond, tail), 0n) == True{} : Bool}, ih: {Nat.is_gt(tail, 0n) == True{} : Bool} -> {restHas == True{} : Bool}) -> {Bool.or(cond, restHas) == True{} : Bool}:
  match cond:
    case True{}:
      {==}
    case False{}:
      ih(guard)

def measuredPositiveHasMeasured(+entries: +List<Core.CostEntry>, +query: Nat, +guard: {Nat.is_gt(Core.cost_measured_count(entries, query), 0n) == True{} : Bool}) -> {hasCostMeasured(entries, query) == True{} : Bool}:
  match entries:
    case Nil{}:
      Empty.absurd({False{} == True{} : Bool}, P.noFalseTrue(guard))
    case Core.CostEntry{+mutant, +measured, _} <> (+rest):
      +cond = Bool.and(Nat.is_eq(mutant, query), measured)
      positiveOrRest(cond, Core.cost_measured_count(rest, query), hasCostMeasured(rest, query), guard, nextGuard => measuredPositiveHasMeasured(rest, query, nextGuard))

def measuredEntryPresenceStep(+condEntry: Bool, +measured: Bool, +restMeasured: Bool, +restEntry: Bool, +guard: {Bool.or(Bool.and(condEntry, measured), restMeasured) == True{} : Bool}, ih: {restMeasured == True{} : Bool} -> {restEntry == True{} : Bool}) -> {Bool.or(condEntry, restEntry) == True{} : Bool}:
  match condEntry:
    case True{}:
      {==}
    case False{}:
      ih(guard)

def hasMeasuredImpliesEntry(+entries: +List<Core.CostEntry>, +query: Nat, +hMeasured: {hasCostMeasured(entries, query) == True{} : Bool}) -> {hasCostEntry(entries, query) == True{} : Bool}:
  match entries:
    case Nil{}:
      Empty.absurd({False{} == True{} : Bool}, P.noFalseTrue(hMeasured))
    case Core.CostEntry{+mutant, +measured, _} <> (+rest):
      measuredEntryPresenceStep(Nat.is_eq(mutant, query), measured, hasCostMeasured(rest, query), hasCostEntry(rest, query), hMeasured, nextMeasured => hasMeasuredImpliesEntry(rest, query, nextMeasured))

def hasKeyEntriesEq(+entries: +List<Core.CostEntry>, +query: Nat) -> {hasCostKey(Core.cost_key_entries(entries), query) == hasCostEntry(entries, query) : Bool}:
  match entries:
    case Nil{}:
      {==}
    case Core.CostEntry{+mutant, _, _} <> (+rest):
      Equal.cong(Bool, Bool, x => Bool.or(Nat.is_eq(mutant, query), x), hasCostKey(Core.cost_key_entries(rest), query), hasCostEntry(rest, query), hasKeyEntriesEq(rest, query))

def mutantUpdatePresenceStep(+same: Bool, +file: Nat, +mutant: Nat, +value: Nat, +f: Nat, +m: Nat, +v: Nat, +rest: +List<Core.MutantEntry>, +updatedRest: +List<Core.MutantEntry>, +query: Nat, +hs: {Bool.and(Nat.is_eq(f, file), Nat.is_eq(m, mutant)) == same : Bool}, +ih: {hasCostKey(updatedRest, query) == Bool.or(Nat.is_eq(file, query), hasCostKey(rest, query)) : Bool}) -> {hasCostKey(Core.mutant_update_here(same, file, mutant, value, f, m, v, rest, updatedRest), query) == Bool.or(Nat.is_eq(file, query), Bool.or(Nat.is_eq(f, query), hasCostKey(rest, query))) : Bool}:
  match same:
    case True{}:
      +restHas = hasCostKey(rest, query)
      +fEq = P.natEqTrue(f, file, P.andTrueLeft(Nat.is_eq(f, file), Nat.is_eq(m, mutant), hs))
      +eqFQ = Equal.cong(Nat, Bool, x => Nat.is_eq(x, query), f, file, fEq)
      +congRhs = Equal.cong(Bool, Bool, z => Bool.or(Nat.is_eq(file, query), Bool.or(z, restHas)), Nat.is_eq(f, query), Nat.is_eq(file, query), eqFQ)
      +idem = orSelf(Nat.is_eq(file, query), restHas)
      Equal.sym(Bool,
        Bool.or(Nat.is_eq(file, query), Bool.or(Nat.is_eq(f, query), restHas)),
        Bool.or(Nat.is_eq(file, query), restHas),
        Equal.trans(Bool,
          Bool.or(Nat.is_eq(file, query), Bool.or(Nat.is_eq(f, query), restHas)),
          Bool.or(Nat.is_eq(file, query), Bool.or(Nat.is_eq(file, query), restHas)),
          Bool.or(Nat.is_eq(file, query), restHas),
          congRhs,
          idem))
    case False{}:
      +restHas = hasCostKey(rest, query)
      +headPres = Equal.cong(Bool, Bool, z => Bool.or(Nat.is_eq(f, query), z), hasCostKey(updatedRest, query), Bool.or(Nat.is_eq(file, query), restHas), ih)
      +comm = orComm(Nat.is_eq(f, query), Bool.or(Nat.is_eq(file, query), restHas))
      +assoc = orAssoc(Nat.is_eq(file, query), restHas, Nat.is_eq(f, query))
      +inner = Equal.cong(Bool, Bool, z => Bool.or(Nat.is_eq(file, query), z), Bool.or(restHas, Nat.is_eq(f, query)), Bool.or(Nat.is_eq(f, query), restHas), orComm(restHas, Nat.is_eq(f, query)))
      # target: or(eqFile, or(eqF, restHas)); build or(eqF, or(eqFile, restHas)) == target
      +cross = Equal.trans(Bool,
        Bool.or(Nat.is_eq(f, query), Bool.or(Nat.is_eq(file, query), restHas)),
        Bool.or(Nat.is_eq(file, query), Bool.or(restHas, Nat.is_eq(f, query))),
        Bool.or(Nat.is_eq(file, query), Bool.or(Nat.is_eq(f, query), restHas)),
        Equal.trans(Bool,
          Bool.or(Nat.is_eq(f, query), Bool.or(Nat.is_eq(file, query), restHas)),
          Bool.or(Bool.or(Nat.is_eq(file, query), restHas), Nat.is_eq(f, query)),
          Bool.or(Nat.is_eq(file, query), Bool.or(restHas, Nat.is_eq(f, query))),
          comm,
          assoc),
        inner)
      Equal.trans(Bool,
        hasCostKey(Core.mutant_update_here(False{}, file, mutant, value, f, m, v, rest, updatedRest), query),
        Bool.or(Nat.is_eq(f, query), Bool.or(Nat.is_eq(file, query), restHas)),
        Bool.or(Nat.is_eq(file, query), Bool.or(Nat.is_eq(f, query), restHas)),
        headPres,
        cross)

def mutantUpdatePresence(+acc: +List<Core.MutantEntry>, +file: Nat, +mutant: Nat, +value: Nat, +query: Nat) -> {hasCostKey(Core.mutant_update(acc, file, mutant, value), query) == Bool.or(Nat.is_eq(file, query), hasCostKey(acc, query)) : Bool}:
  match acc:
    case Nil{}:
      {==}
    case Core.MutantEntry{+f, +m, +v} <> (+rest):
      +updatedRest = Core.mutant_update(rest, file, mutant, value)
      mutantUpdatePresenceStep(Bool.and(Nat.is_eq(f, file), Nat.is_eq(m, mutant)), file, mutant, value, f, m, v, rest, updatedRest, query, {==}, mutantUpdatePresence(rest, file, mutant, value, query))

def unionMutantsLoopPresence(+entries: +List<Core.MutantEntry>, +acc: +List<Core.MutantEntry>, +query: Nat) -> {hasCostKey(Core.union_mutants_loop(entries, acc), query) == Bool.or(hasCostKey(entries, query), hasCostKey(acc, query)) : Bool}:
  match entries:
    case Nil{}:
      {==}
    case Core.MutantEntry{+file, +mutant, +value} <> (+rest):
      +updatedAcc = Core.mutant_update(acc, file, mutant, value)
      +ih = unionMutantsLoopPresence(rest, updatedAcc, query)
      +pres = mutantUpdatePresence(acc, file, mutant, value, query)
      +restHas = hasCostKey(rest, query)
      +accHas = hasCostKey(acc, query)
      +eqFQ = Nat.is_eq(file, query)
      +step1 = Equal.cong(Bool, Bool, z => Bool.or(restHas, z), hasCostKey(updatedAcc, query), Bool.or(eqFQ, accHas), pres)
      +step2 = orComm(restHas, Bool.or(eqFQ, accHas))
      +step3 = orAssoc(eqFQ, accHas, restHas)
      +step4 = Equal.cong(Bool, Bool, z => Bool.or(eqFQ, z), Bool.or(accHas, restHas), Bool.or(restHas, accHas), orComm(accHas, restHas))
      +step5 = Equal.sym(Bool, Bool.or(Bool.or(eqFQ, restHas), accHas), Bool.or(eqFQ, Bool.or(restHas, accHas)), orAssoc(eqFQ, restHas, accHas))
      +c1 = Equal.trans(Bool,
        Bool.or(restHas, hasCostKey(updatedAcc, query)),
        Bool.or(restHas, Bool.or(eqFQ, accHas)),
        Bool.or(Bool.or(eqFQ, accHas), restHas),
        step1, step2)
      +c2 = Equal.trans(Bool,
        Bool.or(restHas, hasCostKey(updatedAcc, query)),
        Bool.or(Bool.or(eqFQ, accHas), restHas),
        Bool.or(eqFQ, Bool.or(accHas, restHas)),
        c1, step3)
      +c3 = Equal.trans(Bool,
        Bool.or(restHas, hasCostKey(updatedAcc, query)),
        Bool.or(eqFQ, Bool.or(accHas, restHas)),
        Bool.or(eqFQ, Bool.or(restHas, accHas)),
        c2, step4)
      +c4 = Equal.trans(Bool,
        Bool.or(restHas, hasCostKey(updatedAcc, query)),
        Bool.or(eqFQ, Bool.or(restHas, accHas)),
        Bool.or(Bool.or(eqFQ, restHas), accHas),
        c3, step5)
      Equal.trans(Bool,
        hasCostKey(Core.union_mutants_loop(Core.MutantEntry{file, mutant, value} <> rest, acc), query),
        Bool.or(restHas, hasCostKey(updatedAcc, query)),
        Bool.or(Bool.or(eqFQ, restHas), accHas),
        ih, c4)

def unionPresence(+entries: +List<Core.MutantEntry>, +query: Nat, +present: {hasCostKey(entries, query) == True{} : Bool}) -> {hasCostKey(Core.union_mutants(entries), query) == True{} : Bool}:
  +loop = unionMutantsLoopPresence(entries, Nil{}, query)
  +rhs = Equal.trans(Bool,
    Bool.or(hasCostKey(entries, query), hasCostKey(Nil{}, query)),
    Bool.or(True{}, False{}),
    True{},
    Equal.cong(Bool, Bool, x => Bool.or(x, False{}), hasCostKey(entries, query), True{}, present),
    {==})
  Equal.trans(Bool,
    hasCostKey(Core.union_mutants(entries), query),
    Bool.or(hasCostKey(entries, query), hasCostKey(Nil{}, query)),
    True{},
    loop, rhs)

def chosenCost(+entries: +List<Core.CostEntry>, +query: Nat) -> Nat:
  Core.choose_measured(Nat.is_gt(Core.cost_measured_count(entries, query), 0n), Core.first_measured_value(entries, query), Core.cost_value_of(entries, query))

def mappedValueStep(+eq: Bool, +key: Nat, +rest: +List<Core.MutantEntry>, +entries: +List<Core.CostEntry>, +query: Nat, +hEq: {Nat.is_eq(key, query) == eq : Bool}, +guard: {Bool.or(eq, hasCostKey(rest, query)) == True{} : Bool}, ih: {hasCostKey(rest, query) == True{} : Bool} -> {Core.cost_value_of(Core.union_costs_map(rest, entries), query) == chosenCost(entries, query) : Nat}) -> {Core.cost_value_of(Core.union_costs_map(Core.MutantEntry{key, 0n, 0n} <> rest, entries), query) == chosenCost(entries, query) : Nat}:
  match eq:
    case True{}:
      +tailVal = Core.cost_value_of(Core.union_costs_map(rest, entries), query)
      +keyQuery = P.natEqTrue(key, query, hEq)
      +step1 = Equal.cong(Bool, Nat, x => Core.pick_value(x, chosenCost(entries, key), tailVal), Nat.is_eq(key, query), True{}, hEq)
      +step2 = Equal.cong(Nat, Nat, x => chosenCost(entries, x), key, query, keyQuery)
      Equal.trans(Nat,
        Core.cost_value_of(Core.union_costs_map(Core.MutantEntry{key, 0n, 0n} <> rest, entries), query),
        chosenCost(entries, key),
        chosenCost(entries, query),
        step1, step2)
    case False{}:
      +tailVal = Core.cost_value_of(Core.union_costs_map(rest, entries), query)
      +step1 = Equal.cong(Bool, Nat, x => Core.pick_value(x, chosenCost(entries, key), tailVal), Nat.is_eq(key, query), False{}, hEq)
      +tail = ih(guard)
      Equal.trans(Nat,
        Core.cost_value_of(Core.union_costs_map(Core.MutantEntry{key, 0n, 0n} <> rest, entries), query),
        tailVal,
        chosenCost(entries, query),
        step1, tail)

def mappedValueGo(+keys: +List<Core.MutantEntry>, +entries: +List<Core.CostEntry>, +query: Nat, +guard: {hasCostKey(keys, query) == True{} : Bool}) -> {Core.cost_value_of(Core.union_costs_map(keys, entries), query) == chosenCost(entries, query) : Nat}:
  match keys:
    case Nil{}:
      Empty.absurd({Core.cost_value_of(Core.union_costs_map(Nil{}, entries), query) == chosenCost(entries, query) : Nat}, P.noFalseTrue(guard))
    case Core.MutantEntry{+key, +mutant, +value} <> (+rest):
      +eq = Nat.is_eq(key, query)
      mappedValueStep(eq, key, rest, entries, query, {==}, guard, tailGuard => mappedValueGo(rest, entries, query, tailGuard))

def proveUnionCostsPreservesMeasured(entries: +List<Core.CostEntry>, mutant: Nat, guard: {Nat.is_gt(Core.cost_measured_count(entries, mutant), 0n) == True{} : Bool}) -> {Core.cost_value_of(Core.union_costs(entries), mutant) == Core.first_measured_value(entries, mutant) : Nat}:
  +es = entries
  +mt = mutant
  +g = guard
  +measured = measuredPositiveHasMeasured(es, mt, g)
  +entry = hasMeasuredImpliesEntry(es, mt, measured)
  +keyEntries = Equal.trans(Bool,
    hasCostKey(Core.cost_key_entries(es), mt),
    hasCostEntry(es, mt),
    True{},
    hasKeyEntriesEq(es, mt),
    entry)
  +keys = unionPresence(Core.cost_key_entries(es), mt, keyEntries)
  +mapped = mappedValueGo(Core.union_mutants(Core.cost_key_entries(es)), es, mt, keys)
  +chosen = Equal.cong(Bool, Nat, x => Core.choose_measured(x, Core.first_measured_value(es, mt), Core.cost_value_of(es, mt)), Nat.is_gt(Core.cost_measured_count(es, mt), 0n), True{}, g)
  Equal.trans(Nat,
    Core.cost_value_of(Core.union_costs(es), mt),
    chosenCost(es, mt),
    Core.first_measured_value(es, mt),
    mapped, chosen)
