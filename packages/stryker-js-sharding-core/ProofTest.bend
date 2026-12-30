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

def sameKeyCompare(+k: Nat, +key: Nat, +query: Nat, +h: {Nat.is_eq(k, key) == True{} : Bool}) -> {Nat.is_eq(k, query) == Nat.is_eq(key, query) : Bool}:
  Equal.cong(Nat, Bool, x => Nat.is_eq(x, query), k, key, natEqTrue(k, key, h))

def pickSameIdem(+q: Bool, +outer: Nat, +inner: Nat, +fallback: Nat) -> {Core.pick_value(q, outer, Core.pick_value(q, inner, fallback)) == Core.pick_value(q, outer, fallback) : Nat}:
  match q:
    case True{}:
      {==}
    case False{}:
      {==}

def pickSwapBlocked(+kq: Bool, +q: Bool, +v: Nat, +value: Nat, +fallback: Nat, +k: Nat, +key: Nat, +query: Nat, +hs: {Nat.is_eq(k, key) == False{} : Bool}, +hkq: {Nat.is_eq(k, query) == kq : Bool}, +hq: {Nat.is_eq(key, query) == q : Bool}) -> {Core.pick_value(kq, v, Core.pick_value(q, value, fallback)) == Core.pick_value(q, value, Core.pick_value(kq, v, fallback)) : Nat}:
  match kq q:
    case True{} True{}:
      +kqEq = natEqTrue(k, query, hkq)
      +keyEq = natEqTrue(key, query, hq)
      +kEqKey = Equal.trans(Nat, k, query, key, kqEq, Equal.sym(Nat, key, query, keyEq))
      +isEqTrue = natEqTrueOfEq(k, key, kEqKey)
      +clash = Equal.trans(Bool, False{}, Nat.is_eq(k, key), True{}, Equal.sym(Bool, Nat.is_eq(k, key), False{}, hs), isEqTrue)
      Empty.absurd({Core.pick_value(True{}, v, Core.pick_value(True{}, value, fallback)) == Core.pick_value(True{}, value, Core.pick_value(True{}, v, fallback)) : Nat}, noFalseTrue(clash))
    case True{} False{}:
      {==}
    case False{} True{}:
      {==}
    case False{} False{}:
      {==}

def testUpdateStep(+same: Bool, +k: Nat, +v: Nat, +rest: +List<Core.TestEntry>, +key: Nat, +value: Nat, +query: Nat, +hs: {Nat.is_eq(k, key) == same : Bool}, +ih: {Core.test_value_of(Core.test_update(rest, key, value), query) == Core.pick_value(Nat.is_eq(key, query), value, Core.test_value_of(rest, query)) : Nat}) -> {Core.test_value_of(Core.test_update_here(same, key, value, k, v, rest, Core.test_update(rest, key, value)), query) == Core.pick_value(Nat.is_eq(key, query), value, Core.pick_value(Nat.is_eq(k, query), v, Core.test_value_of(rest, query))) : Nat}:
  match same:
    case True{}:
      +cmpEq = sameKeyCompare(k, key, query, hs)
      %Equal.sym(Bool, Nat.is_eq(k, query), Nat.is_eq(key, query), cmpEq) : {Core.test_value_of(Core.test_update_here(True{}, key, value, k, v, rest, Core.test_update(rest, key, value)), query) == Core.pick_value(Nat.is_eq(key, query), value, Core.pick_value(_, v, Core.test_value_of(rest, query))) : Nat}
      Equal.sym(Nat, Core.pick_value(Nat.is_eq(key, query), value, Core.pick_value(Nat.is_eq(key, query), v, Core.test_value_of(rest, query))), Core.pick_value(Nat.is_eq(key, query), value, Core.test_value_of(rest, query)), pickSameIdem(Nat.is_eq(key, query), value, v, Core.test_value_of(rest, query)))
    case False{}:
      %Equal.sym(Nat, Core.test_value_of(Core.test_update(rest, key, value), query), Core.pick_value(Nat.is_eq(key, query), value, Core.test_value_of(rest, query)), ih) : {Core.pick_value(Nat.is_eq(k, query), v, _) == Core.pick_value(Nat.is_eq(key, query), value, Core.pick_value(Nat.is_eq(k, query), v, Core.test_value_of(rest, query))) : Nat}
      pickSwapBlocked(Nat.is_eq(k, query), Nat.is_eq(key, query), v, value, Core.test_value_of(rest, query), k, key, query, hs, {==}, {==})

def testUpdateValue(+occ: +List<Core.TestEntry>, +key: Nat, +value: Nat, +query: Nat) -> {Core.test_value_of(Core.test_update(occ, key, value), query) == Core.pick_value(Nat.is_eq(key, query), value, Core.test_value_of(occ, query)) : Nat}:
  match occ:
    case Nil{}:
      {==}
    case Core.TestEntry{+k, +v} <> (+rest):
      testUpdateStep(Nat.is_eq(k, key), k, v, rest, key, value, query, {==}, testUpdateValue(rest, key, value, query))

def pickIsChoose(+c: Bool, +a: Nat, +b: Nat) -> {Core.pick_value(c, a, b) == Core.choose_nat(c, a, b) : Nat}:
  match c:
    case True{}:
      {==}
    case False{}:
      {==}

def lastTestFrom(+entries: +List<Core.TestEntry>, +key: Nat, +fallback: Nat) -> Nat:
  match entries:
    case Nil{}:
      fallback
    case Core.TestEntry{+k, +v} <> (+rest):
      lastTestFrom(rest, key, Core.pick_value(Nat.is_eq(k, key), v, fallback))

def lastTestFromIsLoop(+entries: +List<Core.TestEntry>, +key: Nat, +fallback: Nat) -> {Core.last_test_loop(entries, key, fallback) == lastTestFrom(entries, key, fallback) : Nat}:
  match entries:
    case Nil{}:
      {==}
    case Core.TestEntry{+k, +v} <> (+rest):
      %Equal.sym(Nat, Core.pick_value(Nat.is_eq(k, key), v, fallback), Core.choose_nat(Nat.is_eq(k, key), v, fallback), pickIsChoose(Nat.is_eq(k, key), v, fallback)) : {Core.last_test_loop(rest, key, Core.choose_nat(Nat.is_eq(k, key), v, fallback)) == lastTestFrom(rest, key, _) : Nat}
      lastTestFromIsLoop(rest, key, Core.choose_nat(Nat.is_eq(k, key), v, fallback))

def unionTestsValueLoop(+entries: +List<Core.TestEntry>, +acc: +List<Core.TestEntry>, +query: Nat) -> {Core.test_value_of(Core.union_tests_loop(entries, acc), query) == lastTestFrom(entries, query, Core.test_value_of(acc, query)) : Nat}:
  match entries:
    case Nil{}:
      {==}
    case Core.TestEntry{+k, +v} <> (+rest):
      +e = testUpdateValue(acc, k, v, query)
      %e : {Core.test_value_of(Core.union_tests_loop(Core.TestEntry{k, v} <> rest, acc), query) == lastTestFrom(rest, query, _) : Nat}
      unionTestsValueLoop(rest, Core.test_update(acc, k, v), query)

def proveUnionTestsKeepsLastValue(entries: +List<Core.TestEntry>, key: Nat) -> {Core.test_value_of(Core.union_tests(entries), key) == Core.last_test_value(entries, key) : Nat}:
  +es = entries
  +ky = key
  +e = lastTestFromIsLoop(es, ky, 0n)
  %Equal.sym(Nat, Core.last_test_value(es, ky), lastTestFrom(es, ky, 0n), e) : {Core.test_value_of(Core.union_tests(es), ky) == _ : Nat}
  unionTestsValueLoop(es, Nil{}, ky)
