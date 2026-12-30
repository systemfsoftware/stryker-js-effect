import Base
import ./Core.bend as Core
import ./LAWS.bend as Laws

def FalseType(b: Bool) -> Type:
  match b:
    case True{}:
      Empty
    case False{}:
      Unit

def noFalseTrue(e: {False{} == True{} : Bool}) -> Empty:
  %e : FalseType(_)
  Unit{}

def addOneNotZero(+n: Nat, +e: {Nat.add(1n, n) == 0n : Nat}) -> Empty:
  +e2 = Equal.cong(Nat, Bool, x => Nat.is_gt(x, 0n), Nat.add(1n, n), 0n, e)
  noFalseTrue(Equal.sym(Bool, True{}, False{}, e2))

def natAddZeroRight(+n: Nat) -> {Nat.add(n, 0n) == n : Nat}:
  match n:
    case 0n:
      {==}
    case 1n+p:
      Equal.cong(Nat, Nat, x => Nat.add(1n, x), Nat.add(p, 0n), p, natAddZeroRight(p))

def natAddAssoc(+a: Nat, +b: Nat, +c: Nat) -> {Nat.add(Nat.add(a, b), c) == Nat.add(a, Nat.add(b, c)) : Nat}:
  match a:
    case 0n:
      {==}
    case 1n+p:
      Equal.cong(Nat, Nat, x => Nat.add(1n, x), Nat.add(Nat.add(p, b), c), Nat.add(p, Nat.add(b, c)), natAddAssoc(p, b, c))

def natAddSuccRight(+a: Nat, +b: Nat) -> {Nat.add(a, Nat.add(1n, b)) == Nat.add(1n, Nat.add(a, b)) : Nat}:
  match a:
    case 0n:
      {==}
    case 1n+p:
      Equal.cong(Nat, Nat, x => Nat.add(1n, x), Nat.add(p, Nat.add(1n, b)), Nat.add(1n, Nat.add(p, b)), natAddSuccRight(p, b))

def natAddComm(+a: Nat, +b: Nat) -> {Nat.add(a, b) == Nat.add(b, a) : Nat}:
  match a:
    case 0n:
      Equal.sym(Nat, Nat.add(b, 0n), b, natAddZeroRight(b))
    case 1n+p:
      +ih = natAddComm(p, b)
      +swap = Equal.sym(Nat, Nat.add(b, Nat.add(1n, p)), Nat.add(1n, Nat.add(b, p)), natAddSuccRight(b, p))
      %swap : {Nat.add(1n, Nat.add(p, b)) == _ : Nat}
      Equal.cong(Nat, Nat, x => Nat.add(1n, x), Nat.add(p, b), Nat.add(b, p), ih)

def refusedIfNonEmpty(+xs: +List<Nat>, +cmd: Core.PlanCommand, h: {Core.test_list_count(xs) != 0n : Nat}) -> {Core.plan_by_missing(xs, cmd) == Core.PlanRefusedHitCounts{xs} : Core.PlanOutcome}:
  match xs:
    case Nil{}:
      Empty.absurd({Core.plan_by_missing(Nil{}, cmd) == Core.PlanRefusedHitCounts{Nil{}} : Core.PlanOutcome}, h({==}))
    case (+head) <> (+rest):
      {==}

def Laws.plan_refuses_missing_hit_counts(cmd, h):
  +c = cmd
  refusedIfNonEmpty(Core.missing_hit_count_ids(c), c, h)

def acceptedIfEmpty(+xs: +List<Nat>, +cmd: Core.PlanCommand, h: {Core.test_list_count(xs) == 0n : Nat}) -> {Core.plan_accepted(Core.plan_by_missing(xs, cmd)) == True{} : Bool}:
  match xs:
    case Nil{}:
      {==}
    case (+head) <> (+rest):
      Empty.absurd({False{} == True{} : Bool}, addOneNotZero(Core.test_list_count(rest), h))

def Laws.plan_accepts_when_no_missing_hit_counts(cmd, h):
  +c = cmd
  acceptedIfEmpty(Core.missing_hit_count_ids(c), c, h)

def partitionCount(+entries: +List<Core.CheckedEntry>, +index: Nat) -> {Core.checked_decision_count(Core.partition_loop(entries, index)) == Core.checked_entry_count(entries) : Nat}:
  match entries:
    case Nil{}:
      {==}
    case (+entry) <> (+rest):
      +ih = partitionCount(rest, Nat.add(index, 1n))
      Equal.cong(Nat, Nat, x => Nat.add(1n, x), Core.checked_decision_count(Core.partition_loop(rest, Nat.add(index, 1n))), Core.checked_entry_count(rest), ih)

def Laws.partition_checked_plans_length_preserved(entries):
  partitionCount(entries, 0n)

def baseAtLeaf(+base: Nat, +want: Nat, hW: {Nat.add(base, 0n) == want : Nat}) -> {base == want : Nat}:
  Equal.trans(Nat, base, Nat.add(base, 0n), want, Equal.sym(Nat, Nat.add(base, 0n), base, natAddZeroRight(base)), hW)

def failedDecisionAt(+entries: +List<Core.CheckedEntry>, +base: Nat, +query: Nat, +want: Nat, hW: {Nat.add(base, query) == want : Nat}, h: {Core.check_outcome_is_failed(Core.checked_entry_outcome(Core.checked_entry_at(entries, query))) == True{} : Bool}) -> {Core.checked_decision_at(Core.partition_loop(entries, base), query) == Core.CheckedPlanFailed{Core.checked_entry_mutant(Core.checked_entry_at(entries, query)), want, Core.check_outcome_reason(Core.checked_entry_outcome(Core.checked_entry_at(entries, query)))} : Core.CheckedPlanDecision}:
  match entries:
    case Nil{}:
      Empty.absurd({Core.checked_decision_at(Core.partition_loop(Nil{}, base), query) == Core.CheckedPlanFailed{Core.checked_entry_mutant(Core.checked_entry_at(Nil{}, query)), want, Core.check_outcome_reason(Core.checked_entry_outcome(Core.checked_entry_at(Nil{}, query)))} : Core.CheckedPlanDecision}, noFalseTrue(h))
    case Core.CheckedEntry{+mutant, +outcome} <> (+rest):
      match outcome:
        case Core.CheckPassed{}:
          match query:
            case 0n:
              Empty.absurd({Core.CheckedPlanPassed{mutant, base} == Core.CheckedPlanFailed{mutant, want, 0n} : Core.CheckedPlanDecision}, noFalseTrue(h))
            case 1n+p:
              failedDecisionAt(rest, Nat.add(base, 1n), p, want, Equal.trans(Nat, Nat.add(Nat.add(base, 1n), p), Nat.add(base, Nat.add(1n, p)), want, natAddAssoc(base, 1n, p), hW), h)
        case Core.CheckFailed{+reason}:
          match query:
            case 0n:
              +baseEq = baseAtLeaf(base, want, hW)
              %baseEq : {Core.CheckedPlanFailed{mutant, base, reason} == Core.CheckedPlanFailed{mutant, _, reason} : Core.CheckedPlanDecision}
              {==}
            case 1n+p:
              failedDecisionAt(rest, Nat.add(base, 1n), p, want, Equal.trans(Nat, Nat.add(Nat.add(base, 1n), p), Nat.add(base, Nat.add(1n, p)), want, natAddAssoc(base, 1n, p), hW), h)
        case Core.CheckIgnored{+reason}:
          match query:
            case 0n:
              Empty.absurd({Core.CheckedPlanIgnored{mutant, base, reason} == Core.CheckedPlanFailed{mutant, want, reason} : Core.CheckedPlanDecision}, noFalseTrue(h))
            case 1n+p:
              failedDecisionAt(rest, Nat.add(base, 1n), p, want, Equal.trans(Nat, Nat.add(Nat.add(base, 1n), p), Nat.add(base, Nat.add(1n, p)), want, natAddAssoc(base, 1n, p), hW), h)

def Laws.partition_checked_plans_failed_binding(entries, i, h):
  +es = entries
  +ix = i
  failedDecisionAt(es, 0n, ix, ix, {==}, h)

def ignoredDecisionAt(+entries: +List<Core.CheckedEntry>, +base: Nat, +query: Nat, +want: Nat, hW: {Nat.add(base, query) == want : Nat}, h: {Core.check_outcome_is_ignored(Core.checked_entry_outcome(Core.checked_entry_at(entries, query))) == True{} : Bool}) -> {Core.checked_decision_at(Core.partition_loop(entries, base), query) == Core.CheckedPlanIgnored{Core.checked_entry_mutant(Core.checked_entry_at(entries, query)), want, Core.check_outcome_reason(Core.checked_entry_outcome(Core.checked_entry_at(entries, query)))} : Core.CheckedPlanDecision}:
  match entries:
    case Nil{}:
      Empty.absurd({Core.checked_decision_at(Core.partition_loop(Nil{}, base), query) == Core.CheckedPlanIgnored{Core.checked_entry_mutant(Core.checked_entry_at(Nil{}, query)), want, Core.check_outcome_reason(Core.checked_entry_outcome(Core.checked_entry_at(Nil{}, query)))} : Core.CheckedPlanDecision}, noFalseTrue(h))
    case Core.CheckedEntry{+mutant, +outcome} <> (+rest):
      match outcome:
        case Core.CheckPassed{}:
          match query:
            case 0n:
              Empty.absurd({Core.CheckedPlanPassed{mutant, base} == Core.CheckedPlanIgnored{mutant, want, 0n} : Core.CheckedPlanDecision}, noFalseTrue(h))
            case 1n+p:
              ignoredDecisionAt(rest, Nat.add(base, 1n), p, want, Equal.trans(Nat, Nat.add(Nat.add(base, 1n), p), Nat.add(base, Nat.add(1n, p)), want, natAddAssoc(base, 1n, p), hW), h)
        case Core.CheckFailed{+reason}:
          match query:
            case 0n:
              Empty.absurd({Core.CheckedPlanFailed{mutant, base, reason} == Core.CheckedPlanIgnored{mutant, want, reason} : Core.CheckedPlanDecision}, noFalseTrue(h))
            case 1n+p:
              ignoredDecisionAt(rest, Nat.add(base, 1n), p, want, Equal.trans(Nat, Nat.add(Nat.add(base, 1n), p), Nat.add(base, Nat.add(1n, p)), want, natAddAssoc(base, 1n, p), hW), h)
        case Core.CheckIgnored{+reason}:
          match query:
            case 0n:
              +baseEq = baseAtLeaf(base, want, hW)
              %baseEq : {Core.CheckedPlanIgnored{mutant, base, reason} == Core.CheckedPlanIgnored{mutant, _, reason} : Core.CheckedPlanDecision}
              {==}
            case 1n+p:
              ignoredDecisionAt(rest, Nat.add(base, 1n), p, want, Equal.trans(Nat, Nat.add(Nat.add(base, 1n), p), Nat.add(base, Nat.add(1n, p)), want, natAddAssoc(base, 1n, p), hW), h)

def Laws.partition_checked_plans_ignored_binding(entries, i, h):
  +es = entries
  +ix = i
  ignoredDecisionAt(es, 0n, ix, ix, {==}, h)

def andTrueRight(+b: Bool) -> {Bool.and(b, True{}) == b : Bool}:
  match b:
    case True{}:
      {==}
    case False{}:
      {==}

def andFalseRight(+b: Bool) -> {Bool.and(b, False{}) == False{} : Bool}:
  match b:
    case True{}:
      {==}
    case False{}:
      {==}

def addIfAppend(+cond: Bool, +a: Nat, +b: Nat) -> {Core.add_if(cond, Nat.add(a, b)) == Nat.add(Core.add_if(cond, a), b) : Nat}:
  match cond:
    case True{}:
      +h1 = natAddAssoc(a, b, 1n)
      +h2 = Equal.cong(Nat, Nat, x => Nat.add(a, x), Nat.add(b, 1n), Nat.add(1n, b), natAddComm(b, 1n))
      +h3 = Equal.sym(Nat, Nat.add(Nat.add(a, 1n), b), Nat.add(a, Nat.add(1n, b)), natAddAssoc(a, 1n, b))
      Equal.trans(Nat, Nat.add(Nat.add(a, b), 1n), Nat.add(a, Nat.add(b, 1n)), Nat.add(Nat.add(a, 1n), b), h1, Equal.trans(Nat, Nat.add(a, Nat.add(b, 1n)), Nat.add(a, Nat.add(1n, b)), Nat.add(Nat.add(a, 1n), b), h2, h3))
    case False{}:
      {==}

def settOccAppend(+left: +List<Core.DominatorSettlement>, +right: +List<Core.DominatorSettlement>, +id: Nat) -> {Core.settlement_occurrences(Core.append_settlements(left, right), id) == Nat.add(Core.settlement_occurrences(left, id), Core.settlement_occurrences(right, id)) : Nat}:
  match left:
    case Nil{}:
      {==}
    case Core.DominatorSettlement{+sid, _, _, _} <> (+rest):
      +cond = Nat.is_eq(sid, id)
      +ih = settOccAppend(rest, right, id)
      +step = Equal.cong(Nat, Nat, x => Core.add_if(cond, x), Core.settlement_occurrences(Core.append_settlements(rest, right), id), Nat.add(Core.settlement_occurrences(rest, id), Core.settlement_occurrences(right, id)), ih)
      Equal.trans(Nat, Core.add_if(cond, Core.settlement_occurrences(Core.append_settlements(rest, right), id)), Core.add_if(cond, Nat.add(Core.settlement_occurrences(rest, id), Core.settlement_occurrences(right, id))), Nat.add(Core.add_if(cond, Core.settlement_occurrences(rest, id)), Core.settlement_occurrences(right, id)), step, addIfAppend(cond, Core.settlement_occurrences(rest, id), Core.settlement_occurrences(right, id)))

def kindOccAppend(+left: +List<Core.DominatorSettlement>, +right: +List<Core.DominatorSettlement>, +id: Nat, +kind_tok: Nat) -> {Core.settlement_kind_count_loop(Core.append_settlements(left, right), id, kind_tok) == Nat.add(Core.settlement_kind_count_loop(left, id, kind_tok), Core.settlement_kind_count_loop(right, id, kind_tok)) : Nat}:
  match left:
    case Nil{}:
      {==}
    case Core.DominatorSettlement{+sid, +skind, _, _} <> (+rest):
      +cond = Bool.and(Nat.is_eq(sid, id), Nat.is_eq(Core.settlement_kind_tag(skind), kind_tok))
      +ih = kindOccAppend(rest, right, id, kind_tok)
      +step = Equal.cong(Nat, Nat, x => Core.add_if(cond, x), Core.settlement_kind_count_loop(Core.append_settlements(rest, right), id, kind_tok), Nat.add(Core.settlement_kind_count_loop(rest, id, kind_tok), Core.settlement_kind_count_loop(right, id, kind_tok)), ih)
      Equal.trans(Nat, Core.add_if(cond, Core.settlement_kind_count_loop(Core.append_settlements(rest, right), id, kind_tok)), Core.add_if(cond, Nat.add(Core.settlement_kind_count_loop(rest, id, kind_tok), Core.settlement_kind_count_loop(right, id, kind_tok))), Nat.add(Core.add_if(cond, Core.settlement_kind_count_loop(rest, id, kind_tok)), Core.settlement_kind_count_loop(right, id, kind_tok)), step, addIfAppend(cond, Core.settlement_kind_count_loop(rest, id, kind_tok), Core.settlement_kind_count_loop(right, id, kind_tok)))

def kindStatusOccAppend(+left: +List<Core.DominatorSettlement>, +right: +List<Core.DominatorSettlement>, +id: Nat, +kind_tok: Nat, +status_tok: Nat) -> {Core.settlement_kind_status_count_loop(Core.append_settlements(left, right), id, kind_tok, status_tok) == Nat.add(Core.settlement_kind_status_count_loop(left, id, kind_tok, status_tok), Core.settlement_kind_status_count_loop(right, id, kind_tok, status_tok)) : Nat}:
  match left:
    case Nil{}:
      {==}
    case Core.DominatorSettlement{+sid, +skind, +sstatus, _} <> (+rest):
      +cond = Bool.and(Nat.is_eq(sid, id), Bool.and(Nat.is_eq(Core.settlement_kind_tag(skind), kind_tok), Nat.is_eq(Core.status_tag(sstatus), status_tok)))
      +ih = kindStatusOccAppend(rest, right, id, kind_tok, status_tok)
      +step = Equal.cong(Nat, Nat, x => Core.add_if(cond, x), Core.settlement_kind_status_count_loop(Core.append_settlements(rest, right), id, kind_tok, status_tok), Nat.add(Core.settlement_kind_status_count_loop(rest, id, kind_tok, status_tok), Core.settlement_kind_status_count_loop(right, id, kind_tok, status_tok)), ih)
      Equal.trans(Nat, Core.add_if(cond, Core.settlement_kind_status_count_loop(Core.append_settlements(rest, right), id, kind_tok, status_tok)), Core.add_if(cond, Nat.add(Core.settlement_kind_status_count_loop(rest, id, kind_tok, status_tok), Core.settlement_kind_status_count_loop(right, id, kind_tok, status_tok))), Nat.add(Core.add_if(cond, Core.settlement_kind_status_count_loop(rest, id, kind_tok, status_tok)), Core.settlement_kind_status_count_loop(right, id, kind_tok, status_tok)), step, addIfAppend(cond, Core.settlement_kind_status_count_loop(rest, id, kind_tok, status_tok), Core.settlement_kind_status_count_loop(right, id, kind_tok, status_tok)))

def kindReasonOccAppend(+left: +List<Core.DominatorSettlement>, +right: +List<Core.DominatorSettlement>, +id: Nat, +kind_tok: Nat, +reason: Nat) -> {Core.settlement_kind_reason_count_loop(Core.append_settlements(left, right), id, kind_tok, reason) == Nat.add(Core.settlement_kind_reason_count_loop(left, id, kind_tok, reason), Core.settlement_kind_reason_count_loop(right, id, kind_tok, reason)) : Nat}:
  match left:
    case Nil{}:
      {==}
    case Core.DominatorSettlement{+sid, +skind, _, +sreason} <> (+rest):
      +cond = Bool.and(Nat.is_eq(sid, id), Bool.and(Nat.is_eq(Core.settlement_kind_tag(skind), kind_tok), Nat.is_eq(sreason, reason)))
      +ih = kindReasonOccAppend(rest, right, id, kind_tok, reason)
      +step = Equal.cong(Nat, Nat, x => Core.add_if(cond, x), Core.settlement_kind_reason_count_loop(Core.append_settlements(rest, right), id, kind_tok, reason), Nat.add(Core.settlement_kind_reason_count_loop(rest, id, kind_tok, reason), Core.settlement_kind_reason_count_loop(right, id, kind_tok, reason)), ih)
      Equal.trans(Nat, Core.add_if(cond, Core.settlement_kind_reason_count_loop(Core.append_settlements(rest, right), id, kind_tok, reason)), Core.add_if(cond, Nat.add(Core.settlement_kind_reason_count_loop(rest, id, kind_tok, reason), Core.settlement_kind_reason_count_loop(right, id, kind_tok, reason))), Nat.add(Core.add_if(cond, Core.settlement_kind_reason_count_loop(rest, id, kind_tok, reason)), Core.settlement_kind_reason_count_loop(right, id, kind_tok, reason)), step, addIfAppend(cond, Core.settlement_kind_reason_count_loop(rest, id, kind_tok, reason), Core.settlement_kind_reason_count_loop(right, id, kind_tok, reason)))

def remOcc(+entries: +List<Core.ResultEntry>, +id: Nat) -> {Core.settlement_occurrences(Core.remembered_settlements_loop(entries), id) == Core.entry_occurrences(entries, id) : Nat}:
  match entries:
    case Nil{}:
      {==}
    case Core.ResultEntry{+eid, +status, +reason} <> (+rest):
      Equal.cong(Nat, Nat, x => Core.add_if(Nat.is_eq(eid, id), x), Core.settlement_occurrences(Core.remembered_settlements_loop(rest), id), Core.entry_occurrences(rest, id), remOcc(rest, id))

def earlyOcc(+entries: +List<Core.ResultEntry>, +id: Nat) -> {Core.settlement_occurrences(Core.early_settlements_loop(entries), id) == Core.entry_occurrences(entries, id) : Nat}:
  match entries:
    case Nil{}:
      {==}
    case Core.ResultEntry{+eid, +status, +reason} <> (+rest):
      Equal.cong(Nat, Nat, x => Core.add_if(Nat.is_eq(eid, id), x), Core.settlement_occurrences(Core.early_settlements_loop(rest), id), Core.entry_occurrences(rest, id), earlyOcc(rest, id))

def checkedSingleOcc(+entry: Core.ResultEntry, +id: Nat) -> {Core.settlement_occurrences(Core.checked_settlement_list(entry), id) == Core.add_if(Bool.and(Nat.is_eq(Core.result_entry_id(entry), id), Bool.not(Nat.is_eq(Core.status_tag(Core.result_entry_status(entry)), 0n))), 0n) : Nat}:
  match entry:
    case Core.ResultEntry{+eid, +status, +reason}:
      match status:
        case Core.StatusPending{}:
          +eq = Equal.sym(Bool, Bool.and(Nat.is_eq(eid, id), False{}), False{}, andFalseRight(Nat.is_eq(eid, id)))
          %eq : {0n == Core.add_if(_, 0n) : Nat}
          {==}
        case Core.StatusKilled{}:
          %Equal.sym(Bool, Bool.and(Nat.is_eq(eid, id), True{}), Nat.is_eq(eid, id), andTrueRight(Nat.is_eq(eid, id))) : {Core.add_if(Nat.is_eq(eid, id), 0n) == Core.add_if(_, 0n) : Nat}
          {==}
        case Core.StatusSurvived{}:
          %Equal.sym(Bool, Bool.and(Nat.is_eq(eid, id), True{}), Nat.is_eq(eid, id), andTrueRight(Nat.is_eq(eid, id))) : {Core.add_if(Nat.is_eq(eid, id), 0n) == Core.add_if(_, 0n) : Nat}
          {==}
        case Core.StatusTimeout{}:
          %Equal.sym(Bool, Bool.and(Nat.is_eq(eid, id), True{}), Nat.is_eq(eid, id), andTrueRight(Nat.is_eq(eid, id))) : {Core.add_if(Nat.is_eq(eid, id), 0n) == Core.add_if(_, 0n) : Nat}
          {==}
        case Core.StatusNoCoverage{}:
          %Equal.sym(Bool, Bool.and(Nat.is_eq(eid, id), True{}), Nat.is_eq(eid, id), andTrueRight(Nat.is_eq(eid, id))) : {Core.add_if(Nat.is_eq(eid, id), 0n) == Core.add_if(_, 0n) : Nat}
          {==}
        case Core.StatusCompileError{}:
          %Equal.sym(Bool, Bool.and(Nat.is_eq(eid, id), True{}), Nat.is_eq(eid, id), andTrueRight(Nat.is_eq(eid, id))) : {Core.add_if(Nat.is_eq(eid, id), 0n) == Core.add_if(_, 0n) : Nat}
          {==}
        case Core.StatusRuntimeError{}:
          %Equal.sym(Bool, Bool.and(Nat.is_eq(eid, id), True{}), Nat.is_eq(eid, id), andTrueRight(Nat.is_eq(eid, id))) : {Core.add_if(Nat.is_eq(eid, id), 0n) == Core.add_if(_, 0n) : Nat}
          {==}
        case Core.StatusIgnored{}:
          %Equal.sym(Bool, Bool.and(Nat.is_eq(eid, id), True{}), Nat.is_eq(eid, id), andTrueRight(Nat.is_eq(eid, id))) : {Core.add_if(Nat.is_eq(eid, id), 0n) == Core.add_if(_, 0n) : Nat}
          {==}

def checkedOcc(+entries: +List<Core.ResultEntry>, +id: Nat) -> {Core.settlement_occurrences(Core.checked_settlements_loop(entries), id) == Core.settled_entry_occurrences(entries, id) : Nat}:
  match entries:
    case Nil{}:
      {==}
    case Core.ResultEntry{+eid, +status, +reason} <> (+rest):
      +cond = Bool.and(Nat.is_eq(eid, id), Bool.not(Nat.is_eq(Core.status_tag(status), 0n)))
      +ih = checkedOcc(rest, id)
      +single = checkedSingleOcc(Core.ResultEntry{eid, status, reason}, id)
      +concat = settOccAppend(Core.checked_settlement_list(Core.ResultEntry{eid, status, reason}), Core.checked_settlements_loop(rest), id)
      +c1 = Equal.cong(Nat, Nat, x => Nat.add(x, Core.settlement_occurrences(Core.checked_settlements_loop(rest), id)), Core.settlement_occurrences(Core.checked_settlement_list(Core.ResultEntry{eid, status, reason}), id), Core.add_if(cond, 0n), single)
      +c2 = Equal.cong(Nat, Nat, x => Nat.add(Core.add_if(cond, 0n), x), Core.settlement_occurrences(Core.checked_settlements_loop(rest), id), Core.settled_entry_occurrences(rest, id), ih)
      +c3 = Equal.sym(Nat, Core.add_if(cond, Nat.add(0n, Core.settled_entry_occurrences(rest, id))), Nat.add(Core.add_if(cond, 0n), Core.settled_entry_occurrences(rest, id)), addIfAppend(cond, 0n, Core.settled_entry_occurrences(rest, id)))
      +toD = Equal.trans(Nat, Core.settlement_occurrences(Core.append_settlements(Core.checked_settlement_list(Core.ResultEntry{eid, status, reason}), Core.checked_settlements_loop(rest)), id), Nat.add(Core.settlement_occurrences(Core.checked_settlement_list(Core.ResultEntry{eid, status, reason}), id), Core.settlement_occurrences(Core.checked_settlements_loop(rest), id)), Nat.add(Core.add_if(cond, 0n), Core.settled_entry_occurrences(rest, id)), concat, Equal.trans(Nat, Nat.add(Core.settlement_occurrences(Core.checked_settlement_list(Core.ResultEntry{eid, status, reason}), id), Core.settlement_occurrences(Core.checked_settlements_loop(rest), id)), Nat.add(Core.add_if(cond, 0n), Core.settlement_occurrences(Core.checked_settlements_loop(rest), id)), Nat.add(Core.add_if(cond, 0n), Core.settled_entry_occurrences(rest, id)), c1, c2))
      Equal.trans(Nat, Core.settlement_occurrences(Core.append_settlements(Core.checked_settlement_list(Core.ResultEntry{eid, status, reason}), Core.checked_settlements_loop(rest)), id), Nat.add(Core.add_if(cond, 0n), Core.settled_entry_occurrences(rest, id)), Core.add_if(cond, Core.settled_entry_occurrences(rest, id)), toD, c3)

def Laws.settlements_conservation_by_id(remembered, early, checked, id):
  +rm = remembered
  +er = early
  +ck = checked
  +i = id
  +a1 = settOccAppend(Core.remembered_settlements_loop(rm), Core.append_settlements(Core.early_settlements_loop(er), Core.checked_settlements_loop(ck)), i)
  +a2 = settOccAppend(Core.early_settlements_loop(er), Core.checked_settlements_loop(ck), i)
  +remOccEq = remOcc(rm, i)
  +earlyOccEq = earlyOcc(er, i)
  +checkedOccEq = checkedOcc(ck, i)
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

def ignoredMatches(+results: +List<Core.ResultEntry>, +reason: Nat) -> {Core.ignored_reason_count_loop(results, reason) == Core.entry_status_reason_count_loop(results, Core.status_tag(Core.StatusIgnored{}), reason) : Nat}:
  match results:
    case Nil{}:
      {==}
    case Core.ResultEntry{+eid, +status, +ereason} <> (+rest):
      match status:
        case Core.StatusIgnored{}:
          Equal.cong(Nat, Nat, x => Core.add_if(Nat.is_eq(ereason, reason), x), Core.ignored_reason_count_loop(rest, reason), Core.entry_status_reason_count_loop(rest, Core.status_tag(Core.StatusIgnored{}), reason), ignoredMatches(rest, reason))
        case Core.StatusPending{}:
          ignoredMatches(rest, reason)
        case Core.StatusKilled{}:
          ignoredMatches(rest, reason)
        case Core.StatusSurvived{}:
          ignoredMatches(rest, reason)
        case Core.StatusTimeout{}:
          ignoredMatches(rest, reason)
        case Core.StatusNoCoverage{}:
          ignoredMatches(rest, reason)
        case Core.StatusCompileError{}:
          ignoredMatches(rest, reason)
        case Core.StatusRuntimeError{}:
          ignoredMatches(rest, reason)

def Laws.ignored_reason_count_matches_status_and_reason(results, reason):
  +rs = results
  +r = reason
  ignoredMatches(rs, r)

def remKindStatusOcc(+entries: +List<Core.ResultEntry>, +id: Nat, +status_tok: Nat) -> {Core.settlement_kind_status_count_loop(Core.remembered_settlements_loop(entries), id, 4n, status_tok) == Core.entry_status_match_loop(entries, id, status_tok) : Nat}:
  match entries:
    case Nil{}:
      {==}
    case Core.ResultEntry{+eid, +estatus, +ereason} <> (+rest):
      Equal.cong(Nat, Nat, x => Core.add_if(Bool.and(Nat.is_eq(eid, id), Nat.is_eq(Core.status_tag(estatus), status_tok)), x), Core.settlement_kind_status_count_loop(Core.remembered_settlements_loop(rest), id, 4n, status_tok), Core.entry_status_match_loop(rest, id, status_tok), remKindStatusOcc(rest, id, status_tok))

def earlyNoRememberedStatus(+entries: +List<Core.ResultEntry>, +id: Nat, +status_tok: Nat) -> {Core.settlement_kind_status_count_loop(Core.early_settlements_loop(entries), id, 4n, status_tok) == 0n : Nat}:
  match entries:
    case Nil{}:
      {==}
    case Core.ResultEntry{+eid, +estatus, +ereason} <> (+rest):
      %Equal.sym(Bool, Bool.and(Nat.is_eq(eid, id), False{}), False{}, andFalseRight(Nat.is_eq(eid, id))) : {Core.add_if(_, Core.settlement_kind_status_count_loop(Core.early_settlements_loop(rest), id, 4n, status_tok)) == 0n : Nat}
      earlyNoRememberedStatus(rest, id, status_tok)

def checkedSingleNoRememberedStatus(+entry: Core.ResultEntry, +id: Nat, +status_tok: Nat) -> {Core.settlement_kind_status_count_loop(Core.checked_settlement_list(entry), id, 4n, status_tok) == 0n : Nat}:
  match entry:
    case Core.ResultEntry{+eid, +estatus, +ereason}:
      match estatus:
        case Core.StatusPending{}:
          {==}
        case Core.StatusKilled{}:
          %Equal.sym(Bool, Bool.and(Nat.is_eq(eid, id), False{}), False{}, andFalseRight(Nat.is_eq(eid, id))) : {Core.add_if(_, 0n) == 0n : Nat}
          {==}
        case Core.StatusSurvived{}:
          %Equal.sym(Bool, Bool.and(Nat.is_eq(eid, id), False{}), False{}, andFalseRight(Nat.is_eq(eid, id))) : {Core.add_if(_, 0n) == 0n : Nat}
          {==}
        case Core.StatusTimeout{}:
          %Equal.sym(Bool, Bool.and(Nat.is_eq(eid, id), False{}), False{}, andFalseRight(Nat.is_eq(eid, id))) : {Core.add_if(_, 0n) == 0n : Nat}
          {==}
        case Core.StatusNoCoverage{}:
          %Equal.sym(Bool, Bool.and(Nat.is_eq(eid, id), False{}), False{}, andFalseRight(Nat.is_eq(eid, id))) : {Core.add_if(_, 0n) == 0n : Nat}
          {==}
        case Core.StatusCompileError{}:
          %Equal.sym(Bool, Bool.and(Nat.is_eq(eid, id), False{}), False{}, andFalseRight(Nat.is_eq(eid, id))) : {Core.add_if(_, 0n) == 0n : Nat}
          {==}
        case Core.StatusRuntimeError{}:
          %Equal.sym(Bool, Bool.and(Nat.is_eq(eid, id), False{}), False{}, andFalseRight(Nat.is_eq(eid, id))) : {Core.add_if(_, 0n) == 0n : Nat}
          {==}
        case Core.StatusIgnored{}:
          %Equal.sym(Bool, Bool.and(Nat.is_eq(eid, id), False{}), False{}, andFalseRight(Nat.is_eq(eid, id))) : {Core.add_if(_, 0n) == 0n : Nat}
          {==}

def checkedNoRememberedStatus(+entries: +List<Core.ResultEntry>, +id: Nat, +status_tok: Nat) -> {Core.settlement_kind_status_count_loop(Core.checked_settlements_loop(entries), id, 4n, status_tok) == 0n : Nat}:
  match entries:
    case Nil{}:
      {==}
    case Core.ResultEntry{+eid, +estatus, +ereason} <> (+rest):
      +entry : Core.ResultEntry = Core.ResultEntry{eid, estatus, ereason}
      +concat = kindStatusOccAppend(Core.checked_settlement_list(entry), Core.checked_settlements_loop(rest), id, 4n, status_tok)
      +single = checkedSingleNoRememberedStatus(entry, id, status_tok)
      +ih = checkedNoRememberedStatus(rest, id, status_tok)
      +s1 = Equal.cong(Nat, Nat, x => Nat.add(x, Core.settlement_kind_status_count_loop(Core.checked_settlements_loop(rest), id, 4n, status_tok)), Core.settlement_kind_status_count_loop(Core.checked_settlement_list(entry), id, 4n, status_tok), 0n, single)
      +s2 = Equal.cong(Nat, Nat, x => Nat.add(0n, x), Core.settlement_kind_status_count_loop(Core.checked_settlements_loop(rest), id, 4n, status_tok), 0n, ih)
      Equal.trans(Nat, Core.settlement_kind_status_count_loop(Core.append_settlements(Core.checked_settlement_list(entry), Core.checked_settlements_loop(rest)), id, 4n, status_tok), Nat.add(Core.settlement_kind_status_count_loop(Core.checked_settlement_list(entry), id, 4n, status_tok), Core.settlement_kind_status_count_loop(Core.checked_settlements_loop(rest), id, 4n, status_tok)), Nat.add(0n, 0n), concat, Equal.trans(Nat, Nat.add(Core.settlement_kind_status_count_loop(Core.checked_settlement_list(entry), id, 4n, status_tok), Core.settlement_kind_status_count_loop(Core.checked_settlements_loop(rest), id, 4n, status_tok)), Nat.add(0n, Core.settlement_kind_status_count_loop(Core.checked_settlements_loop(rest), id, 4n, status_tok)), Nat.add(0n, 0n), s1, s2))

def Laws.settlements_remembered_kind_and_status(remembered, early, checked, id, status):
  +rm = remembered
  +er = early
  +ck = checked
  +i = id
  +st = Core.status_tag(status)
  +a1 = kindStatusOccAppend(Core.remembered_settlements_loop(rm), Core.append_settlements(Core.early_settlements_loop(er), Core.checked_settlements_loop(ck)), i, 4n, st)
  +a2 = kindStatusOccAppend(Core.early_settlements_loop(er), Core.checked_settlements_loop(ck), i, 4n, st)
  +mid = Equal.cong(Nat, Nat, x => Nat.add(Core.settlement_kind_status_count_loop(Core.remembered_settlements_loop(rm), i, 4n, st), x), Core.settlement_kind_status_count_loop(Core.append_settlements(Core.early_settlements_loop(er), Core.checked_settlements_loop(ck)), i, 4n, st), Nat.add(Core.settlement_kind_status_count_loop(Core.early_settlements_loop(er), i, 4n, st), Core.settlement_kind_status_count_loop(Core.checked_settlements_loop(ck), i, 4n, st)), a2)
  +ab = Equal.trans(Nat, Core.settlement_kind_status_count_loop(Core.append_settlements(Core.remembered_settlements_loop(rm), Core.append_settlements(Core.early_settlements_loop(er), Core.checked_settlements_loop(ck))), i, 4n, st), Nat.add(Core.settlement_kind_status_count_loop(Core.remembered_settlements_loop(rm), i, 4n, st), Core.settlement_kind_status_count_loop(Core.append_settlements(Core.early_settlements_loop(er), Core.checked_settlements_loop(ck)), i, 4n, st)), Nat.add(Core.settlement_kind_status_count_loop(Core.remembered_settlements_loop(rm), i, 4n, st), Nat.add(Core.settlement_kind_status_count_loop(Core.early_settlements_loop(er), i, 4n, st), Core.settlement_kind_status_count_loop(Core.checked_settlements_loop(ck), i, 4n, st))), a1, mid)
  +pRem = remKindStatusOcc(rm, i, st)
  +zEarly = earlyNoRememberedStatus(er, i, st)
  +zChecked = checkedNoRememberedStatus(ck, i, st)
  +c1 = Equal.cong(Nat, Nat, x => Nat.add(x, Nat.add(Core.settlement_kind_status_count_loop(Core.early_settlements_loop(er), i, 4n, st), Core.settlement_kind_status_count_loop(Core.checked_settlements_loop(ck), i, 4n, st))), Core.settlement_kind_status_count_loop(Core.remembered_settlements_loop(rm), i, 4n, st), Core.entry_status_match_loop(rm, i, st), pRem)
  +c2 = Equal.cong(Nat, Nat, x => Nat.add(Core.entry_status_match_loop(rm, i, st), Nat.add(x, Core.settlement_kind_status_count_loop(Core.checked_settlements_loop(ck), i, 4n, st))), Core.settlement_kind_status_count_loop(Core.early_settlements_loop(er), i, 4n, st), 0n, zEarly)
  +c3 = Equal.cong(Nat, Nat, x => Nat.add(Core.entry_status_match_loop(rm, i, st), Nat.add(0n, x)), Core.settlement_kind_status_count_loop(Core.checked_settlements_loop(ck), i, 4n, st), 0n, zChecked)
  +toZero = Equal.trans(Nat, Nat.add(Core.settlement_kind_status_count_loop(Core.remembered_settlements_loop(rm), i, 4n, st), Nat.add(Core.settlement_kind_status_count_loop(Core.early_settlements_loop(er), i, 4n, st), Core.settlement_kind_status_count_loop(Core.checked_settlements_loop(ck), i, 4n, st))), Nat.add(Core.entry_status_match_loop(rm, i, st), Nat.add(Core.settlement_kind_status_count_loop(Core.early_settlements_loop(er), i, 4n, st), Core.settlement_kind_status_count_loop(Core.checked_settlements_loop(ck), i, 4n, st))), Nat.add(Core.entry_status_match_loop(rm, i, st), Nat.add(0n, 0n)), c1, Equal.trans(Nat, Nat.add(Core.entry_status_match_loop(rm, i, st), Nat.add(Core.settlement_kind_status_count_loop(Core.early_settlements_loop(er), i, 4n, st), Core.settlement_kind_status_count_loop(Core.checked_settlements_loop(ck), i, 4n, st))), Nat.add(Core.entry_status_match_loop(rm, i, st), Nat.add(0n, Core.settlement_kind_status_count_loop(Core.checked_settlements_loop(ck), i, 4n, st))), Nat.add(Core.entry_status_match_loop(rm, i, st), Nat.add(0n, 0n)), c2, c3))
  Equal.trans(Nat, Core.settlement_kind_status_occurrences(Core.settlements_of(rm, er, ck), i, Core.SettlementRemembered{}, status), Nat.add(Core.entry_status_match_loop(rm, i, st), Nat.add(0n, 0n)), Core.entry_status_match_loop(rm, i, st), Equal.trans(Nat, Core.settlement_kind_status_occurrences(Core.settlements_of(rm, er, ck), i, Core.SettlementRemembered{}, status), Nat.add(Core.settlement_kind_status_count_loop(Core.remembered_settlements_loop(rm), i, 4n, st), Nat.add(Core.settlement_kind_status_count_loop(Core.early_settlements_loop(er), i, 4n, st), Core.settlement_kind_status_count_loop(Core.checked_settlements_loop(ck), i, 4n, st))), Nat.add(Core.entry_status_match_loop(rm, i, st), Nat.add(0n, 0n)), ab, toZero), natAddZeroRight(Core.entry_status_match_loop(rm, i, st)))

def earlyKindOcc(+entries: +List<Core.ResultEntry>, +id: Nat) -> {Core.settlement_kind_count_loop(Core.early_settlements_loop(entries), id, 2n) == Core.entry_occurrences(entries, id) : Nat}:
  match entries:
    case Nil{}:
      {==}
    case Core.ResultEntry{+eid, +estatus, +ereason} <> (+rest):
      +h1 = Equal.cong(Bool, Nat, x => Core.add_if(x, Core.settlement_kind_count_loop(Core.early_settlements_loop(rest), id, 2n)), Bool.and(Nat.is_eq(eid, id), True{}), Nat.is_eq(eid, id), andTrueRight(Nat.is_eq(eid, id)))
      +h2 = Equal.cong(Nat, Nat, x => Core.add_if(Nat.is_eq(eid, id), x), Core.settlement_kind_count_loop(Core.early_settlements_loop(rest), id, 2n), Core.entry_occurrences(rest, id), earlyKindOcc(rest, id))
      Equal.trans(Nat, Core.add_if(Bool.and(Nat.is_eq(eid, id), True{}), Core.settlement_kind_count_loop(Core.early_settlements_loop(rest), id, 2n)), Core.add_if(Nat.is_eq(eid, id), Core.settlement_kind_count_loop(Core.early_settlements_loop(rest), id, 2n)), Core.add_if(Nat.is_eq(eid, id), Core.entry_occurrences(rest, id)), h1, h2)

def rememberedNoIgnoredAtPlanKind(+entries: +List<Core.ResultEntry>, +id: Nat) -> {Core.settlement_kind_count_loop(Core.remembered_settlements_loop(entries), id, 2n) == 0n : Nat}:
  match entries:
    case Nil{}:
      {==}
    case Core.ResultEntry{+eid, +estatus, +ereason} <> (+rest):
      %Equal.sym(Bool, Bool.and(Nat.is_eq(eid, id), False{}), False{}, andFalseRight(Nat.is_eq(eid, id))) : {Core.add_if(_, Core.settlement_kind_count_loop(Core.remembered_settlements_loop(rest), id, 2n)) == 0n : Nat}
      rememberedNoIgnoredAtPlanKind(rest, id)

def checkedSingleNoIgnoredAtPlanKind(+entry: Core.ResultEntry, +id: Nat) -> {Core.settlement_kind_count_loop(Core.checked_settlement_list(entry), id, 2n) == 0n : Nat}:
  match entry:
    case Core.ResultEntry{+eid, +estatus, +ereason}:
      match estatus:
        case Core.StatusPending{}:
          {==}
        case Core.StatusKilled{}:
          %Equal.sym(Bool, Bool.and(Nat.is_eq(eid, id), False{}), False{}, andFalseRight(Nat.is_eq(eid, id))) : {Core.add_if(_, 0n) == 0n : Nat}
          {==}
        case Core.StatusSurvived{}:
          %Equal.sym(Bool, Bool.and(Nat.is_eq(eid, id), False{}), False{}, andFalseRight(Nat.is_eq(eid, id))) : {Core.add_if(_, 0n) == 0n : Nat}
          {==}
        case Core.StatusTimeout{}:
          %Equal.sym(Bool, Bool.and(Nat.is_eq(eid, id), False{}), False{}, andFalseRight(Nat.is_eq(eid, id))) : {Core.add_if(_, 0n) == 0n : Nat}
          {==}
        case Core.StatusNoCoverage{}:
          %Equal.sym(Bool, Bool.and(Nat.is_eq(eid, id), False{}), False{}, andFalseRight(Nat.is_eq(eid, id))) : {Core.add_if(_, 0n) == 0n : Nat}
          {==}
        case Core.StatusCompileError{}:
          %Equal.sym(Bool, Bool.and(Nat.is_eq(eid, id), False{}), False{}, andFalseRight(Nat.is_eq(eid, id))) : {Core.add_if(_, 0n) == 0n : Nat}
          {==}
        case Core.StatusRuntimeError{}:
          %Equal.sym(Bool, Bool.and(Nat.is_eq(eid, id), False{}), False{}, andFalseRight(Nat.is_eq(eid, id))) : {Core.add_if(_, 0n) == 0n : Nat}
          {==}
        case Core.StatusIgnored{}:
          %Equal.sym(Bool, Bool.and(Nat.is_eq(eid, id), False{}), False{}, andFalseRight(Nat.is_eq(eid, id))) : {Core.add_if(_, 0n) == 0n : Nat}
          {==}

def checkedNoIgnoredAtPlanKind(+entries: +List<Core.ResultEntry>, +id: Nat) -> {Core.settlement_kind_count_loop(Core.checked_settlements_loop(entries), id, 2n) == 0n : Nat}:
  match entries:
    case Nil{}:
      {==}
    case Core.ResultEntry{+eid, +estatus, +ereason} <> (+rest):
      +entry : Core.ResultEntry = Core.ResultEntry{eid, estatus, ereason}
      +concat = kindOccAppend(Core.checked_settlement_list(entry), Core.checked_settlements_loop(rest), id, 2n)
      +single = checkedSingleNoIgnoredAtPlanKind(entry, id)
      +ih = checkedNoIgnoredAtPlanKind(rest, id)
      +s1 = Equal.cong(Nat, Nat, x => Nat.add(x, Core.settlement_kind_count_loop(Core.checked_settlements_loop(rest), id, 2n)), Core.settlement_kind_count_loop(Core.checked_settlement_list(entry), id, 2n), 0n, single)
      +s2 = Equal.cong(Nat, Nat, x => Nat.add(0n, x), Core.settlement_kind_count_loop(Core.checked_settlements_loop(rest), id, 2n), 0n, ih)
      Equal.trans(Nat, Core.settlement_kind_count_loop(Core.append_settlements(Core.checked_settlement_list(entry), Core.checked_settlements_loop(rest)), id, 2n), Nat.add(Core.settlement_kind_count_loop(Core.checked_settlement_list(entry), id, 2n), Core.settlement_kind_count_loop(Core.checked_settlements_loop(rest), id, 2n)), Nat.add(0n, 0n), concat, Equal.trans(Nat, Nat.add(Core.settlement_kind_count_loop(Core.checked_settlement_list(entry), id, 2n), Core.settlement_kind_count_loop(Core.checked_settlements_loop(rest), id, 2n)), Nat.add(0n, Core.settlement_kind_count_loop(Core.checked_settlements_loop(rest), id, 2n)), Nat.add(0n, 0n), s1, s2))

def Laws.settlements_early_ignored_at_plan(remembered, early, checked, id):
  +rm = remembered
  +er = early
  +ck = checked
  +i = id
  +a1 = kindOccAppend(Core.remembered_settlements_loop(rm), Core.append_settlements(Core.early_settlements_loop(er), Core.checked_settlements_loop(ck)), i, 2n)
  +a2 = kindOccAppend(Core.early_settlements_loop(er), Core.checked_settlements_loop(ck), i, 2n)
  +mid = Equal.cong(Nat, Nat, x => Nat.add(Core.settlement_kind_count_loop(Core.remembered_settlements_loop(rm), i, 2n), x), Core.settlement_kind_count_loop(Core.append_settlements(Core.early_settlements_loop(er), Core.checked_settlements_loop(ck)), i, 2n), Nat.add(Core.settlement_kind_count_loop(Core.early_settlements_loop(er), i, 2n), Core.settlement_kind_count_loop(Core.checked_settlements_loop(ck), i, 2n)), a2)
  +ab = Equal.trans(Nat, Core.settlement_kind_count_loop(Core.append_settlements(Core.remembered_settlements_loop(rm), Core.append_settlements(Core.early_settlements_loop(er), Core.checked_settlements_loop(ck))), i, 2n), Nat.add(Core.settlement_kind_count_loop(Core.remembered_settlements_loop(rm), i, 2n), Core.settlement_kind_count_loop(Core.append_settlements(Core.early_settlements_loop(er), Core.checked_settlements_loop(ck)), i, 2n)), Nat.add(Core.settlement_kind_count_loop(Core.remembered_settlements_loop(rm), i, 2n), Nat.add(Core.settlement_kind_count_loop(Core.early_settlements_loop(er), i, 2n), Core.settlement_kind_count_loop(Core.checked_settlements_loop(ck), i, 2n))), a1, mid)
  +pEarly = earlyKindOcc(er, i)
  +zRem = rememberedNoIgnoredAtPlanKind(rm, i)
  +zChecked = checkedNoIgnoredAtPlanKind(ck, i)
  +c1 = Equal.cong(Nat, Nat, x => Nat.add(x, Nat.add(Core.settlement_kind_count_loop(Core.early_settlements_loop(er), i, 2n), Core.settlement_kind_count_loop(Core.checked_settlements_loop(ck), i, 2n))), Core.settlement_kind_count_loop(Core.remembered_settlements_loop(rm), i, 2n), 0n, zRem)
  +c2 = Equal.cong(Nat, Nat, x => Nat.add(0n, Nat.add(x, Core.settlement_kind_count_loop(Core.checked_settlements_loop(ck), i, 2n))), Core.settlement_kind_count_loop(Core.early_settlements_loop(er), i, 2n), Core.entry_occurrences(er, i), pEarly)
  +c3 = Equal.cong(Nat, Nat, x => Nat.add(0n, Nat.add(Core.entry_occurrences(er, i), x)), Core.settlement_kind_count_loop(Core.checked_settlements_loop(ck), i, 2n), 0n, zChecked)
  +toC = Equal.trans(Nat, Nat.add(Core.settlement_kind_count_loop(Core.remembered_settlements_loop(rm), i, 2n), Nat.add(Core.settlement_kind_count_loop(Core.early_settlements_loop(er), i, 2n), Core.settlement_kind_count_loop(Core.checked_settlements_loop(ck), i, 2n))), Nat.add(0n, Nat.add(Core.settlement_kind_count_loop(Core.early_settlements_loop(er), i, 2n), Core.settlement_kind_count_loop(Core.checked_settlements_loop(ck), i, 2n))), Nat.add(0n, Nat.add(Core.entry_occurrences(er, i), 0n)), c1, Equal.trans(Nat, Nat.add(0n, Nat.add(Core.settlement_kind_count_loop(Core.early_settlements_loop(er), i, 2n), Core.settlement_kind_count_loop(Core.checked_settlements_loop(ck), i, 2n))), Nat.add(0n, Nat.add(Core.entry_occurrences(er, i), Core.settlement_kind_count_loop(Core.checked_settlements_loop(ck), i, 2n))), Nat.add(0n, Nat.add(Core.entry_occurrences(er, i), 0n)), c2, c3))
  Equal.trans(Nat, Core.settlement_kind_occurrences(Core.settlements_of(rm, er, ck), i, Core.SettlementIgnoredAtPlan{}), Nat.add(0n, Nat.add(Core.entry_occurrences(er, i), 0n)), Core.entry_occurrences(er, i), Equal.trans(Nat, Core.settlement_kind_occurrences(Core.settlements_of(rm, er, ck), i, Core.SettlementIgnoredAtPlan{}), Nat.add(Core.settlement_kind_count_loop(Core.remembered_settlements_loop(rm), i, 2n), Nat.add(Core.settlement_kind_count_loop(Core.early_settlements_loop(er), i, 2n), Core.settlement_kind_count_loop(Core.checked_settlements_loop(ck), i, 2n))), Nat.add(0n, Nat.add(Core.entry_occurrences(er, i), 0n)), ab, toC), natAddZeroRight(Core.entry_occurrences(er, i)))

def rememberedNoCompiledKind(+entries: +List<Core.ResultEntry>, +id: Nat) -> {Core.settlement_kind_count_loop(Core.remembered_settlements_loop(entries), id, 3n) == 0n : Nat}:
  match entries:
    case Nil{}:
      {==}
    case Core.ResultEntry{+eid, +estatus, +ereason} <> (+rest):
      %Equal.sym(Bool, Bool.and(Nat.is_eq(eid, id), False{}), False{}, andFalseRight(Nat.is_eq(eid, id))) : {Core.add_if(_, Core.settlement_kind_count_loop(Core.remembered_settlements_loop(rest), id, 3n)) == 0n : Nat}
      rememberedNoCompiledKind(rest, id)

def earlyNoCompiledKind(+entries: +List<Core.ResultEntry>, +id: Nat) -> {Core.settlement_kind_count_loop(Core.early_settlements_loop(entries), id, 3n) == 0n : Nat}:
  match entries:
    case Nil{}:
      {==}
    case Core.ResultEntry{+eid, +estatus, +ereason} <> (+rest):
      %Equal.sym(Bool, Bool.and(Nat.is_eq(eid, id), False{}), False{}, andFalseRight(Nat.is_eq(eid, id))) : {Core.add_if(_, Core.settlement_kind_count_loop(Core.early_settlements_loop(rest), id, 3n)) == 0n : Nat}
      earlyNoCompiledKind(rest, id)

def checkedSingleCompiledKind(+entry: Core.ResultEntry, +id: Nat) -> {Core.settlement_kind_count_loop(Core.checked_settlement_list(entry), id, 3n) == Core.add_if(Bool.and(Nat.is_eq(Core.result_entry_id(entry), id), Nat.is_eq(Core.status_tag(Core.result_entry_status(entry)), 5n)), 0n) : Nat}:
  match entry:
    case Core.ResultEntry{+eid, +estatus, +ereason}:
      match estatus:
        case Core.StatusPending{}:
          %Equal.sym(Bool, Bool.and(Nat.is_eq(eid, id), False{}), False{}, andFalseRight(Nat.is_eq(eid, id))) : {0n == Core.add_if(_, 0n) : Nat}
          {==}
        case Core.StatusCompileError{}:
          {==}
        case Core.StatusKilled{}:
          {==}
        case Core.StatusSurvived{}:
          {==}
        case Core.StatusTimeout{}:
          {==}
        case Core.StatusNoCoverage{}:
          {==}
        case Core.StatusRuntimeError{}:
          {==}
        case Core.StatusIgnored{}:
          {==}

def checkedCompiledOcc(+entries: +List<Core.ResultEntry>, +id: Nat) -> {Core.settlement_kind_count_loop(Core.checked_settlements_loop(entries), id, 3n) == Core.entry_status_match_loop(entries, id, 5n) : Nat}:
  match entries:
    case Nil{}:
      {==}
    case Core.ResultEntry{+eid, +estatus, +ereason} <> (+rest):
      +entry : Core.ResultEntry = Core.ResultEntry{eid, estatus, ereason}
      +cond = Bool.and(Nat.is_eq(eid, id), Nat.is_eq(Core.status_tag(estatus), 5n))
      +concat = kindOccAppend(Core.checked_settlement_list(entry), Core.checked_settlements_loop(rest), id, 3n)
      +single = checkedSingleCompiledKind(entry, id)
      +ih = checkedCompiledOcc(rest, id)
      +c1 = Equal.cong(Nat, Nat, x => Nat.add(x, Core.settlement_kind_count_loop(Core.checked_settlements_loop(rest), id, 3n)), Core.settlement_kind_count_loop(Core.checked_settlement_list(entry), id, 3n), Core.add_if(cond, 0n), single)
      +c2 = Equal.cong(Nat, Nat, x => Nat.add(Core.add_if(cond, 0n), x), Core.settlement_kind_count_loop(Core.checked_settlements_loop(rest), id, 3n), Core.entry_status_match_loop(rest, id, 5n), ih)
      +c3 = Equal.sym(Nat, Core.add_if(cond, Nat.add(0n, Core.entry_status_match_loop(rest, id, 5n))), Nat.add(Core.add_if(cond, 0n), Core.entry_status_match_loop(rest, id, 5n)), addIfAppend(cond, 0n, Core.entry_status_match_loop(rest, id, 5n)))
      +toD = Equal.trans(Nat, Core.settlement_kind_count_loop(Core.append_settlements(Core.checked_settlement_list(entry), Core.checked_settlements_loop(rest)), id, 3n), Nat.add(Core.settlement_kind_count_loop(Core.checked_settlement_list(entry), id, 3n), Core.settlement_kind_count_loop(Core.checked_settlements_loop(rest), id, 3n)), Nat.add(Core.add_if(cond, 0n), Core.entry_status_match_loop(rest, id, 5n)), concat, Equal.trans(Nat, Nat.add(Core.settlement_kind_count_loop(Core.checked_settlement_list(entry), id, 3n), Core.settlement_kind_count_loop(Core.checked_settlements_loop(rest), id, 3n)), Nat.add(Core.add_if(cond, 0n), Core.settlement_kind_count_loop(Core.checked_settlements_loop(rest), id, 3n)), Nat.add(Core.add_if(cond, 0n), Core.entry_status_match_loop(rest, id, 5n)), c1, c2))
      Equal.trans(Nat, Core.settlement_kind_count_loop(Core.append_settlements(Core.checked_settlement_list(entry), Core.checked_settlements_loop(rest)), id, 3n), Nat.add(Core.add_if(cond, 0n), Core.entry_status_match_loop(rest, id, 5n)), Core.add_if(cond, Core.entry_status_match_loop(rest, id, 5n)), toD, c3)

def Laws.settlements_checked_compile_error(remembered, early, checked, id):
  +rm = remembered
  +er = early
  +ck = checked
  +i = id
  +a1 = kindOccAppend(Core.remembered_settlements_loop(rm), Core.append_settlements(Core.early_settlements_loop(er), Core.checked_settlements_loop(ck)), i, 3n)
  +a2 = kindOccAppend(Core.early_settlements_loop(er), Core.checked_settlements_loop(ck), i, 3n)
  +mid = Equal.cong(Nat, Nat, x => Nat.add(Core.settlement_kind_count_loop(Core.remembered_settlements_loop(rm), i, 3n), x), Core.settlement_kind_count_loop(Core.append_settlements(Core.early_settlements_loop(er), Core.checked_settlements_loop(ck)), i, 3n), Nat.add(Core.settlement_kind_count_loop(Core.early_settlements_loop(er), i, 3n), Core.settlement_kind_count_loop(Core.checked_settlements_loop(ck), i, 3n)), a2)
  +ab = Equal.trans(Nat, Core.settlement_kind_count_loop(Core.append_settlements(Core.remembered_settlements_loop(rm), Core.append_settlements(Core.early_settlements_loop(er), Core.checked_settlements_loop(ck))), i, 3n), Nat.add(Core.settlement_kind_count_loop(Core.remembered_settlements_loop(rm), i, 3n), Core.settlement_kind_count_loop(Core.append_settlements(Core.early_settlements_loop(er), Core.checked_settlements_loop(ck)), i, 3n)), Nat.add(Core.settlement_kind_count_loop(Core.remembered_settlements_loop(rm), i, 3n), Nat.add(Core.settlement_kind_count_loop(Core.early_settlements_loop(er), i, 3n), Core.settlement_kind_count_loop(Core.checked_settlements_loop(ck), i, 3n))), a1, mid)
  +pChecked = checkedCompiledOcc(ck, i)
  +zRem = rememberedNoCompiledKind(rm, i)
  +zEarly = earlyNoCompiledKind(er, i)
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

def rememberedNoIgnoredCheckReason(+entries: +List<Core.ResultEntry>, +id: Nat, +reason: Nat) -> {Core.settlement_kind_reason_count_loop(Core.remembered_settlements_loop(entries), id, 1n, reason) == 0n : Nat}:
  match entries:
    case Nil{}:
      {==}
    case Core.ResultEntry{+eid, +estatus, +ereason} <> (+rest):
      %Equal.sym(Bool, Bool.and(Nat.is_eq(eid, id), False{}), False{}, andFalseRight(Nat.is_eq(eid, id))) : {Core.add_if(_, Core.settlement_kind_reason_count_loop(Core.remembered_settlements_loop(rest), id, 1n, reason)) == 0n : Nat}
      rememberedNoIgnoredCheckReason(rest, id, reason)

def earlyNoIgnoredCheckReason(+entries: +List<Core.ResultEntry>, +id: Nat, +reason: Nat) -> {Core.settlement_kind_reason_count_loop(Core.early_settlements_loop(entries), id, 1n, reason) == 0n : Nat}:
  match entries:
    case Nil{}:
      {==}
    case Core.ResultEntry{+eid, +estatus, +ereason} <> (+rest):
      %Equal.sym(Bool, Bool.and(Nat.is_eq(eid, id), False{}), False{}, andFalseRight(Nat.is_eq(eid, id))) : {Core.add_if(_, Core.settlement_kind_reason_count_loop(Core.early_settlements_loop(rest), id, 1n, reason)) == 0n : Nat}
      earlyNoIgnoredCheckReason(rest, id, reason)

def checkedSingleIgnoredReason(+entry: Core.ResultEntry, +id: Nat, +reason: Nat) -> {Core.settlement_kind_reason_count_loop(Core.checked_settlement_list(entry), id, 1n, reason) == Core.add_if(Bool.and(Nat.is_eq(Core.result_entry_id(entry), id), Bool.and(Nat.is_eq(Core.status_tag(Core.result_entry_status(entry)), 7n), Nat.is_eq(Core.result_entry_reason(entry), reason))), 0n) : Nat}:
  match entry:
    case Core.ResultEntry{+eid, +estatus, +ereason}:
      match estatus:
        case Core.StatusPending{}:
          %Equal.sym(Bool, Bool.and(Nat.is_eq(eid, id), False{}), False{}, andFalseRight(Nat.is_eq(eid, id))) : {0n == Core.add_if(_, 0n) : Nat}
          {==}
        case Core.StatusIgnored{}:
          {==}
        case Core.StatusKilled{}:
          {==}
        case Core.StatusSurvived{}:
          {==}
        case Core.StatusTimeout{}:
          {==}
        case Core.StatusNoCoverage{}:
          {==}
        case Core.StatusCompileError{}:
          {==}
        case Core.StatusRuntimeError{}:
          {==}

def checkedIgnoredReasonOcc(+entries: +List<Core.ResultEntry>, +id: Nat, +reason: Nat) -> {Core.settlement_kind_reason_count_loop(Core.checked_settlements_loop(entries), id, 1n, reason) == Core.entry_status_reason_id_count_loop(entries, id, 7n, reason) : Nat}:
  match entries:
    case Nil{}:
      {==}
    case Core.ResultEntry{+eid, +estatus, +ereason} <> (+rest):
      +entry : Core.ResultEntry = Core.ResultEntry{eid, estatus, ereason}
      +cond = Bool.and(Nat.is_eq(eid, id), Bool.and(Nat.is_eq(Core.status_tag(estatus), 7n), Nat.is_eq(ereason, reason)))
      +concat = kindReasonOccAppend(Core.checked_settlement_list(entry), Core.checked_settlements_loop(rest), id, 1n, reason)
      +single = checkedSingleIgnoredReason(entry, id, reason)
      +ih = checkedIgnoredReasonOcc(rest, id, reason)
      +c1 = Equal.cong(Nat, Nat, x => Nat.add(x, Core.settlement_kind_reason_count_loop(Core.checked_settlements_loop(rest), id, 1n, reason)), Core.settlement_kind_reason_count_loop(Core.checked_settlement_list(entry), id, 1n, reason), Core.add_if(cond, 0n), single)
      +c2 = Equal.cong(Nat, Nat, x => Nat.add(Core.add_if(cond, 0n), x), Core.settlement_kind_reason_count_loop(Core.checked_settlements_loop(rest), id, 1n, reason), Core.entry_status_reason_id_count_loop(rest, id, 7n, reason), ih)
      +c3 = Equal.sym(Nat, Core.add_if(cond, Nat.add(0n, Core.entry_status_reason_id_count_loop(rest, id, 7n, reason))), Nat.add(Core.add_if(cond, 0n), Core.entry_status_reason_id_count_loop(rest, id, 7n, reason)), addIfAppend(cond, 0n, Core.entry_status_reason_id_count_loop(rest, id, 7n, reason)))
      +toD = Equal.trans(Nat, Core.settlement_kind_reason_count_loop(Core.append_settlements(Core.checked_settlement_list(entry), Core.checked_settlements_loop(rest)), id, 1n, reason), Nat.add(Core.settlement_kind_reason_count_loop(Core.checked_settlement_list(entry), id, 1n, reason), Core.settlement_kind_reason_count_loop(Core.checked_settlements_loop(rest), id, 1n, reason)), Nat.add(Core.add_if(cond, 0n), Core.entry_status_reason_id_count_loop(rest, id, 7n, reason)), concat, Equal.trans(Nat, Nat.add(Core.settlement_kind_reason_count_loop(Core.checked_settlement_list(entry), id, 1n, reason), Core.settlement_kind_reason_count_loop(Core.checked_settlements_loop(rest), id, 1n, reason)), Nat.add(Core.add_if(cond, 0n), Core.settlement_kind_reason_count_loop(Core.checked_settlements_loop(rest), id, 1n, reason)), Nat.add(Core.add_if(cond, 0n), Core.entry_status_reason_id_count_loop(rest, id, 7n, reason)), c1, c2))
      Equal.trans(Nat, Core.settlement_kind_reason_count_loop(Core.append_settlements(Core.checked_settlement_list(entry), Core.checked_settlements_loop(rest)), id, 1n, reason), Nat.add(Core.add_if(cond, 0n), Core.entry_status_reason_id_count_loop(rest, id, 7n, reason)), Core.add_if(cond, Core.entry_status_reason_id_count_loop(rest, id, 7n, reason)), toD, c3)

# ---------- Planning, ordered covering tests and checked-plan pass binding proofs ----------

def planDecisionsListCount(+mutants: +List<Core.MutantPlanInput>, +command: Core.PlanCommand) -> {Core.plan_decision_count(Core.plan_decisions_loop(mutants, command)) == Core.mutant_list_count(mutants) : Nat}:
  match mutants:
    case Nil{}:
      {==}
    case (+mutant) <> (+rest):
      Equal.cong(Nat, Nat, x => Nat.add(1n, x), Core.plan_decision_count(Core.plan_decisions_loop(rest, command)), Core.mutant_list_count(rest), planDecisionsListCount(rest, command))

def acceptedPlanLength(+missing: +List<Nat>, +command: Core.PlanCommand, h: {Core.plan_accepted(Core.plan_by_missing(missing, command)) == True{} : Bool}) -> {Core.plan_decision_count(Core.plan_decisions(Core.plan_by_missing(missing, command))) == Core.plan_command_mutant_count(command) : Nat}:
  match missing:
    case Nil{}:
      planDecisionsListCount(Core.plan_command_mutants(command), command)
    case (+id) <> (+rest):
      Empty.absurd({Core.plan_decision_count(Core.plan_decisions(Core.plan_by_missing((id <> rest), command))) == Core.plan_command_mutant_count(command) : Nat}, noFalseTrue(h))

def Laws.plan_accepted_length_and_ids(cmd, i, h):
  +c = cmd
  acceptedPlanLength(Core.missing_hit_count_ids(c), c, h)

def planCoveringAfterCountId(+has_any: Bool, +id: Nat, +prior_killers: +List<Nat>, +ordered: +List<Nat>) -> {Core.plan_mutant(Core.plan_covering_after_count(has_any, id, prior_killers, ordered)) == id : Nat}:
  match has_any:
    case True{}:
      {==}
    case False{}:
      {==}

def planCoveringRunId(+id: Nat, +tests: +List<Core.TestInput>, +prior_killers: +List<Nat>) -> {Core.plan_mutant(Core.plan_covering_run(id, tests, prior_killers)) == id : Nat}:
  planCoveringAfterCountId(Nat.is_gt(Core.test_list_count(Core.ordered_covering_tests(tests, prior_killers)), 0n), id, prior_killers, Core.ordered_covering_tests(tests, prior_killers))

def planWholeSuiteWithFilterId(+id: Nat, +has_filter: Bool, +filter_tests: +List<Nat>, +prior_killers: +List<Nat>) -> {Core.plan_mutant(Core.plan_whole_suite_with_filter(id, has_filter, filter_tests, prior_killers)) == id : Nat}:
  match has_filter:
    case True{}:
      {==}
    case False{}:
      {==}

def planWholeSuiteId(+id: Nat, +global_filter: Core.GlobalFilter, +prior_killers: +List<Nat>) -> {Core.plan_mutant(Core.plan_whole_suite(id, global_filter, prior_killers)) == id : Nat}:
  planWholeSuiteWithFilterId(id, Core.global_filter_present(global_filter), Core.global_filter_tests(global_filter), prior_killers)

def staticIgnoreAfterTestsId(+has_tests: Bool, +id: Nat, +covering_tests: +List<Core.TestInput>, +prior_killers: +List<Nat>) -> {Core.plan_mutant(Core.static_ignore_after_tests(has_tests, id, covering_tests, prior_killers)) == id : Nat}:
  match has_tests:
    case True{}:
      planCoveringRunId(id, covering_tests, prior_killers)
    case False{}:
      {==}

def staticCoveredPlanId(+id: Nat, +global_filter: Core.GlobalFilter, +prior_killers: +List<Nat>, +ignore_static: Bool, +covering_tests: +List<Core.TestInput>) -> {Core.plan_mutant(Core.static_covered_plan(id, global_filter, prior_killers, ignore_static, covering_tests)) == id : Nat}:
  match ignore_static:
    case False{}:
      planWholeSuiteId(id, global_filter, prior_killers)
    case True{}:
      staticIgnoreAfterTestsId(Nat.is_gt(Core.test_input_count(covering_tests), 0n), id, covering_tests, prior_killers)

def decideStaticOrCoveringId(+is_static: Bool, +mutant: Core.MutantPlanInput, +command: Core.PlanCommand) -> {Core.plan_mutant(Core.decide_static_or_covering(is_static, mutant, command)) == Core.mutant_input_id(mutant) : Nat}:
  match is_static:
    case False{}:
      planCoveringRunId(Core.mutant_input_id(mutant), Core.mutant_input_covering_tests(mutant), Core.mutant_input_prior_killers(mutant))
    case True{}:
      staticCoveredPlanId(Core.mutant_input_id(mutant), Core.plan_command_global_filter(command), Core.mutant_input_prior_killers(mutant), Core.plan_command_ignore_static(command), Core.mutant_input_covering_tests(mutant))

def decideOpenStaticId(+static_present: Bool, +mutant: Core.MutantPlanInput, +command: Core.PlanCommand) -> {Core.plan_mutant(Core.decide_open_static(static_present, mutant, command)) == Core.mutant_input_id(mutant) : Nat}:
  match static_present:
    case False{}:
      planWholeSuiteId(Core.mutant_input_id(mutant), Core.plan_command_global_filter(command), Core.mutant_input_prior_killers(mutant))
    case True{}:
      decideStaticOrCoveringId(Core.mutant_input_static(mutant), mutant, command)

def decideAfterUncoveredId(+uncovered: Bool, +mutant: Core.MutantPlanInput, +command: Core.PlanCommand) -> {Core.plan_mutant(Core.decide_after_uncovered(uncovered, mutant, command)) == Core.mutant_input_id(mutant) : Nat}:
  match uncovered:
    case True{}:
      {==}
    case False{}:
      decideOpenStaticId(Core.plan_command_static_coverage_present(command), mutant, command)

def decideOpenId(+mutant: Core.MutantPlanInput, +command: Core.PlanCommand) -> {Core.plan_mutant(Core.decide_open(mutant, command)) == Core.mutant_input_id(mutant) : Nat}:
  decideAfterUncoveredId(Bool.and(Core.coverage_is_per_test(Core.plan_command_coverage(command)), Bool.and(Bool.not(Core.mutant_input_static(mutant)), Nat.is_eq(Core.test_input_count(Core.mutant_input_covering_tests(mutant)), 0n))), mutant, command)

def decideAfterClosedId(+closed: Bool, +mutant: Core.MutantPlanInput, +command: Core.PlanCommand) -> {Core.plan_mutant(Core.decide_after_closed(closed, mutant, command)) == Core.mutant_input_id(mutant) : Nat}:
  match closed:
    case True{}:
      {==}
    case False{}:
      decideOpenId(mutant, command)

def decideOneMutantId(+mutant: Core.MutantPlanInput, +command: Core.PlanCommand) -> {Core.plan_mutant(Core.decide_plan_one(mutant, command)) == Core.mutant_input_id(mutant) : Nat}:
  decideAfterClosedId(Core.mutant_input_closed(mutant), mutant, command)

def planIndexMutant(+mutants: +List<Core.MutantPlanInput>, +command: Core.PlanCommand, +index: Nat) -> {Core.plan_mutant(Core.plan_decision_at(Core.plan_decisions_loop(mutants, command), index)) == Core.mutant_input_id(Core.mutant_list_at(mutants, index)) : Nat}:
  match mutants:
    case Nil{}:
      {==}
    case (+mutant) <> (+rest):
      match index:
        case 0n:
          decideOneMutantId(mutant, command)
        case 1n+p:
          planIndexMutant(rest, command, p)

def acceptedPlanDecisionId(+missing: +List<Nat>, +command: Core.PlanCommand, +index: Nat, h: {Core.plan_accepted(Core.plan_by_missing(missing, command)) == True{} : Bool}) -> {Core.plan_mutant(Core.plan_decision_at(Core.plan_decisions(Core.plan_by_missing(missing, command)), index)) == Core.mutant_input_id(Core.plan_command_mutant_at(command, index)) : Nat}:
  match missing:
    case Nil{}:
      planIndexMutant(Core.plan_command_mutants(command), command, index)
    case (+id) <> (+rest):
      Empty.absurd({Core.plan_mutant(Core.plan_decision_at(Core.plan_decisions(Core.plan_by_missing((id <> rest), command)), index)) == Core.mutant_input_id(Core.plan_command_mutant_at(command, index)) : Nat}, noFalseTrue(h))

def Laws.plan_accepted_decision_id_at_index(cmd, i, h):
  +c = cmd
  +ix = i
  acceptedPlanDecisionId(Core.missing_hit_count_ids(c), c, ix, h)

def decideClosedDecision(+mutant: Core.MutantPlanInput, +command: Core.PlanCommand, hClosed: {Core.mutant_input_closed(mutant) == True{} : Bool}) -> {Core.decide_plan_one(mutant, command) == Core.PlanEarly{Core.mutant_input_id(mutant), Core.mutant_input_status(mutant), Core.EarlyCarriesStatus{}} : Core.MutantPlan}:
  match mutant:
    case Core.MutantPlanInput{+id, +closed, +status, +static, +covering_tests, +prior_killers, +hit}:
      match closed:
        case True{}:
          {==}
        case False{}:
          Empty.absurd({Core.decide_plan_one(mutant, command) == Core.PlanEarly{Core.mutant_input_id(mutant), Core.mutant_input_status(mutant), Core.EarlyCarriesStatus{}} : Core.MutantPlan}, noFalseTrue(hClosed))

def closedDecisionLoop(+mutants: +List<Core.MutantPlanInput>, +command: Core.PlanCommand, +index: Nat, hClosed: {Core.mutant_input_closed(Core.mutant_list_at(mutants, index)) == True{} : Bool}) -> {Core.plan_decision_at(Core.plan_decisions_loop(mutants, command), index) == Core.PlanEarly{Core.mutant_input_id(Core.mutant_list_at(mutants, index)), Core.mutant_input_status(Core.mutant_list_at(mutants, index)), Core.EarlyCarriesStatus{}} : Core.MutantPlan}:
  match mutants:
    case Nil{}:
      Empty.absurd({Core.plan_decision_at(Core.plan_decisions_loop(Nil{}, command), index) == Core.PlanEarly{Core.mutant_input_id(Core.mutant_list_at(Nil{}, index)), Core.mutant_input_status(Core.mutant_list_at(Nil{}, index)), Core.EarlyCarriesStatus{}} : Core.MutantPlan}, noFalseTrue(hClosed))
    case (+mutant) <> (+rest):
      match index:
        case 0n:
          decideClosedDecision(mutant, command, hClosed)
        case 1n+p:
          closedDecisionLoop(rest, command, p, hClosed)

def acceptedClosedDecision(+missing: +List<Nat>, +command: Core.PlanCommand, +index: Nat, hAcc: {Core.plan_accepted(Core.plan_by_missing(missing, command)) == True{} : Bool}, hClosed: {Core.mutant_input_closed(Core.plan_command_mutant_at(command, index)) == True{} : Bool}) -> {Core.plan_decision_at(Core.plan_decisions(Core.plan_by_missing(missing, command)), index) == Core.PlanEarly{Core.mutant_input_id(Core.plan_command_mutant_at(command, index)), Core.mutant_input_status(Core.plan_command_mutant_at(command, index)), Core.EarlyCarriesStatus{}} : Core.MutantPlan}:
  match missing:
    case Nil{}:
      closedDecisionLoop(Core.plan_command_mutants(command), command, index, hClosed)
    case (+id) <> (+rest):
      Empty.absurd({Core.plan_decision_at(Core.plan_decisions(Core.plan_by_missing((id <> rest), command)), index) == Core.PlanEarly{Core.mutant_input_id(Core.plan_command_mutant_at(command, index)), Core.mutant_input_status(Core.plan_command_mutant_at(command, index)), Core.EarlyCarriesStatus{}} : Core.MutantPlan}, noFalseTrue(hAcc))

def Laws.plan_closed_mutant_early_carries_status(cmd, i, hAcc, hClosed):
  +c = cmd
  acceptedClosedDecision(Core.missing_hit_count_ids(c), c, i, hAcc, hClosed)

def countZeroGtFalse(+n: Nat, h: {n == 0n : Nat}) -> {Nat.is_gt(n, 0n) == False{} : Bool}:
  %Equal.sym(Nat, n, 0n, h) : {Nat.is_gt(_, 0n) == False{} : Bool}
  {==}

def staticIgnoreAfterTestsEmpty(+has_tests: Bool, +id: Nat, +covering_tests: +List<Core.TestInput>, +prior_killers: +List<Nat>, hFalse: {has_tests == False{} : Bool}) -> {Core.static_ignore_after_tests(has_tests, id, covering_tests, prior_killers) == Core.PlanEarly{id, Core.StatusIgnored{}, Core.EarlyIgnoreStatic{}} : Core.MutantPlan}:
  match has_tests:
    case False{}:
      {==}
    case True{}:
      Empty.absurd({Core.static_ignore_after_tests(True{}, id, covering_tests, prior_killers) == Core.PlanEarly{id, Core.StatusIgnored{}, Core.EarlyIgnoreStatic{}} : Core.MutantPlan}, noFalseTrue(Equal.sym(Bool, True{}, False{}, hFalse)))

def openIgnoreStaticEmptyOne(+mutant: Core.MutantPlanInput, +command: Core.PlanCommand, hClosed: {Core.mutant_input_closed(mutant) == False{} : Bool}, hStatic: {Core.mutant_input_static(mutant) == True{} : Bool}, hStaticPresent: {Core.plan_command_static_coverage_present(command) == True{} : Bool}, hIgnore: {Core.plan_command_ignore_static(command) == True{} : Bool}, hCount: {Core.test_input_count(Core.mutant_input_covering_tests(mutant)) == 0n : Nat}) -> {Core.decide_plan_one(mutant, command) == Core.PlanEarly{Core.mutant_input_id(mutant), Core.StatusIgnored{}, Core.EarlyIgnoreStatic{}} : Core.MutantPlan}:
  match mutant:
    case Core.MutantPlanInput{+mid, +closed, +status, +static, +covering_tests, +prior_killers, +hit}:
      match closed:
        case True{}:
          Empty.absurd({Core.decide_plan_one(mutant, command) == Core.PlanEarly{Core.mutant_input_id(mutant), Core.StatusIgnored{}, Core.EarlyIgnoreStatic{}} : Core.MutantPlan}, noFalseTrue(Equal.sym(Bool, True{}, False{}, hClosed)))
        case False{}:
          match static:
            case False{}:
              Empty.absurd({Core.decide_plan_one(mutant, command) == Core.PlanEarly{Core.mutant_input_id(mutant), Core.StatusIgnored{}, Core.EarlyIgnoreStatic{}} : Core.MutantPlan}, noFalseTrue(hStatic))
            case True{}:
              match command:
                case Core.PlanCommand{+mutants, +coverage, +ignore_static, +static_present, +global_filter}:
                  match coverage:
                    case Core.AnalysisPerTest{}:
                      match ignore_static:
                        case False{}:
                          Empty.absurd({Core.decide_plan_one(mutant, command) == Core.PlanEarly{Core.mutant_input_id(mutant), Core.StatusIgnored{}, Core.EarlyIgnoreStatic{}} : Core.MutantPlan}, noFalseTrue(hIgnore))
                        case True{}:
                          match static_present:
                            case False{}:
                              Empty.absurd({Core.decide_plan_one(mutant, command) == Core.PlanEarly{Core.mutant_input_id(mutant), Core.StatusIgnored{}, Core.EarlyIgnoreStatic{}} : Core.MutantPlan}, noFalseTrue(hStaticPresent))
                            case True{}:
                              staticIgnoreAfterTestsEmpty(Nat.is_gt(Core.test_input_count(covering_tests), 0n), Core.mutant_input_id(mutant), covering_tests, prior_killers, countZeroGtFalse(Core.test_input_count(covering_tests), hCount))
                    case Core.AnalysisOff{}:
                      match ignore_static:
                        case False{}:
                          Empty.absurd({Core.decide_plan_one(mutant, command) == Core.PlanEarly{Core.mutant_input_id(mutant), Core.StatusIgnored{}, Core.EarlyIgnoreStatic{}} : Core.MutantPlan}, noFalseTrue(hIgnore))
                        case True{}:
                          match static_present:
                            case False{}:
                              Empty.absurd({Core.decide_plan_one(mutant, command) == Core.PlanEarly{Core.mutant_input_id(mutant), Core.StatusIgnored{}, Core.EarlyIgnoreStatic{}} : Core.MutantPlan}, noFalseTrue(hStaticPresent))
                            case True{}:
                              staticIgnoreAfterTestsEmpty(Nat.is_gt(Core.test_input_count(covering_tests), 0n), Core.mutant_input_id(mutant), covering_tests, prior_killers, countZeroGtFalse(Core.test_input_count(covering_tests), hCount))
                    case Core.AnalysisAll{}:
                      match ignore_static:
                        case False{}:
                          Empty.absurd({Core.decide_plan_one(mutant, command) == Core.PlanEarly{Core.mutant_input_id(mutant), Core.StatusIgnored{}, Core.EarlyIgnoreStatic{}} : Core.MutantPlan}, noFalseTrue(hIgnore))
                        case True{}:
                          match static_present:
                            case False{}:
                              Empty.absurd({Core.decide_plan_one(mutant, command) == Core.PlanEarly{Core.mutant_input_id(mutant), Core.StatusIgnored{}, Core.EarlyIgnoreStatic{}} : Core.MutantPlan}, noFalseTrue(hStaticPresent))
                            case True{}:
                              staticIgnoreAfterTestsEmpty(Nat.is_gt(Core.test_input_count(covering_tests), 0n), Core.mutant_input_id(mutant), covering_tests, prior_killers, countZeroGtFalse(Core.test_input_count(covering_tests), hCount))

def openStaticIgnoreEmptyLoop(+mutants: +List<Core.MutantPlanInput>, +command: Core.PlanCommand, +index: Nat, hClosed: {Core.mutant_input_closed(Core.mutant_list_at(mutants, index)) == False{} : Bool}, hStatic: {Core.mutant_input_static(Core.mutant_list_at(mutants, index)) == True{} : Bool}, hStaticPresent: {Core.plan_command_static_coverage_present(command) == True{} : Bool}, hIgnore: {Core.plan_command_ignore_static(command) == True{} : Bool}, hCount: {Core.test_input_count(Core.mutant_input_covering_tests(Core.mutant_list_at(mutants, index))) == 0n : Nat}) -> {Core.plan_decision_at(Core.plan_decisions_loop(mutants, command), index) == Core.PlanEarly{Core.mutant_input_id(Core.mutant_list_at(mutants, index)), Core.StatusIgnored{}, Core.EarlyIgnoreStatic{}} : Core.MutantPlan}:
  match mutants:
    case Nil{}:
      Empty.absurd({Core.plan_decision_at(Core.plan_decisions_loop(Nil{}, command), index) == Core.PlanEarly{Core.mutant_input_id(Core.mutant_list_at(Nil{}, index)), Core.StatusIgnored{}, Core.EarlyIgnoreStatic{}} : Core.MutantPlan}, noFalseTrue(hStatic))
    case (+mutant) <> (+rest):
      match index:
        case 0n:
          openIgnoreStaticEmptyOne(mutant, command, hClosed, hStatic, hStaticPresent, hIgnore, hCount)
        case 1n+p:
          openStaticIgnoreEmptyLoop(rest, command, p, hClosed, hStatic, hStaticPresent, hIgnore, hCount)

def openStaticIgnoreEmptyAccepted(+missing: +List<Nat>, +command: Core.PlanCommand, +index: Nat, hAcc: {Core.plan_accepted(Core.plan_by_missing(missing, command)) == True{} : Bool}, hClosed: {Core.mutant_input_closed(Core.plan_command_mutant_at(command, index)) == False{} : Bool}, hStatic: {Core.mutant_input_static(Core.plan_command_mutant_at(command, index)) == True{} : Bool}, hStaticPresent: {Core.plan_command_static_coverage_present(command) == True{} : Bool}, hIgnore: {Core.plan_command_ignore_static(command) == True{} : Bool}, hCount: {Core.test_input_count(Core.mutant_input_covering_tests(Core.plan_command_mutant_at(command, index))) == 0n : Nat}) -> {Core.plan_decision_at(Core.plan_decisions(Core.plan_by_missing(missing, command)), index) == Core.PlanEarly{Core.mutant_input_id(Core.plan_command_mutant_at(command, index)), Core.StatusIgnored{}, Core.EarlyIgnoreStatic{}} : Core.MutantPlan}:
  match missing:
    case Nil{}:
      openStaticIgnoreEmptyLoop(Core.plan_command_mutants(command), command, index, hClosed, hStatic, hStaticPresent, hIgnore, hCount)
    case (+id) <> (+rest):
      Empty.absurd({Core.plan_decision_at(Core.plan_decisions(Core.plan_by_missing((id <> rest), command)), index) == Core.PlanEarly{Core.mutant_input_id(Core.plan_command_mutant_at(command, index)), Core.StatusIgnored{}, Core.EarlyIgnoreStatic{}} : Core.MutantPlan}, noFalseTrue(hAcc))

def Laws.plan_open_static_ignore_static_empty_early(cmd, i, hAcc, hStaticPresent, hIgnore, hClosed, hStatic, hCount):
  +c = cmd
  openStaticIgnoreEmptyAccepted(Core.missing_hit_count_ids(c), c, i, hAcc, hClosed, hStatic, hStaticPresent, hIgnore, hCount)

def neqZeroGt0(+n: Nat, h: {n != 0n : Nat}) -> {Nat.is_gt(n, 0n) == True{} : Bool}:
  match n:
    case 0n:
      Empty.absurd({Nat.is_gt(0n, 0n) == True{} : Bool}, h({==}))
    case 1n+p:
      {==}

def testIdsCount(+tests: +List<Core.TestInput>) -> {Core.test_list_count(Core.test_ids_of(tests)) == Core.test_input_count(tests) : Nat}:
  match tests:
    case Nil{}:
      {==}
    case Core.TestInput{+tid, +tr, +pos} <> (+rest):
      Equal.cong(Nat, Nat, x => Nat.add(1n, x), Core.test_list_count(Core.test_ids_of(rest)), Core.test_input_count(rest), testIdsCount(rest))

def insertTestCountStep(+item: Core.TestInput, +head: Core.TestInput, +rest: +List<Core.TestInput>, +cond: Bool, ih: {Core.test_input_count(Core.insert_test(item, rest)) == Nat.add(1n, Core.test_input_count(rest)) : Nat}) -> {Core.test_input_count(Bool.pick(Unit -> +List<Core.TestInput>, cond, _ => item <> (head <> rest), _ => head <> Core.insert_test(item, rest))(Unit{})) == Nat.add(1n, Core.test_input_count(head <> rest)) : Nat}:
  match cond:
    case True{}:
      {==}
    case False{}:
      Equal.cong(Nat, Nat, x => Nat.add(1n, x), Core.test_input_count(Core.insert_test(item, rest)), Nat.add(1n, Core.test_input_count(rest)), ih)

def insertTestCount(+item: Core.TestInput, +sorted: +List<Core.TestInput>) -> {Core.test_input_count(Core.insert_test(item, sorted)) == Nat.add(1n, Core.test_input_count(sorted)) : Nat}:
  match sorted:
    case Nil{}:
      {==}
    case (+head) <> (+rest):
      insertTestCountStep(item, head, rest, Core.test_before(item, head), insertTestCount(item, rest))

def sortTestsCount(+tests: +List<Core.TestInput>) -> {Core.test_input_count(Core.sort_tests(tests)) == Core.test_input_count(tests) : Nat}:
  match tests:
    case Nil{}:
      {==}
    case (+head) <> (+rest):
      +step = insertTestCount(head, Core.sort_tests(rest))
      +tail = Equal.cong(Nat, Nat, x => Nat.add(1n, x), Core.test_input_count(Core.sort_tests(rest)), Core.test_input_count(rest), sortTestsCount(rest))
      Equal.trans(Nat, Core.test_input_count(Core.insert_test(head, Core.sort_tests(rest))), Nat.add(1n, Core.test_input_count(Core.sort_tests(rest))), Nat.add(1n, Core.test_input_count(rest)), step, tail)

def orderedFromFlagsGtZero(+has: Bool, +killer: Nat, +tests: +List<Core.TestInput>, hGt: {Nat.is_gt(Core.test_input_count(tests), 0n) == True{} : Bool}) -> {Nat.is_gt(Core.test_list_count(Core.ordered_from_flags(has, killer, tests)), 0n) == True{} : Bool}:
  match has:
    case True{}:
      {==}
    case False{}:
      +orderedCount = Core.test_list_count(Core.test_ids_of(Core.sort_tests(tests)))
      +testsCount = Core.test_input_count(tests)
      +countEq = Equal.trans(Nat, orderedCount, Core.test_input_count(Core.sort_tests(tests)), testsCount, testIdsCount(Core.sort_tests(tests)), sortTestsCount(tests))
      %Equal.sym(Nat, orderedCount, testsCount, countEq) : {Nat.is_gt(_, 0n) == True{} : Bool}
      hGt

def orderedCoveringGtZero(+tests: +List<Core.TestInput>, +prior_killers: +List<Nat>, hGt: {Nat.is_gt(Core.test_input_count(tests), 0n) == True{} : Bool}) -> {Nat.is_gt(Core.test_list_count(Core.ordered_covering_tests(tests, prior_killers)), 0n) == True{} : Bool}:
  orderedFromFlagsGtZero(Core.has_prior_killer(tests, prior_killers), Core.first_prior_killer_id(tests, prior_killers), tests, hGt)

def staticIgnoreAfterTestsCovering(+has_tests: Bool, +id: Nat, +covering_tests: +List<Core.TestInput>, +prior_killers: +List<Nat>, hTrue: {has_tests == True{} : Bool}) -> {Core.static_ignore_after_tests(has_tests, id, covering_tests, prior_killers) == Core.plan_covering_run(id, covering_tests, prior_killers) : Core.MutantPlan}:
  match has_tests:
    case True{}:
      {==}
    case False{}:
      Empty.absurd({Core.static_ignore_after_tests(False{}, id, covering_tests, prior_killers) == Core.plan_covering_run(id, covering_tests, prior_killers) : Core.MutantPlan}, noFalseTrue(hTrue))

def planCoveringAfterCountPositive(+has_any: Bool, +id: Nat, +prior_killers: +List<Nat>, +ordered: +List<Nat>, hTrue: {has_any == True{} : Bool}) -> {Core.plan_covering_after_count(has_any, id, prior_killers, ordered) == Core.PlanRun{id, Core.RunCoveringTests{}, Core.PlanFilter{ordered}, Nil{}} : Core.MutantPlan}:
  match has_any:
    case True{}:
      {==}
    case False{}:
      Empty.absurd({Core.plan_covering_after_count(False{}, id, prior_killers, ordered) == Core.PlanRun{id, Core.RunCoveringTests{}, Core.PlanFilter{ordered}, Nil{}} : Core.MutantPlan}, noFalseTrue(hTrue))

def staticIgnoreCoveringResult(+id: Nat, +covering_tests: +List<Core.TestInput>, +prior_killers: +List<Nat>, +hGtTests: {Nat.is_gt(Core.test_input_count(covering_tests), 0n) == True{} : Bool}) -> {Core.static_ignore_after_tests(Nat.is_gt(Core.test_input_count(covering_tests), 0n), id, covering_tests, prior_killers) == Core.PlanRun{id, Core.RunCoveringTests{}, Core.PlanFilter{Core.ordered_covering_tests(covering_tests, prior_killers)}, Nil{}} : Core.MutantPlan}:
  +hasEq = staticIgnoreAfterTestsCovering(Nat.is_gt(Core.test_input_count(covering_tests), 0n), id, covering_tests, prior_killers, hGtTests)
  +runEq = planCoveringAfterCountPositive(Nat.is_gt(Core.test_list_count(Core.ordered_covering_tests(covering_tests, prior_killers)), 0n), id, prior_killers, Core.ordered_covering_tests(covering_tests, prior_killers), orderedCoveringGtZero(covering_tests, prior_killers, hGtTests))
  Equal.trans(Core.MutantPlan, Core.static_ignore_after_tests(Nat.is_gt(Core.test_input_count(covering_tests), 0n), id, covering_tests, prior_killers), Core.plan_covering_run(id, covering_tests, prior_killers), Core.PlanRun{id, Core.RunCoveringTests{}, Core.PlanFilter{Core.ordered_covering_tests(covering_tests, prior_killers)}, Nil{}}, hasEq, runEq)

def openStaticIgnoreCoveringOne(+mutant: Core.MutantPlanInput, +command: Core.PlanCommand, hClosed: {Core.mutant_input_closed(mutant) == False{} : Bool}, hStatic: {Core.mutant_input_static(mutant) == True{} : Bool}, hStaticPresent: {Core.plan_command_static_coverage_present(command) == True{} : Bool}, hIgnore: {Core.plan_command_ignore_static(command) == True{} : Bool}, hCountNeq: {Core.test_input_count(Core.mutant_input_covering_tests(mutant)) != 0n : Nat}) -> {Core.decide_plan_one(mutant, command) == Core.PlanRun{Core.mutant_input_id(mutant), Core.RunCoveringTests{}, Core.PlanFilter{Core.ordered_covering_tests(Core.mutant_input_covering_tests(mutant), Core.mutant_input_prior_killers(mutant))}, Nil{}} : Core.MutantPlan}:
  match mutant:
    case Core.MutantPlanInput{+mid, +closed, +status, +static, +covering_tests, +prior_killers, +hit}:
      match closed:
        case True{}:
          Empty.absurd({Core.decide_plan_one(mutant, command) == Core.PlanRun{Core.mutant_input_id(mutant), Core.RunCoveringTests{}, Core.PlanFilter{Core.ordered_covering_tests(Core.mutant_input_covering_tests(mutant), Core.mutant_input_prior_killers(mutant))}, Nil{}} : Core.MutantPlan}, noFalseTrue(Equal.sym(Bool, True{}, False{}, hClosed)))
        case False{}:
          match static:
            case False{}:
              Empty.absurd({Core.decide_plan_one(mutant, command) == Core.PlanRun{Core.mutant_input_id(mutant), Core.RunCoveringTests{}, Core.PlanFilter{Core.ordered_covering_tests(Core.mutant_input_covering_tests(mutant), Core.mutant_input_prior_killers(mutant))}, Nil{}} : Core.MutantPlan}, noFalseTrue(hStatic))
            case True{}:
              match command:
                case Core.PlanCommand{+mutants, +coverage, +ignore_static, +static_present, +global_filter}:
                  match coverage:
                    case Core.AnalysisPerTest{}:
                      match ignore_static:
                        case False{}:
                          Empty.absurd({Core.decide_plan_one(mutant, command) == Core.PlanRun{Core.mutant_input_id(mutant), Core.RunCoveringTests{}, Core.PlanFilter{Core.ordered_covering_tests(Core.mutant_input_covering_tests(mutant), Core.mutant_input_prior_killers(mutant))}, Nil{}} : Core.MutantPlan}, noFalseTrue(hIgnore))
                        case True{}:
                          match static_present:
                            case False{}:
                              Empty.absurd({Core.decide_plan_one(mutant, command) == Core.PlanRun{Core.mutant_input_id(mutant), Core.RunCoveringTests{}, Core.PlanFilter{Core.ordered_covering_tests(Core.mutant_input_covering_tests(mutant), Core.mutant_input_prior_killers(mutant))}, Nil{}} : Core.MutantPlan}, noFalseTrue(hStaticPresent))
                            case True{}:
                              staticIgnoreCoveringResult(Core.mutant_input_id(mutant), covering_tests, prior_killers, neqZeroGt0(Core.test_input_count(covering_tests), hCountNeq))
                    case Core.AnalysisOff{}:
                      match ignore_static:
                        case False{}:
                          Empty.absurd({Core.decide_plan_one(mutant, command) == Core.PlanRun{Core.mutant_input_id(mutant), Core.RunCoveringTests{}, Core.PlanFilter{Core.ordered_covering_tests(Core.mutant_input_covering_tests(mutant), Core.mutant_input_prior_killers(mutant))}, Nil{}} : Core.MutantPlan}, noFalseTrue(hIgnore))
                        case True{}:
                          match static_present:
                            case False{}:
                              Empty.absurd({Core.decide_plan_one(mutant, command) == Core.PlanRun{Core.mutant_input_id(mutant), Core.RunCoveringTests{}, Core.PlanFilter{Core.ordered_covering_tests(Core.mutant_input_covering_tests(mutant), Core.mutant_input_prior_killers(mutant))}, Nil{}} : Core.MutantPlan}, noFalseTrue(hStaticPresent))
                            case True{}:
                              staticIgnoreCoveringResult(Core.mutant_input_id(mutant), covering_tests, prior_killers, neqZeroGt0(Core.test_input_count(covering_tests), hCountNeq))
                    case Core.AnalysisAll{}:
                      match ignore_static:
                        case False{}:
                          Empty.absurd({Core.decide_plan_one(mutant, command) == Core.PlanRun{Core.mutant_input_id(mutant), Core.RunCoveringTests{}, Core.PlanFilter{Core.ordered_covering_tests(Core.mutant_input_covering_tests(mutant), Core.mutant_input_prior_killers(mutant))}, Nil{}} : Core.MutantPlan}, noFalseTrue(hIgnore))
                        case True{}:
                          match static_present:
                            case False{}:
                              Empty.absurd({Core.decide_plan_one(mutant, command) == Core.PlanRun{Core.mutant_input_id(mutant), Core.RunCoveringTests{}, Core.PlanFilter{Core.ordered_covering_tests(Core.mutant_input_covering_tests(mutant), Core.mutant_input_prior_killers(mutant))}, Nil{}} : Core.MutantPlan}, noFalseTrue(hStaticPresent))
                            case True{}:
                              staticIgnoreCoveringResult(Core.mutant_input_id(mutant), covering_tests, prior_killers, neqZeroGt0(Core.test_input_count(covering_tests), hCountNeq))

def openStaticIgnoreCoveringLoop(+mutants: +List<Core.MutantPlanInput>, +command: Core.PlanCommand, +index: Nat, hClosed: {Core.mutant_input_closed(Core.mutant_list_at(mutants, index)) == False{} : Bool}, hStatic: {Core.mutant_input_static(Core.mutant_list_at(mutants, index)) == True{} : Bool}, hStaticPresent: {Core.plan_command_static_coverage_present(command) == True{} : Bool}, hIgnore: {Core.plan_command_ignore_static(command) == True{} : Bool}, hCountNeq: {Core.test_input_count(Core.mutant_input_covering_tests(Core.mutant_list_at(mutants, index))) != 0n : Nat}) -> {Core.plan_decision_at(Core.plan_decisions_loop(mutants, command), index) == Core.PlanRun{Core.mutant_input_id(Core.mutant_list_at(mutants, index)), Core.RunCoveringTests{}, Core.PlanFilter{Core.ordered_covering_tests(Core.mutant_input_covering_tests(Core.mutant_list_at(mutants, index)), Core.mutant_input_prior_killers(Core.mutant_list_at(mutants, index)))}, Nil{}} : Core.MutantPlan}:
  match mutants:
    case Nil{}:
      Empty.absurd({Core.plan_decision_at(Core.plan_decisions_loop(Nil{}, command), index) == Core.PlanRun{Core.mutant_input_id(Core.mutant_list_at(Nil{}, index)), Core.RunCoveringTests{}, Core.PlanFilter{Core.ordered_covering_tests(Core.mutant_input_covering_tests(Core.mutant_list_at(Nil{}, index)), Core.mutant_input_prior_killers(Core.mutant_list_at(Nil{}, index)))}, Nil{}} : Core.MutantPlan}, noFalseTrue(hStatic))
    case (+mutant) <> (+rest):
      match index:
        case 0n:
          openStaticIgnoreCoveringOne(mutant, command, hClosed, hStatic, hStaticPresent, hIgnore, hCountNeq)
        case 1n+p:
          openStaticIgnoreCoveringLoop(rest, command, p, hClosed, hStatic, hStaticPresent, hIgnore, hCountNeq)

def openStaticIgnoreCoveringAccepted(+missing: +List<Nat>, +command: Core.PlanCommand, +index: Nat, hAcc: {Core.plan_accepted(Core.plan_by_missing(missing, command)) == True{} : Bool}, hClosed: {Core.mutant_input_closed(Core.plan_command_mutant_at(command, index)) == False{} : Bool}, hStatic: {Core.mutant_input_static(Core.plan_command_mutant_at(command, index)) == True{} : Bool}, hStaticPresent: {Core.plan_command_static_coverage_present(command) == True{} : Bool}, hIgnore: {Core.plan_command_ignore_static(command) == True{} : Bool}, hCountNeq: {Core.test_input_count(Core.mutant_input_covering_tests(Core.plan_command_mutant_at(command, index))) != 0n : Nat}) -> {Core.plan_decision_at(Core.plan_decisions(Core.plan_by_missing(missing, command)), index) == Core.PlanRun{Core.mutant_input_id(Core.plan_command_mutant_at(command, index)), Core.RunCoveringTests{}, Core.PlanFilter{Core.ordered_covering_tests(Core.mutant_input_covering_tests(Core.plan_command_mutant_at(command, index)), Core.mutant_input_prior_killers(Core.plan_command_mutant_at(command, index)))}, Nil{}} : Core.MutantPlan}:
  match missing:
    case Nil{}:
      openStaticIgnoreCoveringLoop(Core.plan_command_mutants(command), command, index, hClosed, hStatic, hStaticPresent, hIgnore, hCountNeq)
    case (+id) <> (+rest):
      Empty.absurd({Core.plan_decision_at(Core.plan_decisions(Core.plan_by_missing((id <> rest), command)), index) == Core.PlanRun{Core.mutant_input_id(Core.plan_command_mutant_at(command, index)), Core.RunCoveringTests{}, Core.PlanFilter{Core.ordered_covering_tests(Core.mutant_input_covering_tests(Core.plan_command_mutant_at(command, index)), Core.mutant_input_prior_killers(Core.plan_command_mutant_at(command, index)))}, Nil{}} : Core.MutantPlan}, noFalseTrue(hAcc))

def Laws.plan_open_static_ignore_static_covering_run(cmd, i, hAcc, hStaticPresent, hIgnore, hClosed, hStatic, hCountNeq):
  +c = cmd
  openStaticIgnoreCoveringAccepted(Core.missing_hit_count_ids(c), c, i, hAcc, hClosed, hStatic, hStaticPresent, hIgnore, hCountNeq)

def planWholeSuiteWithFalseFilter(+id: Nat, +has_filter: Bool, +filter_tests: +List<Nat>, +prior_killers: +List<Nat>, hFalse: {has_filter == False{} : Bool}) -> {Core.plan_whole_suite_with_filter(id, has_filter, filter_tests, prior_killers) == Core.PlanRun{id, Core.RunWholeSuite{}, Core.PlanNoFilter{}, prior_killers} : Core.MutantPlan}:
  match has_filter:
    case False{}:
      {==}
    case True{}:
      Empty.absurd({Core.plan_whole_suite_with_filter(id, True{}, filter_tests, prior_killers) == Core.PlanRun{id, Core.RunWholeSuite{}, Core.PlanNoFilter{}, prior_killers} : Core.MutantPlan}, noFalseTrue(Equal.sym(Bool, True{}, False{}, hFalse)))

def openStaticDisabledWholeOne(+mutant: Core.MutantPlanInput, +command: Core.PlanCommand, hClosed: {Core.mutant_input_closed(mutant) == False{} : Bool}, hStatic: {Core.mutant_input_static(mutant) == True{} : Bool}, hStaticPresent: {Core.plan_command_static_coverage_present(command) == True{} : Bool}, hIgnoreFalse: {Core.plan_command_ignore_static(command) == False{} : Bool}, hGlobalFalse: {Core.global_filter_present(Core.plan_command_global_filter(command)) == False{} : Bool}) -> {Core.decide_plan_one(mutant, command) == Core.PlanRun{Core.mutant_input_id(mutant), Core.RunWholeSuite{}, Core.PlanNoFilter{}, Core.mutant_input_prior_killers(mutant)} : Core.MutantPlan}:
  match mutant:
    case Core.MutantPlanInput{+mid, +closed, +status, +static, +covering_tests, +prior_killers, +hit}:
      match closed:
        case True{}:
          Empty.absurd({Core.decide_plan_one(mutant, command) == Core.PlanRun{Core.mutant_input_id(mutant), Core.RunWholeSuite{}, Core.PlanNoFilter{}, Core.mutant_input_prior_killers(mutant)} : Core.MutantPlan}, noFalseTrue(Equal.sym(Bool, True{}, False{}, hClosed)))
        case False{}:
          match static:
            case False{}:
              Empty.absurd({Core.decide_plan_one(mutant, command) == Core.PlanRun{Core.mutant_input_id(mutant), Core.RunWholeSuite{}, Core.PlanNoFilter{}, Core.mutant_input_prior_killers(mutant)} : Core.MutantPlan}, noFalseTrue(hStatic))
            case True{}:
              match command:
                case Core.PlanCommand{+mutants, +coverage, +ignore_static, +static_present, +global_filter}:
                  match coverage:
                    case Core.AnalysisPerTest{}:
                      match ignore_static:
                        case True{}:
                          Empty.absurd({Core.decide_plan_one(mutant, command) == Core.PlanRun{Core.mutant_input_id(mutant), Core.RunWholeSuite{}, Core.PlanNoFilter{}, Core.mutant_input_prior_killers(mutant)} : Core.MutantPlan}, noFalseTrue(Equal.sym(Bool, True{}, False{}, hIgnoreFalse)))
                        case False{}:
                          match static_present:
                            case False{}:
                              Empty.absurd({Core.decide_plan_one(mutant, command) == Core.PlanRun{Core.mutant_input_id(mutant), Core.RunWholeSuite{}, Core.PlanNoFilter{}, Core.mutant_input_prior_killers(mutant)} : Core.MutantPlan}, noFalseTrue(hStaticPresent))
                            case True{}:
                              match global_filter:
                                case Core.NoFilter{}:
                                  {==}
                                case Core.HasFilter{+filter_tests}:
                                  planWholeSuiteWithFalseFilter(Core.mutant_input_id(mutant), Nat.is_gt(Core.test_list_count(filter_tests), 0n), filter_tests, prior_killers, hGlobalFalse)
                    case Core.AnalysisOff{}:
                      match ignore_static:
                        case True{}:
                          Empty.absurd({Core.decide_plan_one(mutant, command) == Core.PlanRun{Core.mutant_input_id(mutant), Core.RunWholeSuite{}, Core.PlanNoFilter{}, Core.mutant_input_prior_killers(mutant)} : Core.MutantPlan}, noFalseTrue(Equal.sym(Bool, True{}, False{}, hIgnoreFalse)))
                        case False{}:
                          match static_present:
                            case False{}:
                              Empty.absurd({Core.decide_plan_one(mutant, command) == Core.PlanRun{Core.mutant_input_id(mutant), Core.RunWholeSuite{}, Core.PlanNoFilter{}, Core.mutant_input_prior_killers(mutant)} : Core.MutantPlan}, noFalseTrue(hStaticPresent))
                            case True{}:
                              match global_filter:
                                case Core.NoFilter{}:
                                  {==}
                                case Core.HasFilter{+filter_tests}:
                                  planWholeSuiteWithFalseFilter(Core.mutant_input_id(mutant), Nat.is_gt(Core.test_list_count(filter_tests), 0n), filter_tests, prior_killers, hGlobalFalse)
                    case Core.AnalysisAll{}:
                      match ignore_static:
                        case True{}:
                          Empty.absurd({Core.decide_plan_one(mutant, command) == Core.PlanRun{Core.mutant_input_id(mutant), Core.RunWholeSuite{}, Core.PlanNoFilter{}, Core.mutant_input_prior_killers(mutant)} : Core.MutantPlan}, noFalseTrue(Equal.sym(Bool, True{}, False{}, hIgnoreFalse)))
                        case False{}:
                          match static_present:
                            case False{}:
                              Empty.absurd({Core.decide_plan_one(mutant, command) == Core.PlanRun{Core.mutant_input_id(mutant), Core.RunWholeSuite{}, Core.PlanNoFilter{}, Core.mutant_input_prior_killers(mutant)} : Core.MutantPlan}, noFalseTrue(hStaticPresent))
                            case True{}:
                              match global_filter:
                                case Core.NoFilter{}:
                                  {==}
                                case Core.HasFilter{+filter_tests}:
                                  planWholeSuiteWithFalseFilter(Core.mutant_input_id(mutant), Nat.is_gt(Core.test_list_count(filter_tests), 0n), filter_tests, prior_killers, hGlobalFalse)

def openStaticDisabledWholeLoop(+mutants: +List<Core.MutantPlanInput>, +command: Core.PlanCommand, +index: Nat, hClosed: {Core.mutant_input_closed(Core.mutant_list_at(mutants, index)) == False{} : Bool}, hStatic: {Core.mutant_input_static(Core.mutant_list_at(mutants, index)) == True{} : Bool}, hStaticPresent: {Core.plan_command_static_coverage_present(command) == True{} : Bool}, hIgnoreFalse: {Core.plan_command_ignore_static(command) == False{} : Bool}, hGlobalFalse: {Core.global_filter_present(Core.plan_command_global_filter(command)) == False{} : Bool}) -> {Core.plan_decision_at(Core.plan_decisions_loop(mutants, command), index) == Core.PlanRun{Core.mutant_input_id(Core.mutant_list_at(mutants, index)), Core.RunWholeSuite{}, Core.PlanNoFilter{}, Core.mutant_input_prior_killers(Core.mutant_list_at(mutants, index))} : Core.MutantPlan}:
  match mutants:
    case Nil{}:
      Empty.absurd({Core.plan_decision_at(Core.plan_decisions_loop(Nil{}, command), index) == Core.PlanRun{Core.mutant_input_id(Core.mutant_list_at(Nil{}, index)), Core.RunWholeSuite{}, Core.PlanNoFilter{}, Core.mutant_input_prior_killers(Core.mutant_list_at(Nil{}, index))} : Core.MutantPlan}, noFalseTrue(hStatic))
    case (+mutant) <> (+rest):
      match index:
        case 0n:
          openStaticDisabledWholeOne(mutant, command, hClosed, hStatic, hStaticPresent, hIgnoreFalse, hGlobalFalse)
        case 1n+p:
          openStaticDisabledWholeLoop(rest, command, p, hClosed, hStatic, hStaticPresent, hIgnoreFalse, hGlobalFalse)

def openStaticDisabledWholeAccepted(+missing: +List<Nat>, +command: Core.PlanCommand, +index: Nat, hAcc: {Core.plan_accepted(Core.plan_by_missing(missing, command)) == True{} : Bool}, hClosed: {Core.mutant_input_closed(Core.plan_command_mutant_at(command, index)) == False{} : Bool}, hStatic: {Core.mutant_input_static(Core.plan_command_mutant_at(command, index)) == True{} : Bool}, hStaticPresent: {Core.plan_command_static_coverage_present(command) == True{} : Bool}, hIgnoreFalse: {Core.plan_command_ignore_static(command) == False{} : Bool}, hGlobalFalse: {Core.global_filter_present(Core.plan_command_global_filter(command)) == False{} : Bool}) -> {Core.plan_decision_at(Core.plan_decisions(Core.plan_by_missing(missing, command)), index) == Core.PlanRun{Core.mutant_input_id(Core.plan_command_mutant_at(command, index)), Core.RunWholeSuite{}, Core.PlanNoFilter{}, Core.mutant_input_prior_killers(Core.plan_command_mutant_at(command, index))} : Core.MutantPlan}:
  match missing:
    case Nil{}:
      openStaticDisabledWholeLoop(Core.plan_command_mutants(command), command, index, hClosed, hStatic, hStaticPresent, hIgnoreFalse, hGlobalFalse)
    case (+id) <> (+rest):
      Empty.absurd({Core.plan_decision_at(Core.plan_decisions(Core.plan_by_missing((id <> rest), command)), index) == Core.PlanRun{Core.mutant_input_id(Core.plan_command_mutant_at(command, index)), Core.RunWholeSuite{}, Core.PlanNoFilter{}, Core.mutant_input_prior_killers(Core.plan_command_mutant_at(command, index))} : Core.MutantPlan}, noFalseTrue(hAcc))

def Laws.plan_open_static_disabled_whole_suite_no_filter(cmd, i, hAcc, hStaticPresent, hIgnoreFalse, hClosed, hStatic, hGlobalFalse):
  +c = cmd
  openStaticDisabledWholeAccepted(Core.missing_hit_count_ids(c), c, i, hAcc, hClosed, hStatic, hStaticPresent, hIgnoreFalse, hGlobalFalse)

def orIntroLeft(+x: Bool, +y: Bool, hx: {x == True{} : Bool}) -> {Bool.or(x, y) == True{} : Bool}:
  match x:
    case True{}:
      {==}
    case False{}:
      Empty.absurd({Bool.or(False{}, y) == True{} : Bool}, noFalseTrue(hx))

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
          Empty.absurd({0n == 1n+q : Nat}, noFalseTrue(h))
    case 1n+p:
      match b:
        case 0n:
          Empty.absurd({1n+p == 0n : Nat}, noFalseTrue(h))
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
      Empty.absurd({Core.test_input_contains(tests, Core.first_prior_killer_id_loop(tests, Nil{})) == True{} : Bool}, noFalseTrue(hHas))
    case (+killer) <> (+rest):
      firstKillerContainedStep(tests, killer, rest, Core.test_input_contains(tests, killer), Core.has_prior_killer_loop(tests, rest), hHas, hh => hh, rh => firstKillerContainedLoop(tests, rest, rh))

def idsContainImplies(+tests: +List<Core.TestInput>, +id: Nat, h: {Core.test_list_contains(Core.test_ids_of(tests), id) == True{} : Bool}) -> {Core.test_input_contains(tests, id) == True{} : Bool}:
  match tests:
    case Nil{}:
      Empty.absurd({Core.test_input_contains(Nil{}, id) == True{} : Bool}, noFalseTrue(h))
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
      Empty.absurd({Core.test_input_contains(Nil{}, id) == True{} : Bool}, noFalseTrue(h))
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
      Empty.absurd({Core.test_input_contains(Nil{}, id) == True{} : Bool}, noFalseTrue(h))
    case Core.TestInput{+tid, +tr, +pos} <> (+rest):
      removeKillerSubsetStep(tid, tr, pos, rest, has, killer, id, Bool.and(has, Nat.is_eq(tid, killer)), hh => removeKillerSubset(rest, has, killer, id, hh), h)

def orderedFromFlagsNoForeign(+has: Bool, +killer: Nat, +tests: +List<Core.TestInput>, +id: Nat, h: {Core.test_list_contains(Core.ordered_from_flags(has, killer, tests), id) == True{} : Bool}, hKCont: {has == True{} : Bool} -> {Core.test_input_contains(tests, killer) == True{} : Bool}) -> {Core.test_input_contains(tests, id) == True{} : Bool}:
  match has:
    case True{}:
      +kCont = hKCont({==})
      orElim(Nat.is_eq(killer, id), Core.test_list_contains(Core.test_ids_of(Core.sort_tests(Core.remove_killer_tests(tests, True{}, killer))), id), Core.test_input_contains(tests, id), h, hEq => containsEqId(tests, killer, id, hEq, kCont), hTail => removeKillerSubset(tests, True{}, killer, id, sortContains(Core.remove_killer_tests(tests, True{}, killer), id, idsContainImplies(Core.sort_tests(Core.remove_killer_tests(tests, True{}, killer)), id, hTail))))
    case False{}:
      sortContains(tests, id, idsContainImplies(Core.sort_tests(tests), id, h))

def Laws.ordered_covering_tests_no_foreign_ids(tests, killers, id, h):
  +ts = tests
  +ks = killers
  +i = id
  orderedFromFlagsNoForeign(Core.has_prior_killer(ts, ks), Core.first_prior_killer_id(ts, ks), ts, i, h, hh => firstKillerContainedLoop(ts, ks, hh))

def orderedFromFlagsKillerFirstOnce(+has: Bool, +killer: Nat, +tests: +List<Core.TestInput>, hHas: {has == True{} : Bool}) -> {Core.test_list_at(Core.ordered_from_flags(has, killer, tests), 0n) == killer : Nat}:
  match has:
    case True{}:
      {==}
    case False{}:
      Empty.absurd({Core.test_list_at(Core.ordered_from_flags(False{}, killer, tests), 0n) == killer : Nat}, noFalseTrue(hHas))

def Laws.ordered_covering_tests_killer_first_once(tests, killers, hHas):
  +ts = tests
  +ks = killers
  orderedFromFlagsKillerFirstOnce(Core.has_prior_killer(ts, ks), Core.first_prior_killer_id(ts, ks), ts, hHas)

def addIfFalse(+cond: Bool, +n: Nat, h: {cond == False{} : Bool}) -> {Core.add_if(cond, n) == n : Nat}:
  match cond:
    case False{}:
      {==}
    case True{}:
      Empty.absurd({Core.add_if(True{}, n) == n : Nat}, noFalseTrue(Equal.sym(Bool, True{}, False{}, h)))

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
    noFalseTrue(falseTrue)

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

def Laws.ordered_covering_tests_non_killer_multiplicity(tests, killers, id, hNeq):
  +ts = tests
  +ks = killers
  +i = id
  +hKillFalse = natIsEqFalseOfNotEq(Core.first_prior_killer_id(ts, ks), i, hk => hNeq(Equal.sym(Nat, Core.first_prior_killer_id(ts, ks), i, hk)))
  orderedFromFlagsNonKillerMult(Core.has_prior_killer(ts, ks), Core.first_prior_killer_id(ts, ks), ts, i, hKillFalse)

def ltZeroIsFalse(+n: Nat) -> {Nat.is_lt(n, 0n) == False{} : Bool}:
  match n:
    case 0n:
      {==}
    case 1n+p:
      {==}

def falseOfTrueFalse(+x: Bool, +hT: {x == True{} : Bool}, +hF: {x == False{} : Bool}) -> Empty:
  noFalseTrue(Equal.trans(Bool, False{}, x, True{}, Equal.sym(Bool, x, False{}, hF), hT))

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
      Empty.absurd({Core.plan_decision_at(Core.plan_decisions(Core.plan_by_missing((id <> rest), command)), index) == Core.decide_plan_one(Core.plan_command_mutant_at(command, index), command) : Core.MutantPlan}, noFalseTrue(hAcc))

def natIsEqZeroTrue(+n: Nat, h: {n == 0n : Nat}) -> {Nat.is_eq(n, 0n) == True{} : Bool}:
  +c = Equal.cong(Nat, Bool, x => Nat.is_eq(x, 0n), n, 0n, h)
  Equal.trans(Bool, Nat.is_eq(n, 0n), Nat.is_eq(0n, 0n), True{}, c, {==})

def decideAfterUncoveredTrueNoCoverage(+mutant: Core.MutantPlanInput, +command: Core.PlanCommand, +uncovered: Bool, hTrue: {uncovered == True{} : Bool}) -> {Core.decide_after_uncovered(uncovered, mutant, command) == Core.PlanRun{Core.mutant_input_id(mutant), Core.RunNoCoverage{}, Core.PlanFilter{Nil{}}, Nil{}} : Core.MutantPlan}:
  match uncovered:
    case True{}:
      {==}
    case False{}:
      Empty.absurd({Core.decide_after_uncovered(False{}, mutant, command) == Core.PlanRun{Core.mutant_input_id(mutant), Core.RunNoCoverage{}, Core.PlanFilter{Nil{}}, Nil{}} : Core.MutantPlan}, noFalseTrue(hTrue))

def openPerTestOne(+mutant: Core.MutantPlanInput, +command: Core.PlanCommand, hClosed: {Core.mutant_input_closed(mutant) == False{} : Bool}, hCoverage: {Core.plan_command_coverage(command) == Core.AnalysisPerTest{} : Core.CoverageAnalysis}, hStaticFalse: {Core.mutant_input_static(mutant) == False{} : Bool}, hCountZero: {Core.test_input_count(Core.mutant_input_covering_tests(mutant)) == 0n : Nat}) -> {Core.decide_plan_one(mutant, command) == Core.PlanRun{Core.mutant_input_id(mutant), Core.RunNoCoverage{}, Core.PlanFilter{Nil{}}, Nil{}} : Core.MutantPlan}:
  match mutant:
    case Core.MutantPlanInput{+mid, +closed, +status, +static, +covering_tests, +prior_killers, +hit}:
      match closed:
        case True{}:
          Empty.absurd({Core.decide_plan_one(mutant, command) == Core.PlanRun{Core.mutant_input_id(mutant), Core.RunNoCoverage{}, Core.PlanFilter{Nil{}}, Nil{}} : Core.MutantPlan}, noFalseTrue(Equal.sym(Bool, True{}, False{}, hClosed)))
        case False{}:
          match static:
            case True{}:
              Empty.absurd({Core.decide_plan_one(mutant, command) == Core.PlanRun{Core.mutant_input_id(mutant), Core.RunNoCoverage{}, Core.PlanFilter{Nil{}}, Nil{}} : Core.MutantPlan}, noFalseTrue(Equal.sym(Bool, True{}, False{}, hStaticFalse)))
            case False{}:
              match command:
                case Core.PlanCommand{+mutants, +coverage, +ignore_static, +static_present, +global_filter}:
                  match coverage:
                    case Core.AnalysisPerTest{}:
                      +covered = Nat.is_eq(Core.test_input_count(covering_tests), 0n)
                      +coveredTrue = natIsEqZeroTrue(Core.test_input_count(covering_tests), hCountZero)
                      decideAfterUncoveredTrueNoCoverage(mutant, command, covered, coveredTrue)
                    case Core.AnalysisOff{}:
                      Empty.absurd({Core.decide_plan_one(mutant, command) == Core.PlanRun{Core.mutant_input_id(mutant), Core.RunNoCoverage{}, Core.PlanFilter{Nil{}}, Nil{}} : Core.MutantPlan}, noFalseTrue(Equal.cong(Core.CoverageAnalysis, Bool, c => Core.coverage_is_per_test(c), Core.AnalysisOff{}, Core.AnalysisPerTest{}, hCoverage)))
                    case Core.AnalysisAll{}:
                      Empty.absurd({Core.decide_plan_one(mutant, command) == Core.PlanRun{Core.mutant_input_id(mutant), Core.RunNoCoverage{}, Core.PlanFilter{Nil{}}, Nil{}} : Core.MutantPlan}, noFalseTrue(Equal.cong(Core.CoverageAnalysis, Bool, c => Core.coverage_is_per_test(c), Core.AnalysisAll{}, Core.AnalysisPerTest{}, hCoverage)))

def Laws.plan_open_per_test_no_coverage_run(cmd, i, hLt, hAcc, hClosed, hCoverage, hStaticFalse, hCountZero):
  +c = cmd
  +ix = i
  +dec = acceptedPlanDecisionAtGuarded(Core.missing_hit_count_ids(c), c, ix, hAcc, hLt)
  +plan = openPerTestOne(Core.plan_command_mutant_at(c, ix), c, hClosed, hCoverage, hStaticFalse, hCountZero)
  Equal.trans(Core.MutantPlan, Core.plan_decision_at(Core.plan_decisions(Core.plan_mutant_tests(c)), ix), Core.decide_plan_one(Core.plan_command_mutant_at(c, ix), c), Core.PlanRun{Core.mutant_input_id(Core.plan_command_mutant_at(c, ix)), Core.RunNoCoverage{}, Core.PlanFilter{Nil{}}, Nil{}}, dec, plan)

def openNoStaticWholeOne(+mutant: Core.MutantPlanInput, +command: Core.PlanCommand, hStaticPresentFalse: {Core.plan_command_static_coverage_present(command) == False{} : Bool}, hClosed: {Core.mutant_input_closed(mutant) == False{} : Bool}, hGlobalFalse: {Core.global_filter_present(Core.plan_command_global_filter(command)) == False{} : Bool}, hCoverageNotPerTest: {Core.coverage_is_per_test(Core.plan_command_coverage(command)) == False{} : Bool}) -> {Core.decide_plan_one(mutant, command) == Core.PlanRun{Core.mutant_input_id(mutant), Core.RunWholeSuite{}, Core.PlanNoFilter{}, Core.mutant_input_prior_killers(mutant)} : Core.MutantPlan}:
  match mutant:
    case Core.MutantPlanInput{+mid, +closed, +status, +static, +covering_tests, +prior_killers, +hit}:
      match closed:
        case True{}:
          Empty.absurd({Core.decide_plan_one(mutant, command) == Core.PlanRun{Core.mutant_input_id(mutant), Core.RunWholeSuite{}, Core.PlanNoFilter{}, Core.mutant_input_prior_killers(mutant)} : Core.MutantPlan}, noFalseTrue(Equal.sym(Bool, True{}, False{}, hClosed)))
        case False{}:
          match command:
            case Core.PlanCommand{+mutants, +coverage, +ignore_static, +static_present, +global_filter}:
              match coverage:
                case Core.AnalysisPerTest{}:
                  Empty.absurd({Core.decide_plan_one(mutant, command) == Core.PlanRun{Core.mutant_input_id(mutant), Core.RunWholeSuite{}, Core.PlanNoFilter{}, Core.mutant_input_prior_killers(mutant)} : Core.MutantPlan}, noFalseTrue(Equal.sym(Bool, True{}, False{}, hCoverageNotPerTest)))
                case Core.AnalysisOff{}:
                  match static_present:
                    case True{}:
                      Empty.absurd({Core.decide_plan_one(mutant, command) == Core.PlanRun{Core.mutant_input_id(mutant), Core.RunWholeSuite{}, Core.PlanNoFilter{}, Core.mutant_input_prior_killers(mutant)} : Core.MutantPlan}, noFalseTrue(Equal.sym(Bool, True{}, False{}, hStaticPresentFalse)))
                    case False{}:
                      match global_filter:
                        case Core.NoFilter{}:
                          {==}
                        case Core.HasFilter{+filter_tests}:
                          planWholeSuiteWithFalseFilter(Core.mutant_input_id(mutant), Nat.is_gt(Core.test_list_count(filter_tests), 0n), filter_tests, Core.mutant_input_prior_killers(mutant), hGlobalFalse)
                case Core.AnalysisAll{}:
                  match static_present:
                    case True{}:
                      Empty.absurd({Core.decide_plan_one(mutant, command) == Core.PlanRun{Core.mutant_input_id(mutant), Core.RunWholeSuite{}, Core.PlanNoFilter{}, Core.mutant_input_prior_killers(mutant)} : Core.MutantPlan}, noFalseTrue(Equal.sym(Bool, True{}, False{}, hStaticPresentFalse)))
                    case False{}:
                      match global_filter:
                        case Core.NoFilter{}:
                          {==}
                        case Core.HasFilter{+filter_tests}:
                          planWholeSuiteWithFalseFilter(Core.mutant_input_id(mutant), Nat.is_gt(Core.test_list_count(filter_tests), 0n), filter_tests, Core.mutant_input_prior_killers(mutant), hGlobalFalse)

def Laws.plan_open_no_static_map_whole_suite_no_filter(cmd, i, hLt, hAcc, hStaticPresentFalse, hClosed, hGlobalFalse, hCoverageNotPerTest):
  +c = cmd
  +ix = i
  +dec = acceptedPlanDecisionAtGuarded(Core.missing_hit_count_ids(c), c, ix, hAcc, hLt)
  +plan = openNoStaticWholeOne(Core.plan_command_mutant_at(c, ix), c, hStaticPresentFalse, hClosed, hGlobalFalse, hCoverageNotPerTest)
  Equal.trans(Core.MutantPlan, Core.plan_decision_at(Core.plan_decisions(Core.plan_mutant_tests(c)), ix), Core.decide_plan_one(Core.plan_command_mutant_at(c, ix), c), Core.PlanRun{Core.mutant_input_id(Core.plan_command_mutant_at(c, ix)), Core.RunWholeSuite{}, Core.PlanNoFilter{}, Core.mutant_input_prior_killers(Core.plan_command_mutant_at(c, ix))}, dec, plan)

def passedDecisionAt(+entries: +List<Core.CheckedEntry>, +base: Nat, +query: Nat, +want: Nat, hW: {Nat.add(base, query) == want : Nat}, hPass: {Core.check_outcome_is_passed(Core.checked_entry_outcome(Core.checked_entry_at(entries, query))) == True{} : Bool}, hLt: {Nat.is_lt(query, Core.checked_entry_count(entries)) == True{} : Bool}) -> {Core.checked_decision_at(Core.partition_loop(entries, base), query) == Core.CheckedPlanPassed{Core.checked_entry_mutant(Core.checked_entry_at(entries, query)), want} : Core.CheckedPlanDecision}:
  match entries:
    case Nil{}:
      Empty.absurd({Core.checked_decision_at(Core.partition_loop(Nil{}, base), query) == Core.CheckedPlanPassed{Core.checked_entry_mutant(Core.checked_entry_at(Nil{}, query)), want} : Core.CheckedPlanDecision}, falseOfTrueFalse(Nat.is_lt(query, 0n), hLt, ltZeroIsFalse(query)))
    case Core.CheckedEntry{+mutant, +outcome} <> (+rest):
      match outcome:
        case Core.CheckPassed{}:
          match query:
            case 0n:
              +baseEq = baseAtLeaf(base, want, hW)
              %baseEq : {Core.CheckedPlanPassed{mutant, base} == Core.CheckedPlanPassed{mutant, _} : Core.CheckedPlanDecision}
              {==}
            case 1n+p:
              passedDecisionAt(rest, Nat.add(base, 1n), p, want, Equal.trans(Nat, Nat.add(Nat.add(base, 1n), p), Nat.add(base, Nat.add(1n, p)), want, natAddAssoc(base, 1n, p), hW), hPass, hLt)
        case Core.CheckFailed{+reason}:
          match query:
            case 0n:
              Empty.absurd({Core.checked_decision_at(Core.partition_loop(Core.CheckedEntry{mutant, Core.CheckFailed{reason}} <> rest, base), 0n) == Core.CheckedPlanPassed{Core.checked_entry_mutant(Core.CheckedEntry{mutant, Core.CheckFailed{reason}}), want} : Core.CheckedPlanDecision}, noFalseTrue(hPass))
            case 1n+p:
              passedDecisionAt(rest, Nat.add(base, 1n), p, want, Equal.trans(Nat, Nat.add(Nat.add(base, 1n), p), Nat.add(base, Nat.add(1n, p)), want, natAddAssoc(base, 1n, p), hW), hPass, hLt)
        case Core.CheckIgnored{+reason}:
          match query:
            case 0n:
              Empty.absurd({Core.checked_decision_at(Core.partition_loop(Core.CheckedEntry{mutant, Core.CheckIgnored{reason}} <> rest, base), 0n) == Core.CheckedPlanPassed{Core.checked_entry_mutant(Core.CheckedEntry{mutant, Core.CheckIgnored{reason}}), want} : Core.CheckedPlanDecision}, noFalseTrue(hPass))
            case 1n+p:
              passedDecisionAt(rest, Nat.add(base, 1n), p, want, Equal.trans(Nat, Nat.add(Nat.add(base, 1n), p), Nat.add(base, Nat.add(1n, p)), want, natAddAssoc(base, 1n, p), hW), hPass, hLt)

def Laws.partition_checked_plans_passed_binding(entries, i, hLt, hPass):
  +es = entries
  +ix = i
  passedDecisionAt(es, 0n, ix, ix, {==}, hPass, hLt)

def Laws.settlements_checked_ignored_preserves_reason(remembered, early, checked, id, reason):
  +rm = remembered
  +er = early
  +ck = checked
  +i = id
  +rn = reason
  +a1 = kindReasonOccAppend(Core.remembered_settlements_loop(rm), Core.append_settlements(Core.early_settlements_loop(er), Core.checked_settlements_loop(ck)), i, 1n, rn)
  +a2 = kindReasonOccAppend(Core.early_settlements_loop(er), Core.checked_settlements_loop(ck), i, 1n, rn)
  +mid = Equal.cong(Nat, Nat, x => Nat.add(Core.settlement_kind_reason_count_loop(Core.remembered_settlements_loop(rm), i, 1n, rn), x), Core.settlement_kind_reason_count_loop(Core.append_settlements(Core.early_settlements_loop(er), Core.checked_settlements_loop(ck)), i, 1n, rn), Nat.add(Core.settlement_kind_reason_count_loop(Core.early_settlements_loop(er), i, 1n, rn), Core.settlement_kind_reason_count_loop(Core.checked_settlements_loop(ck), i, 1n, rn)), a2)
  +ab = Equal.trans(Nat, Core.settlement_kind_reason_count_loop(Core.append_settlements(Core.remembered_settlements_loop(rm), Core.append_settlements(Core.early_settlements_loop(er), Core.checked_settlements_loop(ck))), i, 1n, rn), Nat.add(Core.settlement_kind_reason_count_loop(Core.remembered_settlements_loop(rm), i, 1n, rn), Core.settlement_kind_reason_count_loop(Core.append_settlements(Core.early_settlements_loop(er), Core.checked_settlements_loop(ck)), i, 1n, rn)), Nat.add(Core.settlement_kind_reason_count_loop(Core.remembered_settlements_loop(rm), i, 1n, rn), Nat.add(Core.settlement_kind_reason_count_loop(Core.early_settlements_loop(er), i, 1n, rn), Core.settlement_kind_reason_count_loop(Core.checked_settlements_loop(ck), i, 1n, rn))), a1, mid)
  +pChecked = checkedIgnoredReasonOcc(ck, i, rn)
  +zRem = rememberedNoIgnoredCheckReason(rm, i, rn)
  +zEarly = earlyNoIgnoredCheckReason(er, i, rn)
  +c1 = Equal.cong(Nat, Nat, x => Nat.add(x, Nat.add(Core.settlement_kind_reason_count_loop(Core.early_settlements_loop(er), i, 1n, rn), Core.settlement_kind_reason_count_loop(Core.checked_settlements_loop(ck), i, 1n, rn))), Core.settlement_kind_reason_count_loop(Core.remembered_settlements_loop(rm), i, 1n, rn), 0n, zRem)
  +c2 = Equal.cong(Nat, Nat, x => Nat.add(0n, Nat.add(x, Core.settlement_kind_reason_count_loop(Core.checked_settlements_loop(ck), i, 1n, rn))), Core.settlement_kind_reason_count_loop(Core.early_settlements_loop(er), i, 1n, rn), 0n, zEarly)
  +c3 = Equal.cong(Nat, Nat, x => Nat.add(0n, Nat.add(0n, x)), Core.settlement_kind_reason_count_loop(Core.checked_settlements_loop(ck), i, 1n, rn), Core.entry_status_reason_id_count_loop(ck, i, 7n, rn), pChecked)
  Equal.trans(Nat, Core.settlement_kind_reason_occurrences(Core.settlements_of(rm, er, ck), i, Core.SettlementIgnoredAtCheck{}, rn), Nat.add(Core.settlement_kind_reason_count_loop(Core.remembered_settlements_loop(rm), i, 1n, rn), Nat.add(Core.settlement_kind_reason_count_loop(Core.early_settlements_loop(er), i, 1n, rn), Core.settlement_kind_reason_count_loop(Core.checked_settlements_loop(ck), i, 1n, rn))), Core.entry_status_reason_id_count_loop(ck, i, 7n, rn), ab, Equal.trans(Nat, Nat.add(Core.settlement_kind_reason_count_loop(Core.remembered_settlements_loop(rm), i, 1n, rn), Nat.add(Core.settlement_kind_reason_count_loop(Core.early_settlements_loop(er), i, 1n, rn), Core.settlement_kind_reason_count_loop(Core.checked_settlements_loop(ck), i, 1n, rn))), Nat.add(Core.settlement_kind_reason_count_loop(Core.early_settlements_loop(er), i, 1n, rn), Core.settlement_kind_reason_count_loop(Core.checked_settlements_loop(ck), i, 1n, rn)), Core.entry_status_reason_id_count_loop(ck, i, 7n, rn), c1, Equal.trans(Nat, Nat.add(Core.settlement_kind_reason_count_loop(Core.early_settlements_loop(er), i, 1n, rn), Core.settlement_kind_reason_count_loop(Core.checked_settlements_loop(ck), i, 1n, rn)), Core.settlement_kind_reason_count_loop(Core.checked_settlements_loop(ck), i, 1n, rn), Core.entry_status_reason_id_count_loop(ck, i, 7n, rn), c2, c3)))
