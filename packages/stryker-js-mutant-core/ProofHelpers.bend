import Base
import ./Core.bend as Core
import ./ProofCommon.bend as Common

def openStaticDisabledWholeLoop(+mutants: +List<Core.MutantPlanInput>, +command: Core.PlanCommand, +index: Nat, hClosed: {Core.mutant_input_closed(Core.mutant_list_at(mutants, index)) == False{} : Bool}, hStatic: {Core.mutant_input_static(Core.mutant_list_at(mutants, index)) == True{} : Bool}, hStaticPresent: {Core.plan_command_static_coverage_present(command) == True{} : Bool}, hIgnoreFalse: {Core.plan_command_ignore_static(command) == False{} : Bool}, hGlobalFalse: {Core.global_filter_present(Core.plan_command_global_filter(command)) == False{} : Bool}) -> {Core.plan_decision_at(Core.plan_decisions_loop(mutants, command), index) == Core.PlanRun{Core.mutant_input_id(Core.mutant_list_at(mutants, index)), Core.RunWholeSuite{}, Core.PlanNoFilter{}, Core.mutant_input_prior_killers(Core.mutant_list_at(mutants, index))} : Core.MutantPlan}:
  match mutants:
    case Nil{}:
      Empty.absurd({Core.plan_decision_at(Core.plan_decisions_loop(Nil{}, command), index) == Core.PlanRun{Core.mutant_input_id(Core.mutant_list_at(Nil{}, index)), Core.RunWholeSuite{}, Core.PlanNoFilter{}, Core.mutant_input_prior_killers(Core.mutant_list_at(Nil{}, index))} : Core.MutantPlan}, Common.noFalseTrue(hStatic))
    case (+mutant) <> (+rest):
      match index:
        case 0n:
          Common.openStaticDisabledWholeOne(mutant, command, hClosed, hStatic, hStaticPresent, hIgnoreFalse, hGlobalFalse)
        case 1n+p:
          openStaticDisabledWholeLoop(rest, command, p, hClosed, hStatic, hStaticPresent, hIgnoreFalse, hGlobalFalse)

def openStaticDisabledWholeAccepted(+missing: +List<Nat>, +command: Core.PlanCommand, +index: Nat, hAcc: {Core.plan_accepted(Core.plan_by_missing(missing, command)) == True{} : Bool}, hClosed: {Core.mutant_input_closed(Core.plan_command_mutant_at(command, index)) == False{} : Bool}, hStatic: {Core.mutant_input_static(Core.plan_command_mutant_at(command, index)) == True{} : Bool}, hStaticPresent: {Core.plan_command_static_coverage_present(command) == True{} : Bool}, hIgnoreFalse: {Core.plan_command_ignore_static(command) == False{} : Bool}, hGlobalFalse: {Core.global_filter_present(Core.plan_command_global_filter(command)) == False{} : Bool}) -> {Core.plan_decision_at(Core.plan_decisions(Core.plan_by_missing(missing, command)), index) == Core.PlanRun{Core.mutant_input_id(Core.plan_command_mutant_at(command, index)), Core.RunWholeSuite{}, Core.PlanNoFilter{}, Core.mutant_input_prior_killers(Core.plan_command_mutant_at(command, index))} : Core.MutantPlan}:
  match missing:
    case Nil{}:
      openStaticDisabledWholeLoop(Core.plan_command_mutants(command), command, index, hClosed, hStatic, hStaticPresent, hIgnoreFalse, hGlobalFalse)
    case (+id) <> (+rest):
      Empty.absurd({Core.plan_decision_at(Core.plan_decisions(Core.plan_by_missing((id <> rest), command)), index) == Core.PlanRun{Core.mutant_input_id(Core.plan_command_mutant_at(command, index)), Core.RunWholeSuite{}, Core.PlanNoFilter{}, Core.mutant_input_prior_killers(Core.plan_command_mutant_at(command, index))} : Core.MutantPlan}, Common.noFalseTrue(hAcc))

def orIntroLeft(+x: Bool, +y: Bool, hx: {x == True{} : Bool}) -> {Bool.or(x, y) == True{} : Bool}:
  match x:
    case True{}:
      {==}
    case False{}:
      Empty.absurd({Bool.or(False{}, y) == True{} : Bool}, Common.noFalseTrue(hx))

def orIntroRight(+x: Bool, +y: Bool, hy: {y == True{} : Bool}) -> {Bool.or(x, y) == True{} : Bool}:
  match x:
    case True{}:
      {==}
    case False{}:
      hy

def orTrueRight(+a: Bool) -> {Bool.or(a, True{}) == True{} : Bool}:
  match a:
    case True{}:
      {==}
    case False{}:
      {==}

def orImplies(+x: Bool, +y: Bool, +z: Bool, h: {Bool.or(x, y) == True{} : Bool}, hImp: {y == True{} : Bool} -> {z == True{} : Bool}) -> {Bool.or(x, z) == True{} : Bool}:
  match x:
    case True{}:
      {==}
    case False{}:
      hImp(h)

def orElim(+x: Bool, +y: Bool, +z: Bool, h: {Bool.or(x, y) == True{} : Bool}, hx: {x == True{} : Bool} -> {z == True{} : Bool}, hy: {y == True{} : Bool} -> {z == True{} : Bool}) -> {z == True{} : Bool}:
  match x:
    case True{}:
      hx({==})
    case False{}:
      hy(h)

def natIsEqReflect(+a: Nat, +b: Nat, h: {Nat.is_eq(a, b) == True{} : Bool}) -> {a == b : Nat}:
  match a:
    case 0n:
      match b:
        case 0n:
          {==}
        case 1n+q:
          Empty.absurd({0n == 1n+q : Nat}, Common.noFalseTrue(h))
    case 1n+p:
      match b:
        case 0n:
          Empty.absurd({1n+p == 0n : Nat}, Common.noFalseTrue(h))
        case 1n+q:
          Equal.cong(Nat, Nat, x => Nat.add(1n, x), p, q, natIsEqReflect(p, q, h))

def natIsEqFalseOfNotEq(+a: Nat, +b: Nat, hNot: {a == b : Nat} -> Empty) -> {Nat.is_eq(a, b) == False{} : Bool}:
  match a:
    case 0n:
      match b:
        case 0n:
          Empty.absurd({Nat.is_eq(0n, 0n) == False{} : Bool}, hNot({==}))
        case 1n+q:
          {==}
    case 1n+p:
      match b:
        case 0n:
          {==}
        case 1n+q:
          natIsEqFalseOfNotEq(p, q, hpq => hNot(Equal.cong(Nat, Nat, x => Nat.add(1n, x), p, q, hpq)))

def containsEqId(+tests: +List<Core.TestInput>, +a: Nat, +b: Nat, hEq: {Nat.is_eq(a, b) == True{} : Bool}, hC: {Core.test_input_contains(tests, a) == True{} : Bool}) -> {Core.test_input_contains(tests, b) == True{} : Bool}:
  +eqProp = natIsEqReflect(a, b, hEq)
  +cEq = Equal.cong(Nat, Bool, x => Core.test_input_contains(tests, x), a, b, eqProp)
  Equal.trans(Bool, Core.test_input_contains(tests, b), Core.test_input_contains(tests, a), True{}, Equal.sym(Bool, Core.test_input_contains(tests, a), Core.test_input_contains(tests, b), cEq), hC)

def firstKillerContainedStep(+tests: +List<Core.TestInput>, +killer: Nat, +rest: +List<Nat>, +c: Bool, +rHas: Bool, hHas: {Bool.or(c, rHas) == True{} : Bool}, hCT: {c == True{} : Bool} -> {Core.test_input_contains(tests, killer) == True{} : Bool}, rec: {rHas == True{} : Bool} -> {Core.test_input_contains(tests, Core.first_prior_killer_id_loop(tests, rest)) == True{} : Bool}) -> {Core.test_input_contains(tests, Bool.pick(Unit -> Nat, c, _ => killer, _ => Core.first_prior_killer_id_loop(tests, rest))(Unit{})) == True{} : Bool}:
  match c:
    case True{}:
      hCT({==})
    case False{}:
      rec(hHas)

def firstKillerContainedLoop(+tests: +List<Core.TestInput>, +killers: +List<Nat>, hHas: {Core.has_prior_killer_loop(tests, killers) == True{} : Bool}) -> {Core.test_input_contains(tests, Core.first_prior_killer_id_loop(tests, killers)) == True{} : Bool}:
  match killers:
    case Nil{}:
      Empty.absurd({Core.test_input_contains(tests, Core.first_prior_killer_id_loop(tests, Nil{})) == True{} : Bool}, Common.noFalseTrue(hHas))
    case (+killer) <> (+rest):
      firstKillerContainedStep(tests, killer, rest, Core.test_input_contains(tests, killer), Core.has_prior_killer_loop(tests, rest), hHas, hh => hh, rh => firstKillerContainedLoop(tests, rest, rh))

def idsContainImplies(+tests: +List<Core.TestInput>, +id: Nat, h: {Core.test_list_contains(Core.test_ids_of(tests), id) == True{} : Bool}) -> {Core.test_input_contains(tests, id) == True{} : Bool}:
  match tests:
    case Nil{}:
      Empty.absurd({Core.test_input_contains(Nil{}, id) == True{} : Bool}, Common.noFalseTrue(h))
    case Core.TestInput{+tid, +tr, +pos} <> (+rest):
      orImplies(Nat.is_eq(tid, id), Core.test_list_contains(Core.test_ids_of(rest), id), Core.test_input_contains(rest, id), h, restH => idsContainImplies(rest, id, restH))

def insertContainsStep(+item: Core.TestInput, +head: Core.TestInput, +rest: +List<Core.TestInput>, +id: Nat, +cond: Bool, rec: {Core.test_input_contains(Core.insert_test(item, rest), id) == True{} : Bool} -> {Core.test_input_contains(item <> rest, id) == True{} : Bool}, h: {Core.test_input_contains(Bool.pick(Unit -> +List<Core.TestInput>, cond, _ => item <> (head <> rest), _ => head <> Core.insert_test(item, rest))(Unit{}), id) == True{} : Bool}) -> {Core.test_input_contains(item <> (head <> rest), id) == True{} : Bool}:
  match item:
    case Core.TestInput{+iid, +itr, +ipos}:
      match head:
        case Core.TestInput{+hid, +htr, +hpos}:
          match cond:
            case True{}:
              h
            case False{}:
              +xHead = Nat.is_eq(hid, id)
              +xItem = Nat.is_eq(iid, id)
              +restC = Core.test_input_contains(rest, id)
              +goal = Bool.or(xItem, Bool.or(xHead, restC))
              orElim(xHead, Core.test_input_contains(Core.insert_test(item, rest), id), goal, h, hh => orIntroRight(xItem, Bool.or(xHead, restC), orIntroLeft(xHead, restC, hh)), hi => orImplies(xItem, restC, Bool.or(xHead, restC), rec(hi), rh => orIntroRight(xHead, restC, rh)))

def insertContains(+item: Core.TestInput, +sorted: +List<Core.TestInput>, +id: Nat, h: {Core.test_input_contains(Core.insert_test(item, sorted), id) == True{} : Bool}) -> {Core.test_input_contains(item <> sorted, id) == True{} : Bool}:
  match sorted:
    case Nil{}:
      h
    case (+head) <> (+rest):
      insertContainsStep(item, head, rest, id, Core.test_before(item, head), hi => insertContains(item, rest, id, hi), h)

def sortContains(+tests: +List<Core.TestInput>, +id: Nat, h: {Core.test_input_contains(Core.sort_tests(tests), id) == True{} : Bool}) -> {Core.test_input_contains(tests, id) == True{} : Bool}:
  match tests:
    case Nil{}:
      Empty.absurd({Core.test_input_contains(Nil{}, id) == True{} : Bool}, Common.noFalseTrue(h))
    case Core.TestInput{+hid, +htr, +hpos} <> (+rest):
      +consC = insertContains(Core.TestInput{hid, htr, hpos}, Core.sort_tests(rest), id, h)
      orImplies(Nat.is_eq(hid, id), Core.test_input_contains(Core.sort_tests(rest), id), Core.test_input_contains(rest, id), consC, restH => sortContains(rest, id, restH))

def removeKillerSubsetStep(+tid: Nat, +tr: Nat, +pos: Nat, +rest: +List<Core.TestInput>, +has: Bool, +killer: Nat, +id: Nat, +cond: Bool, rec: {Core.test_input_contains(Core.remove_killer_tests(rest, has, killer), id) == True{} : Bool} -> {Core.test_input_contains(rest, id) == True{} : Bool}, h: {Core.test_input_contains(Bool.pick(Unit -> +List<Core.TestInput>, cond, _ => Core.remove_killer_tests(rest, has, killer), _ => Core.TestInput{tid, tr, pos} <> Core.remove_killer_tests(rest, has, killer))(Unit{}), id) == True{} : Bool}) -> {Core.test_input_contains(Core.TestInput{tid, tr, pos} <> rest, id) == True{} : Bool}:
  match cond:
    case True{}:
      orIntroRight(Nat.is_eq(tid, id), Core.test_input_contains(rest, id), rec(h))
    case False{}:
      orImplies(Nat.is_eq(tid, id), Core.test_input_contains(Core.remove_killer_tests(rest, has, killer), id), Core.test_input_contains(rest, id), h, restH => rec(restH))

def removeKillerSubset(+tests: +List<Core.TestInput>, +has: Bool, +killer: Nat, +id: Nat, h: {Core.test_input_contains(Core.remove_killer_tests(tests, has, killer), id) == True{} : Bool}) -> {Core.test_input_contains(tests, id) == True{} : Bool}:
  match tests:
    case Nil{}:
      Empty.absurd({Core.test_input_contains(Nil{}, id) == True{} : Bool}, Common.noFalseTrue(h))
    case Core.TestInput{+tid, +tr, +pos} <> (+rest):
      removeKillerSubsetStep(tid, tr, pos, rest, has, killer, id, Bool.and(has, Nat.is_eq(tid, killer)), hh => removeKillerSubset(rest, has, killer, id, hh), h)

def orderedFromFlagsNoForeign(+has: Bool, +killer: Nat, +tests: +List<Core.TestInput>, +id: Nat, h: {Core.test_list_contains(Core.ordered_from_flags(has, killer, tests), id) == True{} : Bool}, hKCont: {has == True{} : Bool} -> {Core.test_input_contains(tests, killer) == True{} : Bool}) -> {Core.test_input_contains(tests, id) == True{} : Bool}:
  match has:
    case True{}:
      +kCont = hKCont({==})
      orElim(Nat.is_eq(killer, id), Core.test_list_contains(Core.test_ids_of(Core.sort_tests(Core.remove_killer_tests(tests, True{}, killer))), id), Core.test_input_contains(tests, id), h, hEq => containsEqId(tests, killer, id, hEq, kCont), hTail => removeKillerSubset(tests, True{}, killer, id, sortContains(Core.remove_killer_tests(tests, True{}, killer), id, idsContainImplies(Core.sort_tests(Core.remove_killer_tests(tests, True{}, killer)), id, hTail))))
    case False{}:
      sortContains(tests, id, idsContainImplies(Core.sort_tests(tests), id, h))

def orderedFromFlagsKillerFirstOnce(+has: Bool, +killer: Nat, +tests: +List<Core.TestInput>, hHas: {has == True{} : Bool}) -> {Core.test_list_at(Core.ordered_from_flags(has, killer, tests), 0n) == killer : Nat}:
  match has:
    case True{}:
      {==}
    case False{}:
      Empty.absurd({Core.test_list_at(Core.ordered_from_flags(False{}, killer, tests), 0n) == killer : Nat}, Common.noFalseTrue(hHas))

def addIfFalse(+cond: Bool, +n: Nat, h: {cond == False{} : Bool}) -> {Core.add_if(cond, n) == n : Nat}:
  match cond:
    case False{}:
      {==}
    case True{}:
      Empty.absurd({Core.add_if(True{}, n) == n : Nat}, Common.noFalseTrue(Equal.sym(Bool, True{}, False{}, h)))

def addIfComm(+c1: Bool, +c2: Bool, +n: Nat) -> {Core.add_if(c1, Core.add_if(c2, n)) == Core.add_if(c2, Core.add_if(c1, n)) : Nat}:
  match c1:
    case True{}:
      match c2:
        case True{}:
          {==}
        case False{}:
          {==}
    case False{}:
      match c2:
        case True{}:
          {==}
        case False{}:
          {==}

def testIdsOccurrences(+tests: +List<Core.TestInput>, +id: Nat) -> {Core.test_list_occurrences(Core.test_ids_of(tests), id) == Core.test_input_occurrences(tests, id) : Nat}:
  match tests:
    case Nil{}:
      {==}
    case Core.TestInput{+tid, +tr, +pos} <> (+rest):
      Equal.cong(Nat, Nat, x => Core.add_if(Nat.is_eq(tid, id), x), Core.test_list_occurrences(Core.test_ids_of(rest), id), Core.test_input_occurrences(rest, id), testIdsOccurrences(rest, id))

def insertTestOccurrencesStep(+item: Core.TestInput, +head: Core.TestInput, +rest: +List<Core.TestInput>, +id: Nat, +cond: Bool, ih: {Core.test_input_occurrences(Core.insert_test(item, rest), id) == Core.add_if(Nat.is_eq(Core.test_input_id(item), id), Core.test_input_occurrences(rest, id)) : Nat}) -> {Core.test_input_occurrences(Bool.pick(Unit -> +List<Core.TestInput>, cond, _ => item <> (head <> rest), _ => head <> Core.insert_test(item, rest))(Unit{}), id) == Core.add_if(Nat.is_eq(Core.test_input_id(item), id), Core.test_input_occurrences(head <> rest, id)) : Nat}:
  match item:
    case Core.TestInput{+iid, +itr, +ipos}:
      match head:
        case Core.TestInput{+hid, +htr, +hpos}:
          match cond:
            case True{}:
              {==}
            case False{}:
              +c = Equal.cong(Nat, Nat, x => Core.add_if(Nat.is_eq(hid, id), x), Core.test_input_occurrences(Core.insert_test(item, rest), id), Core.add_if(Nat.is_eq(iid, id), Core.test_input_occurrences(rest, id)), ih)
              Equal.trans(Nat, Core.add_if(Nat.is_eq(hid, id), Core.test_input_occurrences(Core.insert_test(item, rest), id)), Core.add_if(Nat.is_eq(hid, id), Core.add_if(Nat.is_eq(iid, id), Core.test_input_occurrences(rest, id))), Core.add_if(Nat.is_eq(iid, id), Core.add_if(Nat.is_eq(hid, id), Core.test_input_occurrences(rest, id))), c, addIfComm(Nat.is_eq(hid, id), Nat.is_eq(iid, id), Core.test_input_occurrences(rest, id)))

def insertTestOccurrences(+item: Core.TestInput, +sorted: +List<Core.TestInput>, +id: Nat) -> {Core.test_input_occurrences(Core.insert_test(item, sorted), id) == Core.add_if(Nat.is_eq(Core.test_input_id(item), id), Core.test_input_occurrences(sorted, id)) : Nat}:
  match item:
    case Core.TestInput{+iid, +itr, +ipos}:
      match sorted:
        case Nil{}:
          {==}
        case (+head) <> (+rest):
          insertTestOccurrencesStep(Core.TestInput{iid, itr, ipos}, head, rest, id, Core.test_before(Core.TestInput{iid, itr, ipos}, head), insertTestOccurrences(Core.TestInput{iid, itr, ipos}, rest, id))

def sortTestsOccurrences(+tests: +List<Core.TestInput>, +id: Nat) -> {Core.test_input_occurrences(Core.sort_tests(tests), id) == Core.test_input_occurrences(tests, id) : Nat}:
  match tests:
    case Nil{}:
      {==}
    case Core.TestInput{+hid, +htr, +hpos} <> (+rest):
      +head : Core.TestInput = Core.TestInput{hid, htr, hpos}
      +step1 = insertTestOccurrences(head, Core.sort_tests(rest), id)
      +step2 = Equal.cong(Nat, Nat, x => Core.add_if(Nat.is_eq(hid, id), x), Core.test_input_occurrences(Core.sort_tests(rest), id), Core.test_input_occurrences(rest, id), sortTestsOccurrences(rest, id))
      Equal.trans(Nat, Core.test_input_occurrences(Core.insert_test(head, Core.sort_tests(rest)), id), Core.add_if(Nat.is_eq(hid, id), Core.test_input_occurrences(Core.sort_tests(rest), id)), Core.add_if(Nat.is_eq(hid, id), Core.test_input_occurrences(rest, id)), step1, step2)

def natIsEqReflexive(+a: Nat) -> {Nat.is_eq(a, a) == True{} : Bool}:
  match a:
    case 0n:
      {==}
    case 1n+p:
      natIsEqReflexive(p)

def notEqFromIsEqFalse(+a: Nat, +b: Nat, +h: {Nat.is_eq(a, b) == False{} : Bool}) -> {a == b : Nat} -> Empty:
  hEq =>
    +cEq = Equal.cong(Nat, Bool, x => Nat.is_eq(x, b), a, b, hEq)
    +falseTrue = Equal.trans(Bool, False{}, Nat.is_eq(a, b), True{}, Equal.sym(Bool, Nat.is_eq(a, b), False{}, h), Equal.trans(Bool, Nat.is_eq(a, b), Nat.is_eq(b, b), True{}, cEq, natIsEqReflexive(b)))
    Common.noFalseTrue(falseTrue)

def natIsEqFalseTrans(+a: Nat, +b: Nat, +c: Nat, hAB: {Nat.is_eq(a, b) == True{} : Bool}, hBC: {Nat.is_eq(b, c) == False{} : Bool}) -> {Nat.is_eq(a, c) == False{} : Bool}:
  +propAB = natIsEqReflect(a, b, hAB)
  natIsEqFalseOfNotEq(a, c, hAC => notEqFromIsEqFalse(b, c, hBC)(Equal.trans(Nat, b, a, c, Equal.sym(Nat, a, b, propAB), hAC)))

def removeKillerOccurrencesStep(+tid: Nat, +tr: Nat, +pos: Nat, +rest: +List<Core.TestInput>, +killer: Nat, +id: Nat, +cond: Bool, +hKillFalse: {Nat.is_eq(killer, id) == False{} : Bool}, rec: {Core.test_input_occurrences(Core.remove_killer_tests(rest, True{}, killer), id) == Core.test_input_occurrences(rest, id) : Nat}, hCondTrue: {cond == True{} : Bool} -> {Nat.is_eq(tid, killer) == True{} : Bool}) -> {Core.test_input_occurrences(Bool.pick(Unit -> +List<Core.TestInput>, cond, _ => Core.remove_killer_tests(rest, True{}, killer), _ => Core.TestInput{tid, tr, pos} <> Core.remove_killer_tests(rest, True{}, killer))(Unit{}), id) == Core.test_input_occurrences(Core.TestInput{tid, tr, pos} <> rest, id) : Nat}:
  match cond:
    case True{}:
      +eqFalse = natIsEqFalseTrans(tid, killer, id, hCondTrue({==}), hKillFalse)
      +rhsEq = addIfFalse(Nat.is_eq(tid, id), Core.test_input_occurrences(rest, id), eqFalse)
      Equal.trans(Nat, Core.test_input_occurrences(Core.remove_killer_tests(rest, True{}, killer), id), Core.test_input_occurrences(rest, id), Core.add_if(Nat.is_eq(tid, id), Core.test_input_occurrences(rest, id)), rec, Equal.sym(Nat, Core.add_if(Nat.is_eq(tid, id), Core.test_input_occurrences(rest, id)), Core.test_input_occurrences(rest, id), rhsEq))
    case False{}:
      Equal.cong(Nat, Nat, x => Core.add_if(Nat.is_eq(tid, id), x), Core.test_input_occurrences(Core.remove_killer_tests(rest, True{}, killer), id), Core.test_input_occurrences(rest, id), rec)

def removeKillerOccurrences(+tests: +List<Core.TestInput>, +killer: Nat, +id: Nat, +hKillFalse: {Nat.is_eq(killer, id) == False{} : Bool}) -> {Core.test_input_occurrences(Core.remove_killer_tests(tests, True{}, killer), id) == Core.test_input_occurrences(tests, id) : Nat}:
  match tests:
    case Nil{}:
      {==}
    case Core.TestInput{+tid, +tr, +pos} <> (+rest):
      removeKillerOccurrencesStep(tid, tr, pos, rest, killer, id, Nat.is_eq(tid, killer), hKillFalse, removeKillerOccurrences(rest, killer, id, hKillFalse), hh => hh)

def orderedFromFlagsNonKillerMult(+has: Bool, +killer: Nat, +tests: +List<Core.TestInput>, +id: Nat, +hKillFalse: {Nat.is_eq(killer, id) == False{} : Bool}) -> {Core.test_list_occurrences(Core.ordered_from_flags(has, killer, tests), id) == Core.test_input_occurrences(tests, id) : Nat}:
  match has:
    case False{}:
      Equal.trans(Nat, Core.test_list_occurrences(Core.test_ids_of(Core.sort_tests(tests)), id), Core.test_input_occurrences(Core.sort_tests(tests), id), Core.test_input_occurrences(tests, id), testIdsOccurrences(Core.sort_tests(tests), id), sortTestsOccurrences(tests, id))
    case True{}:
      +tailOcc = Core.test_list_occurrences(Core.test_ids_of(Core.sort_tests(Core.remove_killer_tests(tests, True{}, killer))), id)
      +lhsEq = addIfFalse(Nat.is_eq(killer, id), tailOcc, hKillFalse)
      +tailToRemove = Equal.trans(Nat, tailOcc, Core.test_input_occurrences(Core.sort_tests(Core.remove_killer_tests(tests, True{}, killer)), id), Core.test_input_occurrences(Core.remove_killer_tests(tests, True{}, killer), id), testIdsOccurrences(Core.sort_tests(Core.remove_killer_tests(tests, True{}, killer)), id), sortTestsOccurrences(Core.remove_killer_tests(tests, True{}, killer), id))
      +tailEq = Equal.trans(Nat, tailOcc, Core.test_input_occurrences(Core.remove_killer_tests(tests, True{}, killer), id), Core.test_input_occurrences(tests, id), tailToRemove, removeKillerOccurrences(tests, killer, id, hKillFalse))
      Equal.trans(Nat, Core.add_if(Nat.is_eq(killer, id), tailOcc), tailOcc, Core.test_input_occurrences(tests, id), lhsEq, tailEq)

def ltZeroIsFalse(+n: Nat) -> {Nat.is_lt(n, 0n) == False{} : Bool}:
  match n:
    case 0n:
      {==}
    case 1n+p:
      {==}

def falseOfTrueFalse(+x: Bool, +hT: {x == True{} : Bool}, +hF: {x == False{} : Bool}) -> Empty:
  Common.noFalseTrue(Equal.trans(Bool, False{}, x, True{}, Equal.sym(Bool, x, False{}, hF), hT))

def planDecisionAtGuarded(+mutants: +List<Core.MutantPlanInput>, +command: Core.PlanCommand, +index: Nat, hLt: {Nat.is_lt(index, Core.mutant_list_count(mutants)) == True{} : Bool}) -> {Core.plan_decision_at(Core.plan_decisions_loop(mutants, command), index) == Core.decide_plan_one(Core.mutant_list_at(mutants, index), command) : Core.MutantPlan}:
  match mutants:
    case Nil{}:
      Empty.absurd({Core.plan_decision_at(Core.plan_decisions_loop(Nil{}, command), index) == Core.decide_plan_one(Core.mutant_list_at(Nil{}, index), command) : Core.MutantPlan}, falseOfTrueFalse(Nat.is_lt(index, 0n), hLt, ltZeroIsFalse(index)))
    case (+mutant) <> (+rest):
      match index:
        case 0n:
          {==}
        case 1n+p:
          planDecisionAtGuarded(rest, command, p, hLt)

def acceptedPlanDecisionAtGuarded(+missing: +List<Nat>, +command: Core.PlanCommand, +index: Nat, hAcc: {Core.plan_accepted(Core.plan_by_missing(missing, command)) == True{} : Bool}, hLt: {Nat.is_lt(index, Core.plan_command_mutant_count(command)) == True{} : Bool}) -> {Core.plan_decision_at(Core.plan_decisions(Core.plan_by_missing(missing, command)), index) == Core.decide_plan_one(Core.plan_command_mutant_at(command, index), command) : Core.MutantPlan}:
  match missing:
    case Nil{}:
      planDecisionAtGuarded(Core.plan_command_mutants(command), command, index, hLt)
    case (+id) <> (+rest):
      Empty.absurd({Core.plan_decision_at(Core.plan_decisions(Core.plan_by_missing((id <> rest), command)), index) == Core.decide_plan_one(Core.plan_command_mutant_at(command, index), command) : Core.MutantPlan}, Common.noFalseTrue(hAcc))

def natIsEqZeroTrue(+n: Nat, h: {n == 0n : Nat}) -> {Nat.is_eq(n, 0n) == True{} : Bool}:
  +c = Equal.cong(Nat, Bool, x => Nat.is_eq(x, 0n), n, 0n, h)
  Equal.trans(Bool, Nat.is_eq(n, 0n), Nat.is_eq(0n, 0n), True{}, c, {==})

def decideAfterUncoveredTrueNoCoverage(+mutant: Core.MutantPlanInput, +command: Core.PlanCommand, +uncovered: Bool, hTrue: {uncovered == True{} : Bool}) -> {Core.decide_after_uncovered(uncovered, mutant, command) == Core.PlanRun{Core.mutant_input_id(mutant), Core.RunNoCoverage{}, Core.PlanFilter{Nil{}}, Nil{}} : Core.MutantPlan}:
  match uncovered:
    case True{}:
      {==}
    case False{}:
      Empty.absurd({Core.decide_after_uncovered(False{}, mutant, command) == Core.PlanRun{Core.mutant_input_id(mutant), Core.RunNoCoverage{}, Core.PlanFilter{Nil{}}, Nil{}} : Core.MutantPlan}, Common.noFalseTrue(hTrue))

def openPerTestOne(+mutant: Core.MutantPlanInput, +command: Core.PlanCommand, hClosed: {Core.mutant_input_closed(mutant) == False{} : Bool}, hCoverage: {Core.plan_command_coverage(command) == Core.AnalysisPerTest{} : Core.CoverageAnalysis}, hStaticFalse: {Core.mutant_input_static(mutant) == False{} : Bool}, hCountZero: {Core.test_input_count(Core.mutant_input_covering_tests(mutant)) == 0n : Nat}) -> {Core.decide_plan_one(mutant, command) == Core.PlanRun{Core.mutant_input_id(mutant), Core.RunNoCoverage{}, Core.PlanFilter{Nil{}}, Nil{}} : Core.MutantPlan}:
  match mutant:
    case Core.MutantPlanInput{+mid, +closed, +status, +static, +covering_tests, +prior_killers, +hit}:
      match closed:
        case True{}:
          Empty.absurd({Core.decide_plan_one(mutant, command) == Core.PlanRun{Core.mutant_input_id(mutant), Core.RunNoCoverage{}, Core.PlanFilter{Nil{}}, Nil{}} : Core.MutantPlan}, Common.noFalseTrue(Equal.sym(Bool, True{}, False{}, hClosed)))
        case False{}:
          match static:
            case True{}:
              Empty.absurd({Core.decide_plan_one(mutant, command) == Core.PlanRun{Core.mutant_input_id(mutant), Core.RunNoCoverage{}, Core.PlanFilter{Nil{}}, Nil{}} : Core.MutantPlan}, Common.noFalseTrue(Equal.sym(Bool, True{}, False{}, hStaticFalse)))
            case False{}:
              match command:
                case Core.PlanCommand{+mutants, +coverage, +ignore_static, +static_present, +global_filter}:
                  match coverage:
                    case Core.AnalysisPerTest{}:
                      +covered = Nat.is_eq(Core.test_input_count(covering_tests), 0n)
                      +coveredTrue = natIsEqZeroTrue(Core.test_input_count(covering_tests), hCountZero)
                      decideAfterUncoveredTrueNoCoverage(mutant, command, covered, coveredTrue)
                    case Core.AnalysisOff{}:
                      Empty.absurd({Core.decide_plan_one(mutant, command) == Core.PlanRun{Core.mutant_input_id(mutant), Core.RunNoCoverage{}, Core.PlanFilter{Nil{}}, Nil{}} : Core.MutantPlan}, Common.noFalseTrue(Equal.cong(Core.CoverageAnalysis, Bool, c => Core.coverage_is_per_test(c), Core.AnalysisOff{}, Core.AnalysisPerTest{}, hCoverage)))
                    case Core.AnalysisAll{}:
                      Empty.absurd({Core.decide_plan_one(mutant, command) == Core.PlanRun{Core.mutant_input_id(mutant), Core.RunNoCoverage{}, Core.PlanFilter{Nil{}}, Nil{}} : Core.MutantPlan}, Common.noFalseTrue(Equal.cong(Core.CoverageAnalysis, Bool, c => Core.coverage_is_per_test(c), Core.AnalysisAll{}, Core.AnalysisPerTest{}, hCoverage)))

def openNoStaticWholeOne(+mutant: Core.MutantPlanInput, +command: Core.PlanCommand, hStaticPresentFalse: {Core.plan_command_static_coverage_present(command) == False{} : Bool}, hClosed: {Core.mutant_input_closed(mutant) == False{} : Bool}, hGlobalFalse: {Core.global_filter_present(Core.plan_command_global_filter(command)) == False{} : Bool}, hCoverageNotPerTest: {Core.coverage_is_per_test(Core.plan_command_coverage(command)) == False{} : Bool}) -> {Core.decide_plan_one(mutant, command) == Core.PlanRun{Core.mutant_input_id(mutant), Core.RunWholeSuite{}, Core.PlanNoFilter{}, Core.mutant_input_prior_killers(mutant)} : Core.MutantPlan}:
  match mutant:
    case Core.MutantPlanInput{+mid, +closed, +status, +static, +covering_tests, +prior_killers, +hit}:
      match closed:
        case True{}:
          Empty.absurd({Core.decide_plan_one(mutant, command) == Core.PlanRun{Core.mutant_input_id(mutant), Core.RunWholeSuite{}, Core.PlanNoFilter{}, Core.mutant_input_prior_killers(mutant)} : Core.MutantPlan}, Common.noFalseTrue(Equal.sym(Bool, True{}, False{}, hClosed)))
        case False{}:
          match command:
            case Core.PlanCommand{+mutants, +coverage, +ignore_static, +static_present, +global_filter}:
              match coverage:
                case Core.AnalysisPerTest{}:
                  Empty.absurd({Core.decide_plan_one(mutant, command) == Core.PlanRun{Core.mutant_input_id(mutant), Core.RunWholeSuite{}, Core.PlanNoFilter{}, Core.mutant_input_prior_killers(mutant)} : Core.MutantPlan}, Common.noFalseTrue(Equal.sym(Bool, True{}, False{}, hCoverageNotPerTest)))
                case Core.AnalysisOff{}:
                  match static_present:
                    case True{}:
                      Empty.absurd({Core.decide_plan_one(mutant, command) == Core.PlanRun{Core.mutant_input_id(mutant), Core.RunWholeSuite{}, Core.PlanNoFilter{}, Core.mutant_input_prior_killers(mutant)} : Core.MutantPlan}, Common.noFalseTrue(Equal.sym(Bool, True{}, False{}, hStaticPresentFalse)))
                    case False{}:
                      match global_filter:
                        case Core.NoFilter{}:
                          {==}
                        case Core.HasFilter{+filter_tests}:
                          Common.planWholeSuiteWithFalseFilter(Core.mutant_input_id(mutant), Nat.is_gt(Core.test_list_count(filter_tests), 0n), filter_tests, Core.mutant_input_prior_killers(mutant), hGlobalFalse)
                case Core.AnalysisAll{}:
                  match static_present:
                    case True{}:
                      Empty.absurd({Core.decide_plan_one(mutant, command) == Core.PlanRun{Core.mutant_input_id(mutant), Core.RunWholeSuite{}, Core.PlanNoFilter{}, Core.mutant_input_prior_killers(mutant)} : Core.MutantPlan}, Common.noFalseTrue(Equal.sym(Bool, True{}, False{}, hStaticPresentFalse)))
                    case False{}:
                      match global_filter:
                        case Core.NoFilter{}:
                          {==}
                        case Core.HasFilter{+filter_tests}:
                          Common.planWholeSuiteWithFalseFilter(Core.mutant_input_id(mutant), Nat.is_gt(Core.test_list_count(filter_tests), 0n), filter_tests, Core.mutant_input_prior_killers(mutant), hGlobalFalse)

def passedDecisionAt(+entries: +List<Core.CheckedEntry>, +base: Nat, +query: Nat, +want: Nat, hW: {Nat.add(base, query) == want : Nat}, hPass: {Core.check_outcome_is_passed(Core.checked_entry_outcome(Core.checked_entry_at(entries, query))) == True{} : Bool}, hLt: {Nat.is_lt(query, Core.checked_entry_count(entries)) == True{} : Bool}) -> {Core.checked_decision_at(Core.partition_loop(entries, base), query) == Core.CheckedPlanPassed{Core.checked_entry_mutant(Core.checked_entry_at(entries, query)), want} : Core.CheckedPlanDecision}:
  match entries:
    case Nil{}:
      Empty.absurd({Core.checked_decision_at(Core.partition_loop(Nil{}, base), query) == Core.CheckedPlanPassed{Core.checked_entry_mutant(Core.checked_entry_at(Nil{}, query)), want} : Core.CheckedPlanDecision}, falseOfTrueFalse(Nat.is_lt(query, 0n), hLt, ltZeroIsFalse(query)))
    case Core.CheckedEntry{+mutant, +outcome} <> (+rest):
      match outcome:
        case Core.CheckPassed{}:
          match query:
            case 0n:
              +baseEq = Common.baseAtLeaf(base, want, hW)
              %baseEq : {Core.CheckedPlanPassed{mutant, base} == Core.CheckedPlanPassed{mutant, _} : Core.CheckedPlanDecision}
              {==}
            case 1n+p:
              passedDecisionAt(rest, Nat.add(base, 1n), p, want, Equal.trans(Nat, Nat.add(Nat.add(base, 1n), p), Nat.add(base, Nat.add(1n, p)), want, Common.natAddAssoc(base, 1n, p), hW), hPass, hLt)
        case Core.CheckFailed{+reason}:
          match query:
            case 0n:
              Empty.absurd({Core.checked_decision_at(Core.partition_loop(Core.CheckedEntry{mutant, Core.CheckFailed{reason}} <> rest, base), 0n) == Core.CheckedPlanPassed{Core.checked_entry_mutant(Core.CheckedEntry{mutant, Core.CheckFailed{reason}}), want} : Core.CheckedPlanDecision}, Common.noFalseTrue(hPass))
            case 1n+p:
              passedDecisionAt(rest, Nat.add(base, 1n), p, want, Equal.trans(Nat, Nat.add(Nat.add(base, 1n), p), Nat.add(base, Nat.add(1n, p)), want, Common.natAddAssoc(base, 1n, p), hW), hPass, hLt)
        case Core.CheckIgnored{+reason}:
          match query:
            case 0n:
              Empty.absurd({Core.checked_decision_at(Core.partition_loop(Core.CheckedEntry{mutant, Core.CheckIgnored{reason}} <> rest, base), 0n) == Core.CheckedPlanPassed{Core.checked_entry_mutant(Core.CheckedEntry{mutant, Core.CheckIgnored{reason}}), want} : Core.CheckedPlanDecision}, Common.noFalseTrue(hPass))
            case 1n+p:
              passedDecisionAt(rest, Nat.add(base, 1n), p, want, Equal.trans(Nat, Nat.add(Nat.add(base, 1n), p), Nat.add(base, Nat.add(1n, p)), want, Common.natAddAssoc(base, 1n, p), hW), hPass, hLt)
