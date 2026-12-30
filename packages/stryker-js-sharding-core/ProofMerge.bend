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

def natAddZeroRight(+a: Nat) -> {Nat.add(a, 0n) == a : Nat}:
  match a:
    case 0n:
      {==}
    case 1n+p:
      %natAddZeroRight(p) : {1n+Nat.add(p, 0n) == 1n+_ : Nat}
      {==}

def natAddSuccRight(+a: Nat, +n: Nat) -> {Nat.add(a, 1n+n) == 1n+Nat.add(a, n) : Nat}:
  match a:
    case 0n:
      {==}
    case 1n+p:
      Equal.cong(Nat, Nat, x => 1n+x, Nat.add(p, 1n+n), 1n+Nat.add(p, n), natAddSuccRight(p, n))

def natAddAssoc(+a: Nat, +b: Nat, +c: Nat) -> {Nat.add(Nat.add(a, b), c) == Nat.add(a, Nat.add(b, c)) : Nat}:
  match a:
    case 0n:
      {==}
    case 1n+p:
      Equal.cong(Nat, Nat, x => 1n+x, Nat.add(Nat.add(p, b), c), Nat.add(p, Nat.add(b, c)), natAddAssoc(p, b, c))

def natAddComm(+a: Nat, +b: Nat) -> {Nat.add(a, b) == Nat.add(b, a) : Nat}:
  match a:
    case 0n:
      Equal.sym(Nat, Nat.add(b, 0n), b, natAddZeroRight(b))
    case 1n+p:
      Equal.trans(Nat,
        Nat.add(1n+p, b),
        1n+Nat.add(b, p),
        Nat.add(b, 1n+p),
        Equal.cong(Nat, Nat, x => 1n+x, Nat.add(p, b), Nat.add(b, p), natAddComm(p, b)),
        Equal.sym(Nat, Nat.add(b, 1n+p), 1n+Nat.add(b, p), natAddSuccRight(b, p)))

def addIfAssoc(+cond: Bool, +base: Nat, +tail: Nat) -> {Nat.add(Core.add_if(cond, base), tail) == Nat.add(base, Nat.add(Core.add_if(cond, 0n), tail)) : Nat}:
  match cond:
    case True{}:
      natAddAssoc(base, 1n, tail)
    case False{}:
      {==}

def addCountZero(+cond: Bool, +base: Nat) -> {Core.add_count_if(cond, 0n, base) == base : Nat}:
  match cond:
    case True{}:
      natAddZeroRight(base)
    case False{}:
      {==}

def mergedCountAddBase(+verdicts: +List<Core.MergedVerdict>, +project: Nat, +id: Nat, +base: Nat) -> {Core.merged_verdicts_count(verdicts, project, id, base) == Nat.add(base, Core.merged_verdicts_count(verdicts, project, id, 0n)) : Nat}:
  match verdicts:
    case Nil{}:
      Equal.sym(Nat, Nat.add(base, 0n), base, natAddZeroRight(base))
    case Core.MergedVerdict{+p, +i, +st} <> (+rest):
      +cond = Bool.and(Nat.is_eq(p, project), Nat.is_eq(i, id))
      +tail0 = Core.merged_verdicts_count(rest, project, id, 0n)
      +ihBase = mergedCountAddBase(rest, project, id, Core.add_if(cond, base))
      +ihZero = mergedCountAddBase(rest, project, id, Core.add_if(cond, 0n))
      +step1 = ihBase
      +step2 = addIfAssoc(cond, base, tail0)
      +step3 = Equal.sym(Nat,
        Nat.add(base, Core.merged_verdicts_count(rest, project, id, Core.add_if(cond, 0n))),
        Nat.add(base, Nat.add(Core.add_if(cond, 0n), tail0)),
        Equal.cong(Nat, Nat, x => Nat.add(base, x),
          Core.merged_verdicts_count(rest, project, id, Core.add_if(cond, 0n)),
          Nat.add(Core.add_if(cond, 0n), tail0),
          ihZero))
      Equal.trans(Nat,
        Core.merged_verdicts_count(Core.MergedVerdict{p, i, st} <> rest, project, id, base),
        Nat.add(Core.add_if(cond, base), tail0),
        Nat.add(base, Core.merged_verdicts_count(Core.MergedVerdict{p, i, st} <> rest, project, id, 0n)),
        step1,
        Equal.trans(Nat,
          Nat.add(Core.add_if(cond, base), tail0),
          Nat.add(base, Nat.add(Core.add_if(cond, 0n), tail0)),
          Nat.add(base, Core.merged_verdicts_count(Core.MergedVerdict{p, i, st} <> rest, project, id, 0n)),
          step2,
          step3))

def countIdsAddBase(+verdicts: +List<Core.Verdict>, +id: Nat, +base: Nat) -> {Core.count_verdict_ids(verdicts, id, base) == Nat.add(base, Core.count_verdict_ids(verdicts, id, 0n)) : Nat}:
  match verdicts:
    case Nil{}:
      Equal.sym(Nat, Nat.add(base, 0n), base, natAddZeroRight(base))
    case Core.Verdict{+vid, +st} <> (+rest):
      +cond = Nat.is_eq(vid, id)
      +tail0 = Core.count_verdict_ids(rest, id, 0n)
      +ihBase = countIdsAddBase(rest, id, Core.add_if(cond, base))
      +ihZero = countIdsAddBase(rest, id, Core.add_if(cond, 0n))
      +step2 = addIfAssoc(cond, base, tail0)
      +step3 = Equal.sym(Nat,
        Nat.add(base, Core.count_verdict_ids(rest, id, Core.add_if(cond, 0n))),
        Nat.add(base, Nat.add(Core.add_if(cond, 0n), tail0)),
        Equal.cong(Nat, Nat, x => Nat.add(base, x),
          Core.count_verdict_ids(rest, id, Core.add_if(cond, 0n)),
          Nat.add(Core.add_if(cond, 0n), tail0),
          ihZero))
      Equal.trans(Nat,
        Core.count_verdict_ids(Core.Verdict{vid, st} <> rest, id, base),
        Nat.add(Core.add_if(cond, base), tail0),
        Nat.add(base, Core.count_verdict_ids(Core.Verdict{vid, st} <> rest, id, 0n)),
        ihBase,
        Equal.trans(Nat,
          Nat.add(Core.add_if(cond, base), tail0),
          Nat.add(base, Nat.add(Core.add_if(cond, 0n), tail0)),
          Nat.add(base, Core.count_verdict_ids(Core.Verdict{vid, st} <> rest, id, 0n)),
          step2,
          step3))

def acceptedStepArithmetic(+p: Bool, +v: Bool, +base: Nat, +c: Nat, +accCount: Nat) -> {Nat.add(Core.add_count_if(p, c, base), Nat.add(Core.add_if(Bool.and(p, v), 0n), accCount)) == Nat.add(Core.add_count_if(p, Nat.add(Core.add_if(v, 0n), c), base), accCount) : Nat}:
  match p:
    case True{}:
      match v:
        case True{}:
          +inner = Equal.trans(Nat,
            Nat.add(Nat.add(base, c), 1n),
            Nat.add(base, Nat.add(c, 1n)),
            Nat.add(base, Nat.add(1n, c)),
            natAddAssoc(base, c, 1n),
            Equal.cong(Nat, Nat, x => Nat.add(base, x), Nat.add(c, 1n), Nat.add(1n, c), natAddComm(c, 1n)))
          Equal.trans(Nat,
            Nat.add(Nat.add(base, c), Nat.add(1n, accCount)),
            Nat.add(Nat.add(Nat.add(base, c), 1n), accCount),
            Nat.add(Nat.add(base, Nat.add(1n, c)), accCount),
            Equal.sym(Nat, Nat.add(Nat.add(Nat.add(base, c), 1n), accCount), Nat.add(Nat.add(base, c), Nat.add(1n, accCount)), natAddAssoc(Nat.add(base, c), 1n, accCount)),
            Equal.cong(Nat, Nat, x => Nat.add(x, accCount), Nat.add(Nat.add(base, c), 1n), Nat.add(base, Nat.add(1n, c)), inner))
        case False{}:
          {==}
    case False{}:
      match v:
        case True{}:
          {==}
        case False{}:
          {==}
def acceptedListCount(+verdicts: +List<Core.Verdict>, +project: Nat, +acc: +List<Core.MergedVerdict>, +queryProject: Nat, +queryId: Nat, +base: Nat) -> {Core.merged_verdicts_count(Core.accepted_verdicts_list(verdicts, project, acc), queryProject, queryId, base) == Nat.add(Core.add_count_if(Nat.is_eq(project, queryProject), Core.count_verdict_ids(verdicts, queryId, 0n), base), Core.merged_verdicts_count(acc, queryProject, queryId, 0n)) : Nat}:
  match verdicts:
    case Nil{}:
      +cond = Nat.is_eq(project, queryProject)
      +acc0 = Core.merged_verdicts_count(acc, queryProject, queryId, 0n)
      +step1 = mergedCountAddBase(acc, queryProject, queryId, base)
      +step2 = Equal.sym(Nat,
        Nat.add(Core.add_count_if(cond, 0n, base), acc0),
        Nat.add(base, acc0),
        Equal.cong(Nat, Nat, x => Nat.add(x, acc0),
          Core.add_count_if(cond, 0n, base),
          base,
          addCountZero(cond, base)))
      Equal.trans(Nat,
        Core.merged_verdicts_count(Core.accepted_verdicts_list(Nil{}, project, acc), queryProject, queryId, base),
        Nat.add(base, acc0),
        Nat.add(Core.add_count_if(cond, 0n, base), acc0),
        step1,
        step2)
    case Core.Verdict{+vid, +st} <> (+rest):
      +cond = Nat.is_eq(project, queryProject)
      +vidCond = Nat.is_eq(vid, queryId)
      +matchV = Bool.and(cond, vidCond)
      +accNew : +List<Core.MergedVerdict> = Core.MergedVerdict{project, vid, st} <> acc
      +ih = acceptedListCount(rest, project, accNew, queryProject, queryId, base)
      +tailIds = Core.count_verdict_ids(rest, queryId, 0n)
      +accCount = Core.merged_verdicts_count(acc, queryProject, queryId, 0n)
      +accNewCount = Core.merged_verdicts_count(accNew, queryProject, queryId, 0n)
      +ihAcc = mergedCountAddBase(acc, queryProject, queryId, Core.add_if(matchV, 0n))
      +stepAcc = Equal.cong(Nat, Nat, x => Nat.add(Core.add_count_if(cond, tailIds, base), x), accNewCount, Nat.add(Core.add_if(matchV, 0n), accCount), ihAcc)
      +countIdsCons = Core.count_verdict_ids(Core.Verdict{vid, st} <> rest, queryId, 0n)
      +ihIds = countIdsAddBase(rest, queryId, Core.add_if(vidCond, 0n))
      +stepIds = Equal.cong(Nat, Nat, x => Nat.add(Core.add_count_if(cond, x, base), accCount), countIdsCons, Nat.add(Core.add_if(vidCond, 0n), tailIds), ihIds)
      +stepArith = acceptedStepArithmetic(cond, vidCond, base, tailIds, accCount)
      Equal.trans(Nat,
        Core.merged_verdicts_count(Core.accepted_verdicts_list(Core.Verdict{vid, st} <> rest, project, acc), queryProject, queryId, base),
        Nat.add(Core.add_count_if(cond, tailIds, base), accNewCount),
        Nat.add(Core.add_count_if(cond, countIdsCons, base), accCount),
        ih,
        Equal.trans(Nat,
          Nat.add(Core.add_count_if(cond, tailIds, base), accNewCount),
          Nat.add(Core.add_count_if(cond, tailIds, base), Nat.add(Core.add_if(matchV, 0n), accCount)),
          Nat.add(Core.add_count_if(cond, countIdsCons, base), accCount),
          stepAcc,
          Equal.trans(Nat,
            Nat.add(Core.add_count_if(cond, tailIds, base), Nat.add(Core.add_if(matchV, 0n), accCount)),
            Nat.add(Core.add_count_if(cond, Nat.add(Core.add_if(vidCond, 0n), tailIds), base), accCount),
            Nat.add(Core.add_count_if(cond, countIdsCons, base), accCount),
            stepArith,
            Equal.sym(Nat,
              Nat.add(Core.add_count_if(cond, countIdsCons, base), accCount),
              Nat.add(Core.add_count_if(cond, Nat.add(Core.add_if(vidCond, 0n), tailIds), base), accCount),
              stepIds))))

def natAddSwap(+a: Nat, +m: Nat, +b: Nat) -> {Nat.add(a, Nat.add(m, b)) == Nat.add(Nat.add(m, a), b) : Nat}:
  Equal.trans(Nat,
    Nat.add(a, Nat.add(m, b)),
    Nat.add(Nat.add(a, m), b),
    Nat.add(Nat.add(m, a), b),
    Equal.sym(Nat, Nat.add(Nat.add(a, m), b), Nat.add(a, Nat.add(m, b)), natAddAssoc(a, m, b)),
    Equal.cong(Nat, Nat, x => Nat.add(x, b), Nat.add(a, m), Nat.add(m, a), natAddComm(a, m)))

def countReverseGo(+xs: +List<Core.MergedVerdict>, +acc: +List<Core.MergedVerdict>, +project: Nat, +id: Nat) -> {Core.merged_verdicts_count(List.reverse.go(&2, Core.MergedVerdict, xs, acc), project, id, 0n) == Nat.add(Core.merged_verdicts_count(xs, project, id, 0n), Core.merged_verdicts_count(acc, project, id, 0n)) : Nat}:
  match xs:
    case Nil{}:
      {==}
    case Core.MergedVerdict{+vp, +vi, +st} <> (+rest):
      +cond = Bool.and(Nat.is_eq(vp, project), Nat.is_eq(vi, id))
      +m = Core.add_if(cond, 0n)
      +accHead : +List<Core.MergedVerdict> = Core.MergedVerdict{vp, vi, st} <> acc
      +ih = countReverseGo(rest, accHead, project, id)
      +t0 = Core.merged_verdicts_count(rest, project, id, 0n)
      +a0 = Core.merged_verdicts_count(acc, project, id, 0n)
      +ihAcc = mergedCountAddBase(acc, project, id, m)
      +stepAcc = Equal.cong(Nat, Nat, x => Nat.add(t0, x), Core.merged_verdicts_count(accHead, project, id, 0n), Nat.add(m, a0), ihAcc)
      +stepSwap = natAddSwap(t0, m, a0)
      +ihHeadRest = mergedCountAddBase(rest, project, id, m)
      +stepTarget = Equal.sym(Nat,
        Nat.add(Core.merged_verdicts_count(Core.MergedVerdict{vp, vi, st} <> rest, project, id, 0n), a0),
        Nat.add(Nat.add(m, t0), a0),
        Equal.cong(Nat, Nat, x => Nat.add(x, a0),
          Core.merged_verdicts_count(Core.MergedVerdict{vp, vi, st} <> rest, project, id, 0n),
          Nat.add(m, t0),
          ihHeadRest))
      Equal.trans(Nat,
        Core.merged_verdicts_count(List.reverse.go(&2, Core.MergedVerdict, Core.MergedVerdict{vp, vi, st} <> rest, acc), project, id, 0n),
        Nat.add(t0, Core.merged_verdicts_count(accHead, project, id, 0n)),
        Nat.add(Core.merged_verdicts_count(Core.MergedVerdict{vp, vi, st} <> rest, project, id, 0n), a0),
        ih,
        Equal.trans(Nat,
          Nat.add(t0, Core.merged_verdicts_count(accHead, project, id, 0n)),
          Nat.add(t0, Nat.add(m, a0)),
          Nat.add(Core.merged_verdicts_count(Core.MergedVerdict{vp, vi, st} <> rest, project, id, 0n), a0),
          stepAcc,
          Equal.trans(Nat,
            Nat.add(t0, Nat.add(m, a0)),
            Nat.add(Nat.add(m, t0), a0),
            Nat.add(Core.merged_verdicts_count(Core.MergedVerdict{vp, vi, st} <> rest, project, id, 0n), a0),
            stepSwap,
            stepTarget)))

def mergedCountReverseZero(+xs: +List<Core.MergedVerdict>, +project: Nat, +id: Nat) -> {Core.merged_verdicts_count(List.reverse(&2, Core.MergedVerdict, xs), project, id, 0n) == Core.merged_verdicts_count(xs, project, id, 0n) : Nat}:
  +go = countReverseGo(xs, Nil{}, project, id)
  +zero = natAddZeroRight(Core.merged_verdicts_count(xs, project, id, 0n))
  Equal.trans(Nat,
    Core.merged_verdicts_count(List.reverse(&2, Core.MergedVerdict, xs), project, id, 0n),
    Nat.add(Core.merged_verdicts_count(xs, project, id, 0n), Core.merged_verdicts_count(Nil{}, project, id, 0n)),
    Core.merged_verdicts_count(xs, project, id, 0n),
    go,
    zero)

def mergedCountReverse(+xs: +List<Core.MergedVerdict>, +project: Nat, +id: Nat, +base: Nat) -> {Core.merged_verdicts_count(List.reverse(&2, Core.MergedVerdict, xs), project, id, base) == Core.merged_verdicts_count(xs, project, id, base) : Nat}:
  +revBase = mergedCountAddBase(List.reverse(&2, Core.MergedVerdict, xs), project, id, base)
  +revZero = mergedCountReverseZero(xs, project, id)
  +origBase = mergedCountAddBase(xs, project, id, base)
  Equal.trans(Nat,
    Core.merged_verdicts_count(List.reverse(&2, Core.MergedVerdict, xs), project, id, base),
    Nat.add(base, Core.merged_verdicts_count(List.reverse(&2, Core.MergedVerdict, xs), project, id, 0n)),
    Core.merged_verdicts_count(xs, project, id, base),
    revBase,
    Equal.trans(Nat,
      Nat.add(base, Core.merged_verdicts_count(List.reverse(&2, Core.MergedVerdict, xs), project, id, 0n)),
      Nat.add(base, Core.merged_verdicts_count(xs, project, id, 0n)),
      Core.merged_verdicts_count(xs, project, id, base),
      Equal.cong(Nat, Nat, x => Nat.add(base, x),
        Core.merged_verdicts_count(List.reverse(&2, Core.MergedVerdict, xs), project, id, 0n),
        Core.merged_verdicts_count(xs, project, id, 0n),
        revZero),
      Equal.sym(Nat, Core.merged_verdicts_count(xs, project, id, base), Nat.add(base, Core.merged_verdicts_count(xs, project, id, 0n)), origBase)))

def addCountCommute(+cond: Bool, +k: Nat, +base: Nat, +accCount: Nat) -> {Nat.add(Core.add_count_if(cond, k, base), accCount) == Core.add_count_if(cond, k, Nat.add(base, accCount)) : Nat}:
  match cond:
    case True{}:
      Equal.trans(Nat,
        Nat.add(Nat.add(base, k), accCount),
        Nat.add(base, Nat.add(k, accCount)),
        Nat.add(Nat.add(base, accCount), k),
        natAddAssoc(base, k, accCount),
        Equal.trans(Nat,
          Nat.add(base, Nat.add(k, accCount)),
          Nat.add(base, Nat.add(accCount, k)),
          Nat.add(Nat.add(base, accCount), k),
          Equal.cong(Nat, Nat, x => Nat.add(base, x), Nat.add(k, accCount), Nat.add(accCount, k), natAddComm(k, accCount)),
          Equal.sym(Nat, Nat.add(Nat.add(base, accCount), k), Nat.add(base, Nat.add(accCount, k)), natAddAssoc(base, accCount, k))))
    case False{}:
      {==}

def acceptedReportsCount(+reports: +List<Core.ReportedProject>, +acc: +List<Core.MergedVerdict>, +queryProject: Nat, +queryId: Nat, +base: Nat) -> {Core.merged_verdicts_count(Core.accepted_verdicts(reports, acc), queryProject, queryId, base) == Core.reported_project_count_loop(reports, queryProject, queryId, Core.merged_verdicts_count(acc, queryProject, queryId, base)) : Nat}:
  match reports:
    case Nil{}:
      mergedCountReverse(acc, queryProject, queryId, base)
    case Core.ReportedProject{+rs, +rp, +verdicts} <> (+rest):
      +accHead : +List<Core.MergedVerdict> = Core.accepted_verdicts_list(verdicts, rp, acc)
      +ih = acceptedReportsCount(rest, accHead, queryProject, queryId, base)
      +cond = Nat.is_eq(rp, queryProject)
      +countIds = Core.count_verdict_ids(verdicts, queryId, 0n)
      +accCount0 = Core.merged_verdicts_count(acc, queryProject, queryId, 0n)
      +accCountBase = Core.merged_verdicts_count(acc, queryProject, queryId, base)
      +accPrimeCount = Core.merged_verdicts_count(accHead, queryProject, queryId, base)
      +listCount = acceptedListCount(verdicts, rp, acc, queryProject, queryId, base)
      +stepCommute = addCountCommute(cond, countIds, base, accCount0)
      +accBaseEq = mergedCountAddBase(acc, queryProject, queryId, base)
      +stepBase = Equal.sym(Nat,
        Core.add_count_if(cond, countIds, accCountBase),
        Core.add_count_if(cond, countIds, Nat.add(base, accCount0)),
        Equal.cong(Nat, Nat, x => Core.add_count_if(cond, countIds, x), accCountBase, Nat.add(base, accCount0), accBaseEq))
      +accEq = Equal.trans(Nat,
        accPrimeCount,
        Nat.add(Core.add_count_if(cond, countIds, base), accCount0),
        Core.add_count_if(cond, countIds, accCountBase),
        listCount,
        Equal.trans(Nat,
          Nat.add(Core.add_count_if(cond, countIds, base), accCount0),
          Core.add_count_if(cond, countIds, Nat.add(base, accCount0)),
          Core.add_count_if(cond, countIds, accCountBase),
          stepCommute,
          stepBase))
      +stepLoop = Equal.cong(Nat, Nat, x => Core.reported_project_count_loop(rest, queryProject, queryId, x), accPrimeCount, Core.add_count_if(cond, countIds, accCountBase), accEq)
      Equal.trans(Nat,
        Core.merged_verdicts_count(Core.accepted_verdicts(Core.ReportedProject{rs, rp, verdicts} <> rest, acc), queryProject, queryId, base),
        Core.reported_project_count_loop(rest, queryProject, queryId, accPrimeCount),
        Core.reported_project_count_loop(rest, queryProject, queryId, Core.add_count_if(cond, countIds, accCountBase)),
        ih,
        stepLoop)

def acceptedVerdictsCount(+reports: +List<Core.ReportedProject>, +project: Nat, +id: Nat) -> {Core.merged_verdicts_count(Core.accepted_verdicts(reports, Nil{}), project, id, 0n) == Core.reported_project_count(reports, project, id) : Nat}:
  acceptedReportsCount(reports, Nil{}, project, id, 0n)

def mergeByFlagsCount(+overlap: Bool, +gap: Bool, +shards: +List<Core.PlannedShard>, +reports: +List<Core.ReportedProject>, +project: Nat, +id: Nat, accepted: {Core.merge_accepted(Core.merge_by_flags(overlap, gap, shards, reports)) == True{} : Bool}) -> {Core.merged_count(Core.merge_by_flags(overlap, gap, shards, reports), project, id) == Core.reported_project_count(reports, project, id) : Nat}:
  match overlap:
    case True{}:
      Empty.absurd({Core.merged_count(Core.merge_by_flags(True{}, gap, shards, reports), project, id) == Core.reported_project_count(reports, project, id) : Nat}, noFalseTrue(accepted))
    case False{}:
      match gap:
        case True{}:
          Empty.absurd({Core.merged_count(Core.merge_by_flags(False{}, True{}, shards, reports), project, id) == Core.reported_project_count(reports, project, id) : Nat}, noFalseTrue(accepted))
        case False{}:
          acceptedVerdictsCount(reports, project, id)

def proveMergeReportsAcceptsExactPartition(shards: +List<Core.PlannedShard>, reports: +List<Core.ReportedProject>, project: Nat, id: Nat, accepted: {Core.merge_accepted(Core.merge_reports(shards, reports)) == True{} : Bool}) -> {Core.merged_count(Core.merge_reports(shards, reports), project, id) == Core.reported_project_count(reports, project, id) : Nat}:
  +sh = shards
  +rp = reports
  mergeByFlagsCount(Core.has_overlap(sh, rp), Core.has_gap(sh, rp), sh, rp, project, id, accepted)

def mergeStrictRefused(+overlap: Bool, +gap: Bool, +shards: +List<Core.PlannedShard>, +reports: +List<Core.ReportedProject>) -> {Core.merge_accepted(Core.merge_strict_by_flags(overlap, gap, True{}, shards, reports)) == False{} : Bool}:
  match overlap:
    case True{}:
      {==}
    case False{}:
      match gap:
        case True{}:
          {==}
        case False{}:
          {==}

def proveMergeReportsRefusesInvented(shards: +List<Core.PlannedShard>, reports: +List<Core.ReportedProject>, project: Nat, id: Nat, invented: {Core.has_invented(shards, reports) == True{} : Bool}) -> {Core.merge_accepted(Core.merge_reports_strict(shards, reports)) == False{} : Bool}:
  +sh = shards
  +rp = reports
  %Equal.sym(Bool, Core.has_invented(sh, rp), True{}, invented) : {Core.merge_accepted(Core.merge_strict_by_flags(Core.has_overlap(sh, rp), Core.has_gap(sh, rp), _, sh, rp)) == False{} : Bool}
  mergeStrictRefused(Core.has_overlap(sh, rp), Core.has_gap(sh, rp), sh, rp)
