import Base
import ./Core.bend as Core

def FalseType(b: Bool) -> Type:
  match b:
    case True{}:
      Empty
    case False{}:
      Unit

def noFalseTrue(e: {False{} == True{} : Bool}) -> Empty:
  %e : FalseType(_)
  Unit{}

def natEqTrue(+a: Nat, +b: Nat, +h: {Nat.is_eq(a, b) == True{} : Bool}) -> {a == b : Nat}:
  match a b:
    case 0n 0n:
      {==}
    case 0n 1n+q:
      Empty.absurd({0n == 1n+q : Nat}, noFalseTrue(h))
    case 1n+p 0n:
      Empty.absurd({1n+p == 0n : Nat}, noFalseTrue(h))
    case 1n+p 1n+q:
      Equal.cong(Nat, Nat, x => 1n+x, p, q, natEqTrue(p, q, h))

def natEqRefl(+a: Nat) -> {Nat.is_eq(a, a) == True{} : Bool}:
  match a:
    case 0n:
      {==}
    case 1n+p:
      natEqRefl(p)

def natEqTrueOfEq(+a: Nat, +b: Nat, +e: {a == b : Nat}) -> {Nat.is_eq(a, b) == True{} : Bool}:
  Equal.trans(Bool, Nat.is_eq(a, b), Nat.is_eq(b, b), True{},
    Equal.cong(Nat, Bool, x => Nat.is_eq(x, b), a, b, e),
    natEqRefl(b))

def andTrueLeft(+a: Bool, +b: Bool, +h: {Bool.and(a, b) == True{} : Bool}) -> {a == True{} : Bool}:
  match a b:
    case True{} True{}:
      {==}
    case True{} False{}:
      Empty.absurd({True{} == True{} : Bool}, noFalseTrue(h))
    case False{} True{}:
      Empty.absurd({False{} == True{} : Bool}, noFalseTrue(h))
    case False{} False{}:
      Empty.absurd({False{} == True{} : Bool}, noFalseTrue(h))

def andTrueRight(+a: Bool, +b: Bool, +h: {Bool.and(a, b) == True{} : Bool}) -> {b == True{} : Bool}:
  match a b:
    case True{} True{}:
      {==}
    case True{} False{}:
      Empty.absurd({False{} == True{} : Bool}, noFalseTrue(h))
    case False{} True{}:
      Empty.absurd({True{} == True{} : Bool}, noFalseTrue(h))
    case False{} False{}:
      Empty.absurd({False{} == True{} : Bool}, noFalseTrue(h))

def andTrueBoth(+a: Bool, +b: Bool, +ha: {a == True{} : Bool}, +hb: {b == True{} : Bool}) -> {Bool.and(a, b) == True{} : Bool}:
  Equal.trans(Bool, Bool.and(a, b), Bool.and(True{}, b), True{},
    Equal.cong(Bool, Bool, x => Bool.and(x, b), a, True{}, ha),
    Equal.trans(Bool, Bool.and(True{}, b), b, True{}, {==}, hb))

def pickSameIdem(+q: Bool, +outer: Nat, +inner: Nat, +fallback: Nat) -> {Core.pick_value(q, outer, Core.pick_value(q, inner, fallback)) == Core.pick_value(q, outer, fallback) : Nat}:
  match q:
    case True{}:
      {==}
    case False{}:
      {==}

def pickSwapMutantGo(+kq: Bool, +q: Bool, +ef: Nat, +em: Nat, +uf: Nat, +um: Nat, +qf: Nat, +qm: Nat, +v: Nat, +value: Nat, +fallback: Nat, +hs: {Bool.and(Nat.is_eq(ef, uf), Nat.is_eq(em, um)) == False{} : Bool}, +hkq: {Bool.and(Nat.is_eq(ef, qf), Nat.is_eq(em, qm)) == kq : Bool}, +hq: {Bool.and(Nat.is_eq(uf, qf), Nat.is_eq(um, qm)) == q : Bool}) -> {Core.pick_value(kq, v, Core.pick_value(q, value, fallback)) == Core.pick_value(q, value, Core.pick_value(kq, v, fallback)) : Nat}:
  match kq q:
    case True{} True{}:
      +efQf = natEqTrue(ef, qf, andTrueLeft(Nat.is_eq(ef, qf), Nat.is_eq(em, qm), hkq))
      +emQm = natEqTrue(em, qm, andTrueRight(Nat.is_eq(ef, qf), Nat.is_eq(em, qm), hkq))
      +ufQf = natEqTrue(uf, qf, andTrueLeft(Nat.is_eq(uf, qf), Nat.is_eq(um, qm), hq))
      +umQm = natEqTrue(um, qm, andTrueRight(Nat.is_eq(uf, qf), Nat.is_eq(um, qm), hq))
      +efUf = Equal.trans(Nat, ef, qf, uf, efQf, Equal.sym(Nat, uf, qf, ufQf))
      +emUm = Equal.trans(Nat, em, qm, um, emQm, Equal.sym(Nat, um, qm, umQm))
      +sameTrue = andTrueBoth(Nat.is_eq(ef, uf), Nat.is_eq(em, um), natEqTrueOfEq(ef, uf, efUf), natEqTrueOfEq(em, um, emUm))
      +clash = Equal.trans(Bool, False{}, Bool.and(Nat.is_eq(ef, uf), Nat.is_eq(em, um)), True{}, Equal.sym(Bool, Bool.and(Nat.is_eq(ef, uf), Nat.is_eq(em, um)), False{}, hs), sameTrue)
      Empty.absurd({Core.pick_value(True{}, v, Core.pick_value(True{}, value, fallback)) == Core.pick_value(True{}, value, Core.pick_value(True{}, v, fallback)) : Nat}, noFalseTrue(clash))
    case True{} False{}:
      {==}
    case False{} True{}:
      {==}
    case False{} False{}:
      {==}

def pickSwapMutant(+ef: Nat, +em: Nat, +uf: Nat, +um: Nat, +qf: Nat, +qm: Nat, +v: Nat, +value: Nat, +fallback: Nat, +hs: {Bool.and(Nat.is_eq(ef, uf), Nat.is_eq(em, um)) == False{} : Bool}) -> {Core.pick_value(Bool.and(Nat.is_eq(ef, qf), Nat.is_eq(em, qm)), v, Core.pick_value(Bool.and(Nat.is_eq(uf, qf), Nat.is_eq(um, qm)), value, fallback)) == Core.pick_value(Bool.and(Nat.is_eq(uf, qf), Nat.is_eq(um, qm)), value, Core.pick_value(Bool.and(Nat.is_eq(ef, qf), Nat.is_eq(em, qm)), v, fallback)) : Nat}:
  pickSwapMutantGo(
    Bool.and(Nat.is_eq(ef, qf), Nat.is_eq(em, qm)),
    Bool.and(Nat.is_eq(uf, qf), Nat.is_eq(um, qm)),
    ef, em, uf, um, qf, qm, v, value, fallback,
    hs, {==}, {==})

def mutantQueryEqFromEntry(+ef: Nat, +em: Nat, +uf: Nat, +um: Nat, +qf: Nat, +qm: Nat, +h: {Bool.and(Nat.is_eq(ef, uf), Nat.is_eq(em, um)) == True{} : Bool}) -> {Bool.and(Nat.is_eq(ef, qf), Nat.is_eq(em, qm)) == Bool.and(Nat.is_eq(uf, qf), Nat.is_eq(um, qm)) : Bool}:
  +efUf = natEqTrue(ef, uf, andTrueLeft(Nat.is_eq(ef, uf), Nat.is_eq(em, um), h))
  +emUm = natEqTrue(em, um, andTrueRight(Nat.is_eq(ef, uf), Nat.is_eq(em, um), h))
  +fEq = Equal.cong(Nat, Bool, x => Nat.is_eq(x, qf), ef, uf, efUf)
  +mEq = Equal.cong(Nat, Bool, x => Nat.is_eq(x, qm), em, um, emUm)
  Equal.trans(Bool,
    Bool.and(Nat.is_eq(ef, qf), Nat.is_eq(em, qm)),
    Bool.and(Nat.is_eq(uf, qf), Nat.is_eq(em, qm)),
    Bool.and(Nat.is_eq(uf, qf), Nat.is_eq(um, qm)),
    Equal.cong(Bool, Bool, x => Bool.and(x, Nat.is_eq(em, qm)), Nat.is_eq(ef, qf), Nat.is_eq(uf, qf), fEq),
    Equal.cong(Bool, Bool, x => Bool.and(Nat.is_eq(uf, qf), x), Nat.is_eq(em, qm), Nat.is_eq(um, qm), mEq))

def mutantUpdateValueStep(+same: Bool, +ef: Nat, +em: Nat, +v: Nat, +rest: +List<Core.MutantEntry>, +uf: Nat, +um: Nat, +value: Nat, +qf: Nat, +qm: Nat, +hs: {Bool.and(Nat.is_eq(ef, uf), Nat.is_eq(em, um)) == same : Bool}, +ih: {Core.mutant_value_of(Core.mutant_update(rest, uf, um, value), qf, qm) == Core.pick_value(Bool.and(Nat.is_eq(uf, qf), Nat.is_eq(um, qm)), value, Core.mutant_value_of(rest, qf, qm)) : Nat}) -> {Core.mutant_value_of(Core.mutant_update_here(same, uf, um, value, ef, em, v, rest, Core.mutant_update(rest, uf, um, value)), qf, qm) == Core.pick_value(Bool.and(Nat.is_eq(uf, qf), Nat.is_eq(um, qm)), value, Core.pick_value(Bool.and(Nat.is_eq(ef, qf), Nat.is_eq(em, qm)), v, Core.mutant_value_of(rest, qf, qm))) : Nat}:
  match same:
    case True{}:
      +cmpEq = mutantQueryEqFromEntry(ef, em, uf, um, qf, qm, hs)
      +kqEntry = Bool.and(Nat.is_eq(ef, qf), Nat.is_eq(em, qm))
      +q = Bool.and(Nat.is_eq(uf, qf), Nat.is_eq(um, qm))
      +fallback = Core.mutant_value_of(rest, qf, qm)
      +innerEq = Equal.cong(Bool, Nat, x => Core.pick_value(x, v, fallback), kqEntry, q, cmpEq)
      +outerEq = Equal.cong(Nat, Nat, x => Core.pick_value(q, value, x), Core.pick_value(kqEntry, v, fallback), Core.pick_value(q, v, fallback), innerEq)
      Equal.trans(Nat,
        Core.mutant_value_of(Core.mutant_update_here(True{}, uf, um, value, ef, em, v, rest, Core.mutant_update(rest, uf, um, value)), qf, qm),
        Core.pick_value(q, value, Core.pick_value(q, v, fallback)),
        Core.pick_value(q, value, Core.pick_value(kqEntry, v, fallback)),
        Equal.sym(Nat,
          Core.pick_value(q, value, Core.pick_value(q, v, fallback)),
          Core.mutant_value_of(Core.mutant_update_here(True{}, uf, um, value, ef, em, v, rest, Core.mutant_update(rest, uf, um, value)), qf, qm),
          pickSameIdem(q, value, v, fallback)),
        Equal.sym(Nat,
          Core.pick_value(q, value, Core.pick_value(kqEntry, v, fallback)),
          Core.pick_value(q, value, Core.pick_value(q, v, fallback)),
          outerEq))
    case False{}:
      Equal.trans(Nat,
        Core.mutant_value_of(Core.mutant_update_here(False{}, uf, um, value, ef, em, v, rest, Core.mutant_update(rest, uf, um, value)), qf, qm),
        Core.pick_value(Bool.and(Nat.is_eq(ef, qf), Nat.is_eq(em, qm)), v, Core.pick_value(Bool.and(Nat.is_eq(uf, qf), Nat.is_eq(um, qm)), value, Core.mutant_value_of(rest, qf, qm))),
        Core.pick_value(Bool.and(Nat.is_eq(uf, qf), Nat.is_eq(um, qm)), value, Core.pick_value(Bool.and(Nat.is_eq(ef, qf), Nat.is_eq(em, qm)), v, Core.mutant_value_of(rest, qf, qm))),
        Equal.cong(Nat, Nat, x => Core.pick_value(Bool.and(Nat.is_eq(ef, qf), Nat.is_eq(em, qm)), v, x), Core.mutant_value_of(Core.mutant_update(rest, uf, um, value), qf, qm), Core.pick_value(Bool.and(Nat.is_eq(uf, qf), Nat.is_eq(um, qm)), value, Core.mutant_value_of(rest, qf, qm)), ih),
        pickSwapMutant(ef, em, uf, um, qf, qm, v, value, Core.mutant_value_of(rest, qf, qm), hs))

def mutantUpdateValue(+occ: +List<Core.MutantEntry>, +uf: Nat, +um: Nat, +value: Nat, +qf: Nat, +qm: Nat) -> {Core.mutant_value_of(Core.mutant_update(occ, uf, um, value), qf, qm) == Core.pick_value(Bool.and(Nat.is_eq(uf, qf), Nat.is_eq(um, qm)), value, Core.mutant_value_of(occ, qf, qm)) : Nat}:
  match occ:
    case Nil{}:
      {==}
    case Core.MutantEntry{+ef, +em, +ev} <> (+rest):
      mutantUpdateValueStep(Bool.and(Nat.is_eq(ef, uf), Nat.is_eq(em, um)), ef, em, ev, rest, uf, um, value, qf, qm, {==}, mutantUpdateValue(rest, uf, um, value, qf, qm))

def pickIsChoose(+c: Bool, +a: Nat, +b: Nat) -> {Core.pick_value(c, a, b) == Core.choose_nat(c, a, b) : Nat}:
  match c:
    case True{}:
      {==}
    case False{}:
      {==}

def lastMutantFrom(+entries: +List<Core.MutantEntry>, +file: Nat, +mutant: Nat, +fallback: Nat) -> Nat:
  match entries:
    case Nil{}:
      fallback
    case Core.MutantEntry{+f, +m, +v} <> (+rest):
      lastMutantFrom(rest, file, mutant, Core.pick_value(Bool.and(Nat.is_eq(f, file), Nat.is_eq(m, mutant)), v, fallback))

def lastMutantFromIsLoop(+entries: +List<Core.MutantEntry>, +file: Nat, +mutant: Nat, +fallback: Nat) -> {Core.last_mutant_loop(entries, file, mutant, fallback) == lastMutantFrom(entries, file, mutant, fallback) : Nat}:
  match entries:
    case Nil{}:
      {==}
    case Core.MutantEntry{+f, +m, +v} <> (+rest):
      +cond = Bool.and(Nat.is_eq(f, file), Nat.is_eq(m, mutant))
      %Equal.sym(Nat, Core.pick_value(cond, v, fallback), Core.choose_nat(cond, v, fallback), pickIsChoose(cond, v, fallback)) : {Core.last_mutant_loop(rest, file, mutant, Core.choose_nat(cond, v, fallback)) == lastMutantFrom(rest, file, mutant, _) : Nat}
      lastMutantFromIsLoop(rest, file, mutant, Core.choose_nat(cond, v, fallback))

def unionMutantsValueLoop(+entries: +List<Core.MutantEntry>, +acc: +List<Core.MutantEntry>, +file: Nat, +mutant: Nat) -> {Core.mutant_value_of(Core.union_mutants_loop(entries, acc), file, mutant) == lastMutantFrom(entries, file, mutant, Core.mutant_value_of(acc, file, mutant)) : Nat}:
  match entries:
    case Nil{}:
      {==}
    case Core.MutantEntry{+f, +m, +v} <> (+rest):
      +e = mutantUpdateValue(acc, f, m, v, file, mutant)
      %e : {Core.mutant_value_of(Core.union_mutants_loop(Core.MutantEntry{f, m, v} <> rest, acc), file, mutant) == lastMutantFrom(rest, file, mutant, _) : Nat}
      unionMutantsValueLoop(rest, Core.mutant_update(acc, f, m, v), file, mutant)

def proveUnionMutantsKeepsLastValue(entries: +List<Core.MutantEntry>, file: Nat, mutant: Nat) -> {Core.mutant_value_of(Core.union_mutants(entries), file, mutant) == Core.last_mutant_value(entries, file, mutant) : Nat}:
  +es = entries
  +fl = file
  +mt = mutant
  +e = lastMutantFromIsLoop(es, fl, mt, 0n)
  %Equal.sym(Nat, Core.last_mutant_value(es, fl, mt), lastMutantFrom(es, fl, mt, 0n), e) : {Core.mutant_value_of(Core.union_mutants(es), fl, mt) == _ : Nat}
  unionMutantsValueLoop(es, Nil{}, fl, mt)

def ensureOne(+n: Nat) -> Nat:
  match n:
    case 0n:
      1n
    case 1n+p:
      1n+p

def updatedCount(+cond: Bool, +n: Nat) -> Nat:
  Core.choose_nat(cond, ensureOne(n), n)

def chooseOne(+b: Bool) -> Nat:
  Core.choose_nat(b, 1n, 0n)

def countAfterReplaceSame(+q: Bool, +kq: Bool, +restCount: Nat, +h: {kq == q : Bool}) -> {Core.mutant_count_add(q, restCount) == updatedCount(q, Core.mutant_count_add(kq, restCount)) : Nat}:
  match q kq:
    case True{} True{}:
      {==}
    case True{} False{}:
      Empty.absurd({Core.mutant_count_add(True{}, restCount) == updatedCount(True{}, Core.mutant_count_add(False{}, restCount)) : Nat}, noFalseTrue(h))
    case False{} True{}:
      Empty.absurd({Core.mutant_count_add(False{}, restCount) == updatedCount(False{}, Core.mutant_count_add(True{}, restCount)) : Nat}, noFalseTrue(Equal.sym(Bool, True{}, False{}, h)))
    case False{} False{}:
      {==}

def countAfterUpdateFalse(+kq: Bool, +q: Bool, +restCount: Nat, +ef: Nat, +em: Nat, +uf: Nat, +um: Nat, +qf: Nat, +qm: Nat, +hs: {Bool.and(Nat.is_eq(ef, uf), Nat.is_eq(em, um)) == False{} : Bool}, +hkq: {Bool.and(Nat.is_eq(ef, qf), Nat.is_eq(em, qm)) == kq : Bool}, +hq: {Bool.and(Nat.is_eq(uf, qf), Nat.is_eq(um, qm)) == q : Bool}) -> {Core.mutant_count_add(kq, updatedCount(q, restCount)) == updatedCount(q, Core.mutant_count_add(kq, restCount)) : Nat}:
  match kq q:
    case True{} True{}:
      +efQf = natEqTrue(ef, qf, andTrueLeft(Nat.is_eq(ef, qf), Nat.is_eq(em, qm), hkq))
      +emQm = natEqTrue(em, qm, andTrueRight(Nat.is_eq(ef, qf), Nat.is_eq(em, qm), hkq))
      +ufQf = natEqTrue(uf, qf, andTrueLeft(Nat.is_eq(uf, qf), Nat.is_eq(um, qm), hq))
      +umQm = natEqTrue(um, qm, andTrueRight(Nat.is_eq(uf, qf), Nat.is_eq(um, qm), hq))
      +efUf = Equal.trans(Nat, ef, qf, uf, efQf, Equal.sym(Nat, uf, qf, ufQf))
      +emUm = Equal.trans(Nat, em, qm, um, emQm, Equal.sym(Nat, um, qm, umQm))
      +sameTrue = andTrueBoth(Nat.is_eq(ef, uf), Nat.is_eq(em, um), natEqTrueOfEq(ef, uf, efUf), natEqTrueOfEq(em, um, emUm))
      +clash = Equal.trans(Bool, False{}, Bool.and(Nat.is_eq(ef, uf), Nat.is_eq(em, um)), True{}, Equal.sym(Bool, Bool.and(Nat.is_eq(ef, uf), Nat.is_eq(em, um)), False{}, hs), sameTrue)
      Empty.absurd({Core.mutant_count_add(True{}, updatedCount(True{}, restCount)) == updatedCount(True{}, Core.mutant_count_add(True{}, restCount)) : Nat}, noFalseTrue(clash))
    case True{} False{}:
      {==}
    case False{} True{}:
      {==}
    case False{} False{}:
      {==}

def countAddZero(+cond: Bool) -> {Core.mutant_count_add(cond, 0n) == chooseOne(cond) : Nat}:
  match cond:
    case True{}:
      {==}
    case False{}:
      {==}

def updatedCountChoose(+q: Bool, +p: Bool) -> {updatedCount(q, chooseOne(p)) == chooseOne(Bool.or(q, p)) : Nat}:
  match q p:
    case True{} True{}:
      {==}
    case True{} False{}:
      {==}
    case False{} True{}:
      {==}
    case False{} False{}:
      {==}

def mutantUpdateCountStep(+same: Bool, +ef: Nat, +em: Nat, +ev: Nat, +rest: +List<Core.MutantEntry>, +uf: Nat, +um: Nat, +value: Nat, +qf: Nat, +qm: Nat, +hs: {Bool.and(Nat.is_eq(ef, uf), Nat.is_eq(em, um)) == same : Bool}, +ih: {Core.mutant_entry_count(Core.mutant_update(rest, uf, um, value), qf, qm) == updatedCount(Bool.and(Nat.is_eq(uf, qf), Nat.is_eq(um, qm)), Core.mutant_entry_count(rest, qf, qm)) : Nat}) -> {Core.mutant_entry_count(Core.mutant_update_here(same, uf, um, value, ef, em, ev, rest, Core.mutant_update(rest, uf, um, value)), qf, qm) == updatedCount(Bool.and(Nat.is_eq(uf, qf), Nat.is_eq(um, qm)), Core.mutant_entry_count(Core.MutantEntry{ef, em, ev} <> rest, qf, qm)) : Nat}:
  match same:
    case True{}:
      +q = Bool.and(Nat.is_eq(uf, qf), Nat.is_eq(um, qm))
      +kq = Bool.and(Nat.is_eq(ef, qf), Nat.is_eq(em, qm))
      +restCount = Core.mutant_entry_count(rest, qf, qm)
      +cmpEq = mutantQueryEqFromEntry(ef, em, uf, um, qf, qm, hs)
      countAfterReplaceSame(q, kq, restCount, cmpEq)
    case False{}:
      +q = Bool.and(Nat.is_eq(uf, qf), Nat.is_eq(um, qm))
      +kq = Bool.and(Nat.is_eq(ef, qf), Nat.is_eq(em, qm))
      +restCount = Core.mutant_entry_count(rest, qf, qm)
      Equal.trans(Nat,
        Core.mutant_entry_count(Core.mutant_update_here(False{}, uf, um, value, ef, em, ev, rest, Core.mutant_update(rest, uf, um, value)), qf, qm),
        Core.mutant_count_add(kq, updatedCount(q, restCount)),
        updatedCount(q, Core.mutant_count_add(kq, restCount)),
        Equal.cong(Nat, Nat, x => Core.mutant_count_add(kq, x), Core.mutant_entry_count(Core.mutant_update(rest, uf, um, value), qf, qm), updatedCount(q, restCount), ih),
        countAfterUpdateFalse(kq, q, restCount, ef, em, uf, um, qf, qm, hs, {==}, {==}))

def mutantUpdateCount(+occ: +List<Core.MutantEntry>, +uf: Nat, +um: Nat, +value: Nat, +qf: Nat, +qm: Nat) -> {Core.mutant_entry_count(Core.mutant_update(occ, uf, um, value), qf, qm) == updatedCount(Bool.and(Nat.is_eq(uf, qf), Nat.is_eq(um, qm)), Core.mutant_entry_count(occ, qf, qm)) : Nat}:
  match occ:
    case Nil{}:
      countAddZero(Bool.and(Nat.is_eq(uf, qf), Nat.is_eq(um, qm)))
    case Core.MutantEntry{+ef, +em, +ev} <> (+rest):
      mutantUpdateCountStep(Bool.and(Nat.is_eq(ef, uf), Nat.is_eq(em, um)), ef, em, ev, rest, uf, um, value, qf, qm, {==}, mutantUpdateCount(rest, uf, um, value, qf, qm))

def orTrueRight(+a: Bool) -> {Bool.or(a, True{}) == True{} : Bool}:
  match a:
    case True{}:
      {==}
    case False{}:
      {==}

def hasMutantFrom(+entries: +List<Core.MutantEntry>, +file: Nat, +mutant: Nat, +present: Bool) -> Bool:
  match entries:
    case Nil{}:
      present
    case Core.MutantEntry{+f, +m, _} <> (+rest):
      hasMutantFrom(rest, file, mutant, Bool.or(Bool.and(Nat.is_eq(f, file), Nat.is_eq(m, mutant)), present))

def hasFromTrue(+entries: +List<Core.MutantEntry>, +file: Nat, +mutant: Nat) -> {hasMutantFrom(entries, file, mutant, True{}) == True{} : Bool}:
  match entries:
    case Nil{}:
      {==}
    case Core.MutantEntry{+f, +m, _} <> (+rest):
      +cond = Bool.and(Nat.is_eq(f, file), Nat.is_eq(m, mutant))
      %Equal.sym(Bool, Bool.or(cond, True{}), True{}, orTrueRight(cond)) : {hasMutantFrom(rest, file, mutant, _) == True{} : Bool}
      hasFromTrue(rest, file, mutant)

def countPositiveFrom(+cond: Bool, +rest: +List<Core.MutantEntry>, +file: Nat, +mutant: Nat, guard: {Nat.is_gt(Core.mutant_count_add(cond, Core.mutant_entry_count(rest, file, mutant)), 0n) == True{} : Bool}, ih: {Nat.is_gt(Core.mutant_entry_count(rest, file, mutant), 0n) == True{} : Bool} -> {hasMutantFrom(rest, file, mutant, False{}) == True{} : Bool}) -> {hasMutantFrom(rest, file, mutant, Bool.or(cond, False{})) == True{} : Bool}:
  match cond:
    case True{}:
      hasFromTrue(rest, file, mutant)
    case False{}:
      ih(guard)

def countPositiveImpliesHas(+entries: +List<Core.MutantEntry>, +file: Nat, +mutant: Nat, guard: {Nat.is_gt(Core.mutant_entry_count(entries, file, mutant), 0n) == True{} : Bool}) -> {hasMutantFrom(entries, file, mutant, False{}) == True{} : Bool}:
  match entries:
    case Nil{}:
      Empty.absurd({False{} == True{} : Bool}, noFalseTrue(guard))
    case Core.MutantEntry{+f, +m, _} <> (+rest):
      +cond = Bool.and(Nat.is_eq(f, file), Nat.is_eq(m, mutant))
      countPositiveFrom(cond, rest, file, mutant, guard, nextGuard => countPositiveImpliesHas(rest, file, mutant, nextGuard))

def unionMutantsCountLoop(+entries: +List<Core.MutantEntry>, +acc: +List<Core.MutantEntry>, +file: Nat, +mutant: Nat, +present: Bool, +hAcc: {Core.mutant_entry_count(acc, file, mutant) == chooseOne(present) : Nat}) -> {Core.mutant_entry_count(Core.union_mutants_loop(entries, acc), file, mutant) == chooseOne(hasMutantFrom(entries, file, mutant, present)) : Nat}:
  match entries:
    case Nil{}:
      hAcc
    case Core.MutantEntry{+f, +m, +v} <> (+rest):
      +qcond = Bool.and(Nat.is_eq(f, file), Nat.is_eq(m, mutant))
      +updated = Core.mutant_update(acc, f, m, v)
      +h1 : {Core.mutant_entry_count(updated, file, mutant) == updatedCount(qcond, chooseOne(present)) : Nat} = Equal.trans(Nat,
        Core.mutant_entry_count(updated, file, mutant),
        updatedCount(qcond, Core.mutant_entry_count(acc, file, mutant)),
        updatedCount(qcond, chooseOne(present)),
        mutantUpdateCount(acc, f, m, v, file, mutant),
        Equal.cong(Nat, Nat, x => updatedCount(qcond, x), Core.mutant_entry_count(acc, file, mutant), chooseOne(present), hAcc))
      +h2 : {Core.mutant_entry_count(updated, file, mutant) == chooseOne(Bool.or(qcond, present)) : Nat} = Equal.trans(Nat,
        Core.mutant_entry_count(updated, file, mutant),
        updatedCount(qcond, chooseOne(present)),
        chooseOne(Bool.or(qcond, present)),
        h1,
        updatedCountChoose(qcond, present))
      unionMutantsCountLoop(rest, updated, file, mutant, Bool.or(qcond, present), h2)

def proveUnionMutantsConservesKeys(entries: +List<Core.MutantEntry>, file: Nat, mutant: Nat, guard: {Nat.is_gt(Core.mutant_entry_count(entries, file, mutant), 0n) == True{} : Bool}) -> {Core.mutant_entry_count(Core.union_mutants(entries), file, mutant) == 1n : Nat}:
  +es = entries
  +fl = file
  +mt = mutant
  +loop = unionMutantsCountLoop(es, Nil{}, fl, mt, False{}, {==})
  +hasTrue = countPositiveImpliesHas(es, fl, mt, guard)
  +step = Equal.cong(Bool, Nat, x => chooseOne(x), hasMutantFrom(es, fl, mt, False{}), True{}, hasTrue)
  Equal.trans(Nat, Core.mutant_entry_count(Core.union_mutants(es), fl, mt), chooseOne(hasMutantFrom(es, fl, mt, False{})), 1n, loop, step)

def addOneEqOneZero(+n: Nat, +e: {Nat.add(1n, n) == 1n : Nat}) -> {n == 0n : Nat}:
  match n:
    case 0n:
      {==}
    case 1n+p:
      +e2 = Equal.cong(Nat, Bool, x => Nat.is_eq(x, 1n), Nat.add(1n, 1n+p), 1n, e)
      Empty.absurd({1n+p == 0n : Nat}, noFalseTrue(e2))

def addOneNotZero(+n: Nat, +e: {Nat.add(1n, n) == 0n : Nat}) -> Empty:
  +e2 = Equal.cong(Nat, Bool, x => Nat.is_gt(x, 0n), Nat.add(1n, n), 0n, e)
  noFalseTrue(Equal.sym(Bool, True{}, False{}, e2))

