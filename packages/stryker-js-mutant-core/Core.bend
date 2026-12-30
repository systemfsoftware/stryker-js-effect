# The pure rules that decide which tests run for each mutant, partition checked plans, count
# settled mutants and count ignored results by rule.
# Every name the host compares (mutant ids, test ids, reasons) is mapped to a Nat token before it
# reaches this core; statuses and coverage modes are closed constructors. The host only decodes
# schemas, reads files, computes numeric timeouts and costs, and formats results.

import Base

# A mutant result status. The host maps the status strings to these constructors.
type ResultStatus is Data:
  StatusPending{}
  StatusKilled{}
  StatusSurvived{}
  StatusTimeout{}
  StatusNoCoverage{}
  StatusCompileError{}
  StatusRuntimeError{}
  StatusIgnored{}

# ---------- Mutant test planning ----------

# The coverage analysis mode of the run.
type CoverageAnalysis is Data:
  AnalysisOff{}
  AnalysisAll{}
  AnalysisPerTest{}

# One covering test of a mutant: its test id token, its dry-run time rank token (ascending order
# of measured dry-run time) and its 0-based position in the host's covering list.
# EXTERNAL_INPUT
type TestInput is Data:
  TestInput{id: Nat, time_rank: Nat, position: Nat}

# One mutant the planner decides. `closed` means the mutant already carries a final status and
# `status` is that status (StatusPending when not closed). `static` means its static coverage
# count is positive. `covering_tests` are its covering tests in host list order. `prior_killers`
# are the previously recorded killer test ids whose test time is known, in recorded order.
# `has_hit_count` says whether a hit count was recorded for the mutant.
# EXTERNAL_INPUT
type MutantPlanInput is Data:
  MutantPlanInput{id: Nat, closed: Bool, status: ResultStatus, static: Bool, covering_tests: +List<TestInput>, prior_killers: +List<Nat>, has_hit_count: Bool}

# The global test filter: absent, or present with its test id tokens in order.
# EXTERNAL_INPUT
type GlobalFilter is Data:
  NoFilter{}
  HasFilter{tests: +List<Nat>}

# The planning command: the mutants in command order and the command-level options.
# EXTERNAL_INPUT
type PlanCommand is Data:
  PlanCommand{mutants: +List<MutantPlanInput>, coverage_analysis: CoverageAnalysis, ignore_static: Bool, static_coverage_present: Bool, global_filter: GlobalFilter}

# How a run plan chooses its test filter: a present filter with its ordered test ids (possibly
# empty for a no-coverage run), or no filter (run the whole suite).
type TestPlan is Data:
  PlanFilter{tests: +List<Nat>}
  PlanNoFilter{}

# Why an early result is decided without running: the mutant carries its own status, or the
# ignore-static rule ignored an uncovered static mutant.
type EarlyKind is Data:
  EarlyCarriesStatus{}
  EarlyIgnoreStatic{}

# How a run plan computes its net time and selects its tests: the ordered covering tests, a
# no-coverage run with an empty filter and zero net time, or the whole suite with the global
# filter when present and the whole-suite time otherwise.
type RunKind is Data:
  RunCoveringTests{}
  RunNoCoverage{}
  RunWholeSuite{}

# One planned mutant decision: an early result, or a run with its kind, test filter and prior
# killer hint.
type MutantPlan is Data:
  PlanEarly{mutant: Nat, status: ResultStatus, kind: EarlyKind}
  PlanRun{mutant: Nat, kind: RunKind, filter: TestPlan, prior_killers: +List<Nat>}

# The plan outcome: accepted decisions in command order, or a refusal listing every covered open
# mutant missing a hit count in command order.
type PlanOutcome is Data:
  PlanAccepted{decisions: +List<MutantPlan>}
  PlanRefusedHitCounts{mutants: +List<Nat>}

# ---------- Partitioning checked plans ----------

# The checker outcome for one mutated plan: passed, failed with a reason token, or ignored with
# a reason token. The host maps the checker status strings to these constructors.
# EXTERNAL_INPUT
type CheckOutcome is Data:
  CheckPassed{}
  CheckFailed{reason: Nat}
  CheckIgnored{reason: Nat}

# One checked plan entry: the mutant id token and the checker outcome.
# EXTERNAL_INPUT
type CheckedEntry is Data:
  CheckedEntry{mutant: Nat, outcome: CheckOutcome}

# One partitioned checked plan decision: the mutant id token, its 0-based entry index, and the
# failure or ignore reason token when failed or ignored (zero when passed).
type CheckedPlanDecision is Data:
  CheckedPlanPassed{mutant: Nat, entry_index: Nat}
  CheckedPlanFailed{mutant: Nat, entry_index: Nat, reason: Nat}
  CheckedPlanIgnored{mutant: Nat, entry_index: Nat, reason: Nat}

# ---------- Settlements and ignored counts ----------

# One run result as the settlement rules see it: its mutant id token, its status, and its status
# reason token (zero when none).
# EXTERNAL_INPUT
type ResultEntry is Data:
  ResultEntry{id: Nat, status: ResultStatus, reason: Nat}

# How a settled mutant settled: a run status, ignored at check, ignored at plan, a compile
# error, or remembered from an earlier run.
type SettlementKind is Data:
  SettlementSettled{}
  SettlementIgnoredAtCheck{}
  SettlementIgnoredAtPlan{}
  SettlementCompiledWithError{}
  SettlementRemembered{}

# One dominator settlement: the mutant id token, how it settled, the status for a Settled or
# Remembered settlement (StatusPending otherwise), and the ignore reason token for IgnoredAtCheck
# (zero otherwise).
type DominatorSettlement is Data:
  DominatorSettlement{id: Nat, kind: SettlementKind, status: ResultStatus, reason: Nat}

# ---------- Shared helpers ----------

def status_tag(+status: ResultStatus) -> Nat:
  match status:
    case StatusPending{}:
      0n
    case StatusKilled{}:
      1n
    case StatusSurvived{}:
      2n
    case StatusTimeout{}:
      3n
    case StatusNoCoverage{}:
      4n
    case StatusCompileError{}:
      5n
    case StatusRuntimeError{}:
      6n
    case StatusIgnored{}:
      7n

def settlement_kind_tag(+kind: SettlementKind) -> Nat:
  match kind:
    case SettlementSettled{}:
      0n
    case SettlementIgnoredAtCheck{}:
      1n
    case SettlementIgnoredAtPlan{}:
      2n
    case SettlementCompiledWithError{}:
      3n
    case SettlementRemembered{}:
      4n

def add_if(cond: Bool, +n: Nat) -> Nat:
  match cond:
    case True{}:
      Nat.add(n, 1n)
    case False{}:
      n

# ---------- Planning accessors ----------

def mutant_input_id(+mutant: MutantPlanInput) -> Nat:
  match mutant:
    case MutantPlanInput{+id, _, _, _, _, _, _}:
      id

def mutant_input_closed(+mutant: MutantPlanInput) -> Bool:
  match mutant:
    case MutantPlanInput{_, +closed, _, _, _, _, _}:
      closed

def mutant_input_status(+mutant: MutantPlanInput) -> ResultStatus:
  match mutant:
    case MutantPlanInput{_, _, +status, _, _, _, _}:
      status

def mutant_input_static(+mutant: MutantPlanInput) -> Bool:
  match mutant:
    case MutantPlanInput{_, _, _, +static, _, _, _}:
      static

def mutant_input_covering_tests(+mutant: MutantPlanInput) -> +List<TestInput>:
  match mutant:
    case MutantPlanInput{_, _, _, _, +covering_tests, _, _}:
      covering_tests

def mutant_input_prior_killers(+mutant: MutantPlanInput) -> +List<Nat>:
  match mutant:
    case MutantPlanInput{_, _, _, _, _, +prior_killers, _}:
      prior_killers

def mutant_input_has_hit_count(+mutant: MutantPlanInput) -> Bool:
  match mutant:
    case MutantPlanInput{_, _, _, _, _, _, +has_hit_count}:
      has_hit_count

def test_input_id(+test: TestInput) -> Nat:
  match test:
    case TestInput{+id, _, _}:
      id

def test_input_time_rank(+test: TestInput) -> Nat:
  match test:
    case TestInput{_, +time_rank, _}:
      time_rank

def test_input_position(+test: TestInput) -> Nat:
  match test:
    case TestInput{_, _, +position}:
      position

def test_input_count(+tests: +List<TestInput>) -> Nat:
  match tests:
    case Nil{}:
      0n
    case _ <> (+rest):
      Nat.add(1n, test_input_count(rest))

def test_input_at(+tests: +List<TestInput>, +index: Nat) -> TestInput:
  match tests:
    case Nil{}:
      TestInput{0n, 0n, 0n}
    case (+head) <> (+rest):
      match index:
        case 0n:
          head
        case 1n+p:
          test_input_at(rest, p)

def test_input_occurrences(+tests: +List<TestInput>, +id: Nat) -> Nat:
  match tests:
    case Nil{}:
      0n
    case TestInput{+tid, _, _} <> (+rest):
      add_if(Nat.is_eq(tid, id), test_input_occurrences(rest, id))

def test_input_contains(+tests: +List<TestInput>, +id: Nat) -> Bool:
  match tests:
    case Nil{}:
      False{}
    case TestInput{+tid, _, _} <> (+rest):
      Bool.or(Nat.is_eq(tid, id), test_input_contains(rest, id))

def test_list_count(+tests: +List<Nat>) -> Nat:
  match tests:
    case Nil{}:
      0n
    case _ <> (+rest):
      Nat.add(1n, test_list_count(rest))

def test_list_at(+tests: +List<Nat>, +index: Nat) -> Nat:
  match tests:
    case Nil{}:
      0n
    case (+head) <> (+rest):
      match index:
        case 0n:
          head
        case 1n+p:
          test_list_at(rest, p)

def test_list_occurrences(+tests: +List<Nat>, +id: Nat) -> Nat:
  match tests:
    case Nil{}:
      0n
    case (+head) <> (+rest):
      add_if(Nat.is_eq(head, id), test_list_occurrences(rest, id))

def test_list_contains(+tests: +List<Nat>, +id: Nat) -> Bool:
  match tests:
    case Nil{}:
      False{}
    case (+head) <> (+rest):
      Bool.or(Nat.is_eq(head, id), test_list_contains(rest, id))

# ---------- Covering test order ----------

def has_prior_killer_loop(+tests: +List<TestInput>, +prior_killers: +List<Nat>) -> Bool:
  match prior_killers:
    case Nil{}:
      False{}
    case (+killer) <> (+rest):
      Bool.or(test_input_contains(tests, killer), has_prior_killer_loop(tests, rest))

def has_prior_killer(+tests: +List<TestInput>, +prior_killers: +List<Nat>) -> Bool:
  has_prior_killer_loop(tests, prior_killers)

def first_prior_killer_id_loop(+tests: +List<TestInput>, +prior_killers: +List<Nat>) -> Nat:
  match prior_killers:
    case Nil{}:
      0n
    case (+killer) <> (+rest):
      step : Unit -> Nat = Bool.pick(Unit -> Nat, test_input_contains(tests, killer),
        _ => killer,
        _ => first_prior_killer_id_loop(tests, rest))
      step(Unit{})

def first_prior_killer_id(+tests: +List<TestInput>, +prior_killers: +List<Nat>) -> Nat:
  first_prior_killer_id_loop(tests, prior_killers)

def test_before_times(+time_less: Bool, +at: Nat, +ap: Nat, +bt: Nat, +bp: Nat) -> Bool:
  match time_less:
    case True{}:
      True{}
    case False{}:
      Bool.and(Nat.is_eq(at, bt), Nat.is_lt(ap, bp))

def test_before(+a: TestInput, +b: TestInput) -> Bool:
  match a:
    case TestInput{_, +at, +ap}:
      match b:
        case TestInput{_, +bt, +bp}:
          test_before_times(Nat.is_lt(at, bt), at, ap, bt, bp)

def insert_test(+item: TestInput, +sorted: +List<TestInput>) -> +List<TestInput>:
  match sorted:
    case Nil{}:
      item <> Nil{}
    case (+head) <> (+rest):
      step : Unit -> +List<TestInput> = Bool.pick(Unit -> +List<TestInput>, test_before(item, head),
        _ => item <> (head <> rest),
        _ => head <> insert_test(item, rest))
      step(Unit{})

def sort_tests(+tests: +List<TestInput>) -> +List<TestInput>:
  match tests:
    case Nil{}:
      Nil{}
    case (+head) <> (+rest):
      insert_test(head, sort_tests(rest))

def remove_killer_tests(+tests: +List<TestInput>, +has: Bool, +killer: Nat) -> +List<TestInput>:
  match tests:
    case Nil{}:
      Nil{}
    case TestInput{+tid, +tr, +pos} <> (+rest):
      step : Unit -> +List<TestInput> = Bool.pick(Unit -> +List<TestInput>, Bool.and(has, Nat.is_eq(tid, killer)),
        _ => remove_killer_tests(rest, has, killer),
        _ => TestInput{tid, tr, pos} <> remove_killer_tests(rest, has, killer))
      step(Unit{})

def test_ids_of(+tests: +List<TestInput>) -> +List<Nat>:
  match tests:
    case Nil{}:
      Nil{}
    case TestInput{+tid, _, _} <> (+rest):
      tid <> test_ids_of(rest)

def ordered_from_flags(+has: Bool, +killer: Nat, +tests: +List<TestInput>) -> +List<Nat>:
  match has:
    case True{}:
      killer <> test_ids_of(sort_tests(remove_killer_tests(tests, has, killer)))
    case False{}:
      test_ids_of(sort_tests(tests))

def ordered_covering_tests(+tests: +List<TestInput>, +prior_killers: +List<Nat>) -> +List<Nat>:
  ordered_from_flags(has_prior_killer(tests, prior_killers), first_prior_killer_id(tests, prior_killers), tests)

# ---------- Plan command accessors ----------

def plan_command_mutants(+command: PlanCommand) -> +List<MutantPlanInput>:
  match command:
    case PlanCommand{+mutants, _, _, _, _}:
      mutants

def plan_command_coverage(+command: PlanCommand) -> CoverageAnalysis:
  match command:
    case PlanCommand{_, +coverage_analysis, _, _, _}:
      coverage_analysis

def plan_command_ignore_static(+command: PlanCommand) -> Bool:
  match command:
    case PlanCommand{_, _, +ignore_static, _, _}:
      ignore_static

def plan_command_static_coverage_present(+command: PlanCommand) -> Bool:
  match command:
    case PlanCommand{_, _, _, +static_coverage_present, _}:
      static_coverage_present

def plan_command_global_filter(+command: PlanCommand) -> GlobalFilter:
  match command:
    case PlanCommand{_, _, _, _, +global_filter}:
      global_filter

def mutant_list_count(+mutants: +List<MutantPlanInput>) -> Nat:
  match mutants:
    case Nil{}:
      0n
    case _ <> (+rest):
      Nat.add(1n, mutant_list_count(rest))

def mutant_list_at(+mutants: +List<MutantPlanInput>, +index: Nat) -> MutantPlanInput:
  match mutants:
    case Nil{}:
      MutantPlanInput{0n, False{}, StatusPending{}, False{}, Nil{}, Nil{}, False{}}
    case (+head) <> (+rest):
      match index:
        case 0n:
          head
        case 1n+p:
          mutant_list_at(rest, p)

def plan_command_mutant_count(+command: PlanCommand) -> Nat:
  mutant_list_count(plan_command_mutants(command))

def plan_command_mutant_at(+command: PlanCommand, +index: Nat) -> MutantPlanInput:
  mutant_list_at(plan_command_mutants(command), index)

def global_filter_present(+filter: GlobalFilter) -> Bool:
  match filter:
    case NoFilter{}:
      False{}
    case HasFilter{+tests}:
      Nat.is_gt(test_list_count(tests), 0n)

def global_filter_tests(+filter: GlobalFilter) -> +List<Nat>:
  match filter:
    case NoFilter{}:
      Nil{}
    case HasFilter{+tests}:
      tests

# ---------- Missing hit counts ----------

def mutant_is_covered(+mutant: MutantPlanInput) -> Bool:
  Bool.or(mutant_input_static(mutant), Nat.is_gt(test_input_count(mutant_input_covering_tests(mutant)), 0n))

def check_missing_hit_count(+open: Bool, +no_hit_count: Bool, +covered: Bool) -> Bool:
  Bool.and(open, Bool.and(no_hit_count, covered))

def mutant_missing_hit_count(+mutant: MutantPlanInput, +static_present: Bool) -> Bool:
  match static_present:
    case False{}:
      False{}
    case True{}:
      check_missing_hit_count(Bool.not(mutant_input_closed(mutant)), Bool.not(mutant_input_has_hit_count(mutant)), mutant_is_covered(mutant))

def prepend_missing_id(+cond: Bool, +id: Nat, +rest_ids: +List<Nat>) -> +List<Nat>:
  match cond:
    case True{}:
      id <> rest_ids
    case False{}:
      rest_ids

def missing_ids_loop(+mutants: +List<MutantPlanInput>, +static_present: Bool) -> +List<Nat>:
  match mutants:
    case Nil{}:
      Nil{}
    case (+mutant) <> (+rest):
      prepend_missing_id(mutant_missing_hit_count(mutant, static_present), mutant_input_id(mutant), missing_ids_loop(rest, static_present))

def missing_hit_count_ids(+command: PlanCommand) -> +List<Nat>:
  match command:
    case PlanCommand{+mutants, _, _, +static_present, _}:
      missing_ids_loop(mutants, static_present)

# ---------- Planning decision ----------

def coverage_is_per_test(+coverage: CoverageAnalysis) -> Bool:
  match coverage:
    case AnalysisPerTest{}:
      True{}
    case AnalysisOff{}:
      False{}
    case AnalysisAll{}:
      False{}

def coverage_is_per_test_plan_uncovered(+coverage: CoverageAnalysis, +is_static: Bool, +tests: +List<TestInput>) -> Bool:
  Bool.and(coverage_is_per_test(coverage), Bool.and(Bool.not(is_static), Nat.is_eq(test_input_count(tests), 0n)))

def place_carries(+id: Nat, +status: ResultStatus) -> MutantPlan:
  PlanEarly{id, status, EarlyCarriesStatus{}}

def plan_ignored_static(+id: Nat) -> MutantPlan:
  PlanEarly{id, StatusIgnored{}, EarlyIgnoreStatic{}}

def plan_no_coverage(+id: Nat) -> MutantPlan:
  PlanRun{id, RunNoCoverage{}, PlanFilter{Nil{}}, Nil{}}

def plan_covering_after_count(+has_any: Bool, +id: Nat, +prior_killers: +List<Nat>, +ordered: +List<Nat>) -> MutantPlan:
  match has_any:
    case True{}:
      PlanRun{id, RunCoveringTests{}, PlanFilter{ordered}, Nil{}}
    case False{}:
      PlanRun{id, RunCoveringTests{}, PlanNoFilter{}, prior_killers}

def ordered_covering_with_count(+id: Nat, +prior_killers: +List<Nat>, +ordered: +List<Nat>) -> MutantPlan:
  plan_covering_after_count(Nat.is_gt(test_list_count(ordered), 0n), id, prior_killers, ordered)

def plan_covering_run(+id: Nat, +tests: +List<TestInput>, +prior_killers: +List<Nat>) -> MutantPlan:
  ordered_covering_with_count(id, prior_killers, ordered_covering_tests(tests, prior_killers))

def plan_whole_suite_with_filter(+id: Nat, +has_filter: Bool, +filter_tests: +List<Nat>, +prior_killers: +List<Nat>) -> MutantPlan:
  match has_filter:
    case True{}:
      PlanRun{id, RunWholeSuite{}, PlanFilter{filter_tests}, Nil{}}
    case False{}:
      PlanRun{id, RunWholeSuite{}, PlanNoFilter{}, prior_killers}

def plan_whole_suite(+id: Nat, +global_filter: GlobalFilter, +prior_killers: +List<Nat>) -> MutantPlan:
  plan_whole_suite_with_filter(id, global_filter_present(global_filter), global_filter_tests(global_filter), prior_killers)

def static_ignore_after_tests(+has_tests: Bool, +id: Nat, +covering_tests: +List<TestInput>, +prior_killers: +List<Nat>) -> MutantPlan:
  match has_tests:
    case True{}:
      plan_covering_run(id, covering_tests, prior_killers)
    case False{}:
      plan_ignored_static(id)

def static_covered_plan(+id: Nat, +global_filter: GlobalFilter, +prior_killers: +List<Nat>, +ignore_static: Bool, +covering_tests: +List<TestInput>) -> MutantPlan:
  match ignore_static:
    case False{}:
      plan_whole_suite(id, global_filter, prior_killers)
    case True{}:
      static_ignore_after_tests(Nat.is_gt(test_input_count(covering_tests), 0n), id, covering_tests, prior_killers)

def decide_static_or_covering(+is_static: Bool, +mutant: MutantPlanInput, +command: PlanCommand) -> MutantPlan:
  match is_static:
    case False{}:
      plan_covering_run(mutant_input_id(mutant), mutant_input_covering_tests(mutant), mutant_input_prior_killers(mutant))
    case True{}:
      static_covered_plan(mutant_input_id(mutant), plan_command_global_filter(command), mutant_input_prior_killers(mutant), plan_command_ignore_static(command), mutant_input_covering_tests(mutant))

def decide_open_static(+static_present: Bool, +mutant: MutantPlanInput, +command: PlanCommand) -> MutantPlan:
  match static_present:
    case False{}:
      plan_whole_suite(mutant_input_id(mutant), plan_command_global_filter(command), mutant_input_prior_killers(mutant))
    case True{}:
      decide_static_or_covering(mutant_input_static(mutant), mutant, command)

def decide_after_uncovered(+uncovered: Bool, +mutant: MutantPlanInput, +command: PlanCommand) -> MutantPlan:
  match uncovered:
    case True{}:
      plan_no_coverage(mutant_input_id(mutant))
    case False{}:
      decide_open_static(plan_command_static_coverage_present(command), mutant, command)

def decide_open(+mutant: MutantPlanInput, +command: PlanCommand) -> MutantPlan:
  decide_after_uncovered(Bool.and(coverage_is_per_test(plan_command_coverage(command)), Bool.and(Bool.not(mutant_input_static(mutant)), Nat.is_eq(test_input_count(mutant_input_covering_tests(mutant)), 0n))), mutant, command)

def decide_after_closed(+closed: Bool, +mutant: MutantPlanInput, +command: PlanCommand) -> MutantPlan:
  match closed:
    case True{}:
      place_carries(mutant_input_id(mutant), mutant_input_status(mutant))
    case False{}:
      decide_open(mutant, command)

def decide_plan_one(+mutant: MutantPlanInput, +command: PlanCommand) -> MutantPlan:
  decide_after_closed(mutant_input_closed(mutant), mutant, command)

def plan_decisions_loop(+mutants: +List<MutantPlanInput>, +command: PlanCommand) -> +List<MutantPlan>:
  match mutants:
    case Nil{}:
      Nil{}
    case (+mutant) <> (+rest):
      decide_plan_one(mutant, command) <> plan_decisions_loop(rest, command)

def plan_by_missing(+missing: +List<Nat>, +command: PlanCommand) -> PlanOutcome:
  match missing:
    case Nil{}:
      PlanAccepted{plan_decisions_loop(plan_command_mutants(command), command)}
    case (+id) <> (+rest):
      PlanRefusedHitCounts{id <> rest}

def plan_mutant_tests(+command: PlanCommand) -> PlanOutcome:
  plan_by_missing(missing_hit_count_ids(command), command)

# ---------- Plan outcome accessors ----------

def plan_accepted(+outcome: PlanOutcome) -> Bool:
  match outcome:
    case PlanAccepted{_}:
      True{}
    case PlanRefusedHitCounts{_}:
      False{}

def plan_decisions(+outcome: PlanOutcome) -> +List<MutantPlan>:
  match outcome:
    case PlanAccepted{+decisions}:
      decisions
    case PlanRefusedHitCounts{_}:
      Nil{}

def plan_refused_ids(+outcome: PlanOutcome) -> +List<Nat>:
  match outcome:
    case PlanAccepted{_}:
      Nil{}
    case PlanRefusedHitCounts{+mutants}:
      mutants

def plan_decision_count(+decisions: +List<MutantPlan>) -> Nat:
  match decisions:
    case Nil{}:
      0n
    case _ <> (+rest):
      Nat.add(1n, plan_decision_count(rest))

def plan_decision_at(+decisions: +List<MutantPlan>, +index: Nat) -> MutantPlan:
  match decisions:
    case Nil{}:
      PlanEarly{0n, StatusPending{}, EarlyCarriesStatus{}}
    case (+head) <> (+rest):
      match index:
        case 0n:
          head
        case 1n+p:
          plan_decision_at(rest, p)

def plan_mutant(+decision: MutantPlan) -> Nat:
  match decision:
    case PlanEarly{+mutant, _, _}:
      mutant
    case PlanRun{+mutant, _, _, _}:
      mutant

def plan_is_early(+decision: MutantPlan) -> Bool:
  match decision:
    case PlanEarly{_, _, _}:
      True{}
    case PlanRun{_, _, _, _}:
      False{}

def plan_is_run(+decision: MutantPlan) -> Bool:
  match decision:
    case PlanEarly{_, _, _}:
      False{}
    case PlanRun{_, _, _, _}:
      True{}

def plan_early_status(+decision: MutantPlan) -> ResultStatus:
  match decision:
    case PlanEarly{_, +status, _}:
      status
    case PlanRun{_, _, _, _}:
      StatusPending{}

def plan_early_kind(+decision: MutantPlan) -> EarlyKind:
  match decision:
    case PlanEarly{_, _, +kind}:
      kind
    case PlanRun{_, _, _, _}:
      EarlyCarriesStatus{}

def plan_run_kind(+decision: MutantPlan) -> RunKind:
  match decision:
    case PlanEarly{_, _, _}:
      RunWholeSuite{}
    case PlanRun{_, +kind, _, _}:
      kind

def plan_filter(+decision: MutantPlan) -> TestPlan:
  match decision:
    case PlanEarly{_, _, _}:
      PlanNoFilter{}
    case PlanRun{_, _, +filter, _}:
      filter

def plan_filter_present(+filter: TestPlan) -> Bool:
  match filter:
    case PlanFilter{_}:
      True{}
    case PlanNoFilter{}:
      False{}

def plan_filter_tests(+filter: TestPlan) -> +List<Nat>:
  match filter:
    case PlanFilter{+tests}:
      tests
    case PlanNoFilter{}:
      Nil{}

def plan_tests(+decision: MutantPlan) -> +List<Nat>:
  match decision:
    case PlanEarly{_, _, _}:
      Nil{}
    case PlanRun{_, _, +filter, _}:
      plan_filter_tests(filter)

def plan_prior_killers(+decision: MutantPlan) -> +List<Nat>:
  match decision:
    case PlanEarly{_, _, _}:
      Nil{}
    case PlanRun{_, _, _, +prior_killers}:
      prior_killers

# ---------- Checked-plan partitioning ----------

def checked_entry_mutant(+entry: CheckedEntry) -> Nat:
  match entry:
    case CheckedEntry{+mutant, _}:
      mutant

def checked_entry_outcome(+entry: CheckedEntry) -> CheckOutcome:
  match entry:
    case CheckedEntry{_, +outcome}:
      outcome

def check_outcome_is_passed(+outcome: CheckOutcome) -> Bool:
  match outcome:
    case CheckPassed{}:
      True{}
    case CheckFailed{_}:
      False{}
    case CheckIgnored{_}:
      False{}

def check_outcome_is_failed(+outcome: CheckOutcome) -> Bool:
  match outcome:
    case CheckPassed{}:
      False{}
    case CheckFailed{_}:
      True{}
    case CheckIgnored{_}:
      False{}

def check_outcome_is_ignored(+outcome: CheckOutcome) -> Bool:
  match outcome:
    case CheckPassed{}:
      False{}
    case CheckFailed{_}:
      False{}
    case CheckIgnored{_}:
      True{}

def check_outcome_reason(+outcome: CheckOutcome) -> Nat:
  match outcome:
    case CheckPassed{}:
      0n
    case CheckFailed{+reason}:
      reason
    case CheckIgnored{+reason}:
      reason

def checked_entry_count(+entries: +List<CheckedEntry>) -> Nat:
  match entries:
    case Nil{}:
      0n
    case _ <> (+rest):
      Nat.add(1n, checked_entry_count(rest))

def checked_entry_at(+entries: +List<CheckedEntry>, +index: Nat) -> CheckedEntry:
  match entries:
    case Nil{}:
      CheckedEntry{0n, CheckPassed{}}
    case (+head) <> (+rest):
      match index:
        case 0n:
          head
        case 1n+p:
          checked_entry_at(rest, p)

def checked_decision_for(+mutant: Nat, +outcome: CheckOutcome, +index: Nat) -> CheckedPlanDecision:
  match outcome:
    case CheckPassed{}:
      CheckedPlanPassed{mutant, index}
    case CheckFailed{+reason}:
      CheckedPlanFailed{mutant, index, reason}
    case CheckIgnored{+reason}:
      CheckedPlanIgnored{mutant, index, reason}

def checked_decision_of(+entry: CheckedEntry, +index: Nat) -> CheckedPlanDecision:
  checked_decision_for(checked_entry_mutant(entry), checked_entry_outcome(entry), index)

def partition_loop(+entries: +List<CheckedEntry>, +index: Nat) -> +List<CheckedPlanDecision>:
  match entries:
    case Nil{}:
      Nil{}
    case (+entry) <> (+rest):
      checked_decision_of(entry, index) <> partition_loop(rest, Nat.add(index, 1n))

def partition_checked_plans(+entries: +List<CheckedEntry>) -> +List<CheckedPlanDecision>:
  partition_loop(entries, 0n)

def checked_decision_count(+decisions: +List<CheckedPlanDecision>) -> Nat:
  match decisions:
    case Nil{}:
      0n
    case _ <> (+rest):
      Nat.add(1n, checked_decision_count(rest))

def checked_decision_at(+decisions: +List<CheckedPlanDecision>, +index: Nat) -> CheckedPlanDecision:
  match decisions:
    case Nil{}:
      CheckedPlanPassed{0n, 0n}
    case (+head) <> (+rest):
      match index:
        case 0n:
          head
        case 1n+p:
          checked_decision_at(rest, p)

def checked_decision_mutant(+decision: CheckedPlanDecision) -> Nat:
  match decision:
    case CheckedPlanPassed{+mutant, _}:
      mutant
    case CheckedPlanFailed{+mutant, _, _}:
      mutant
    case CheckedPlanIgnored{+mutant, _, _}:
      mutant

def checked_decision_entry_index(+decision: CheckedPlanDecision) -> Nat:
  match decision:
    case CheckedPlanPassed{_, +entry_index}:
      entry_index
    case CheckedPlanFailed{_, +entry_index, _}:
      entry_index
    case CheckedPlanIgnored{_, +entry_index, _}:
      entry_index

def checked_decision_reason(+decision: CheckedPlanDecision) -> Nat:
  match decision:
    case CheckedPlanPassed{_, _}:
      0n
    case CheckedPlanFailed{_, _, +reason}:
      reason
    case CheckedPlanIgnored{_, _, +reason}:
      reason

def checked_decision_is_passed(+decision: CheckedPlanDecision) -> Bool:
  match decision:
    case CheckedPlanPassed{_, _}:
      True{}
    case CheckedPlanFailed{_, _, _}:
      False{}
    case CheckedPlanIgnored{_, _, _}:
      False{}

def checked_decision_is_failed(+decision: CheckedPlanDecision) -> Bool:
  match decision:
    case CheckedPlanPassed{_, _}:
      False{}
    case CheckedPlanFailed{_, _, _}:
      True{}
    case CheckedPlanIgnored{_, _, _}:
      False{}

def checked_decision_is_ignored(+decision: CheckedPlanDecision) -> Bool:
  match decision:
    case CheckedPlanPassed{_, _}:
      False{}
    case CheckedPlanFailed{_, _, _}:
      False{}
    case CheckedPlanIgnored{_, _, _}:
      True{}

# ---------- Result entries and settlements ----------

def result_entry_id(+entry: ResultEntry) -> Nat:
  match entry:
    case ResultEntry{+id, _, _}:
      id

def result_entry_status(+entry: ResultEntry) -> ResultStatus:
  match entry:
    case ResultEntry{_, +status, _}:
      status

def result_entry_reason(+entry: ResultEntry) -> Nat:
  match entry:
    case ResultEntry{_, _, +reason}:
      reason

def entry_list_count(+entries: +List<ResultEntry>) -> Nat:
  match entries:
    case Nil{}:
      0n
    case _ <> (+rest):
      Nat.add(1n, entry_list_count(rest))

def entry_list_at(+entries: +List<ResultEntry>, +index: Nat) -> ResultEntry:
  match entries:
    case Nil{}:
      ResultEntry{0n, StatusPending{}, 0n}
    case (+head) <> (+rest):
      match index:
        case 0n:
          head
        case 1n+p:
          entry_list_at(rest, p)

def entry_occurrences(+entries: +List<ResultEntry>, +id: Nat) -> Nat:
  match entries:
    case Nil{}:
      0n
    case ResultEntry{+eid, _, _} <> (+rest):
      add_if(Nat.is_eq(eid, id), entry_occurrences(rest, id))

def entry_status_match_loop(+entries: +List<ResultEntry>, +id: Nat, +status_tok: Nat) -> Nat:
  match entries:
    case Nil{}:
      0n
    case ResultEntry{+eid, +estatus, _} <> (+rest):
      add_if(Bool.and(Nat.is_eq(eid, id), Nat.is_eq(status_tag(estatus), status_tok)), entry_status_match_loop(rest, id, status_tok))

def entry_status_occurrences(+entries: +List<ResultEntry>, +id: Nat, +status: ResultStatus) -> Nat:
  entry_status_match_loop(entries, id, status_tag(status))

def entry_status_reason_count_loop(+entries: +List<ResultEntry>, +status_tok: Nat, +reason: Nat) -> Nat:
  match entries:
    case Nil{}:
      0n
    case ResultEntry{_, +estatus, +ereason} <> (+rest):
      add_if(Bool.and(Nat.is_eq(status_tag(estatus), status_tok), Nat.is_eq(ereason, reason)), entry_status_reason_count_loop(rest, status_tok, reason))

def entry_status_reason_occurrences(+entries: +List<ResultEntry>, +status: ResultStatus, +reason: Nat) -> Nat:
  entry_status_reason_count_loop(entries, status_tag(status), reason)

def entry_status_reason_id_count_loop(+entries: +List<ResultEntry>, +id: Nat, +status_tok: Nat, +reason: Nat) -> Nat:
  match entries:
    case Nil{}:
      0n
    case ResultEntry{+eid, +estatus, +ereason} <> (+rest):
      add_if(Bool.and(Nat.is_eq(eid, id), Bool.and(Nat.is_eq(status_tag(estatus), status_tok), Nat.is_eq(ereason, reason))), entry_status_reason_id_count_loop(rest, id, status_tok, reason))

def entry_status_reason_occurrences_for_id(+entries: +List<ResultEntry>, +id: Nat, +status: ResultStatus, +reason: Nat) -> Nat:
  entry_status_reason_id_count_loop(entries, id, status_tag(status), reason)

def settled_entry_loop(+entries: +List<ResultEntry>, +id: Nat) -> Nat:
  match entries:
    case Nil{}:
      0n
    case ResultEntry{+eid, +estatus, _} <> (+rest):
      add_if(Bool.and(Nat.is_eq(eid, id), Bool.not(Nat.is_eq(status_tag(estatus), 0n))), settled_entry_loop(rest, id))

def settled_entry_occurrences(+entries: +List<ResultEntry>, +id: Nat) -> Nat:
  settled_entry_loop(entries, id)

def remembered_settlement(+entry: ResultEntry) -> DominatorSettlement:
  DominatorSettlement{result_entry_id(entry), SettlementRemembered{}, result_entry_status(entry), 0n}

def remembered_settlements_loop(+entries: +List<ResultEntry>) -> +List<DominatorSettlement>:
  match entries:
    case Nil{}:
      Nil{}
    case (+entry) <> (+rest):
      remembered_settlement(entry) <> remembered_settlements_loop(rest)

def early_settlement(+entry: ResultEntry) -> DominatorSettlement:
  DominatorSettlement{result_entry_id(entry), SettlementIgnoredAtPlan{}, StatusPending{}, 0n}

def early_settlements_loop(+entries: +List<ResultEntry>) -> +List<DominatorSettlement>:
  match entries:
    case Nil{}:
      Nil{}
    case (+entry) <> (+rest):
      early_settlement(entry) <> early_settlements_loop(rest)

def append_settlements(+left: +List<DominatorSettlement>, +right: +List<DominatorSettlement>) -> +List<DominatorSettlement>:
  match left:
    case Nil{}:
      right
    case (+head) <> (+rest):
      head <> append_settlements(rest, right)

def checked_settlement_for(+entry: ResultEntry, +status: ResultStatus) -> +List<DominatorSettlement>:
  match status:
    case StatusPending{}:
      Nil{}
    case StatusCompileError{}:
      DominatorSettlement{result_entry_id(entry), SettlementCompiledWithError{}, StatusPending{}, 0n} <> Nil{}
    case StatusIgnored{}:
      DominatorSettlement{result_entry_id(entry), SettlementIgnoredAtCheck{}, StatusPending{}, result_entry_reason(entry)} <> Nil{}
    case StatusKilled{}:
      DominatorSettlement{result_entry_id(entry), SettlementSettled{}, StatusKilled{}, 0n} <> Nil{}
    case StatusSurvived{}:
      DominatorSettlement{result_entry_id(entry), SettlementSettled{}, StatusSurvived{}, 0n} <> Nil{}
    case StatusTimeout{}:
      DominatorSettlement{result_entry_id(entry), SettlementSettled{}, StatusTimeout{}, 0n} <> Nil{}
    case StatusNoCoverage{}:
      DominatorSettlement{result_entry_id(entry), SettlementSettled{}, StatusNoCoverage{}, 0n} <> Nil{}
    case StatusRuntimeError{}:
      DominatorSettlement{result_entry_id(entry), SettlementSettled{}, StatusRuntimeError{}, 0n} <> Nil{}

def checked_settlement_list(+entry: ResultEntry) -> +List<DominatorSettlement>:
  checked_settlement_for(entry, result_entry_status(entry))

def checked_settlements_loop(+entries: +List<ResultEntry>) -> +List<DominatorSettlement>:
  match entries:
    case Nil{}:
      Nil{}
    case (+entry) <> (+rest):
      append_settlements(checked_settlement_list(entry), checked_settlements_loop(rest))

def settlements_of(+remembered: +List<ResultEntry>, +early: +List<ResultEntry>, +checked: +List<ResultEntry>) -> +List<DominatorSettlement>:
  append_settlements(remembered_settlements_loop(remembered), append_settlements(early_settlements_loop(early), checked_settlements_loop(checked)))

def settlement_list_count(+settlements: +List<DominatorSettlement>) -> Nat:
  match settlements:
    case Nil{}:
      0n
    case _ <> (+rest):
      Nat.add(1n, settlement_list_count(rest))

def settlement_list_at(+settlements: +List<DominatorSettlement>, +index: Nat) -> DominatorSettlement:
  match settlements:
    case Nil{}:
      DominatorSettlement{0n, SettlementIgnoredAtPlan{}, StatusPending{}, 0n}
    case (+head) <> (+rest):
      match index:
        case 0n:
          head
        case 1n+p:
          settlement_list_at(rest, p)

def settlement_id(+settlement: DominatorSettlement) -> Nat:
  match settlement:
    case DominatorSettlement{+id, _, _, _}:
      id

def settlement_kind(+settlement: DominatorSettlement) -> SettlementKind:
  match settlement:
    case DominatorSettlement{_, +kind, _, _}:
      kind

def settlement_status(+settlement: DominatorSettlement) -> ResultStatus:
  match settlement:
    case DominatorSettlement{_, _, +status, _}:
      status

def settlement_reason(+settlement: DominatorSettlement) -> Nat:
  match settlement:
    case DominatorSettlement{_, _, _, +reason}:
      reason

def settlement_occurrences(+settlements: +List<DominatorSettlement>, +id: Nat) -> Nat:
  match settlements:
    case Nil{}:
      0n
    case DominatorSettlement{+sid, _, _, _} <> (+rest):
      add_if(Nat.is_eq(sid, id), settlement_occurrences(rest, id))

def settlement_kind_count_loop(+settlements: +List<DominatorSettlement>, +id: Nat, +kind_tok: Nat) -> Nat:
  match settlements:
    case Nil{}:
      0n
    case DominatorSettlement{+sid, +skind, _, _} <> (+rest):
      add_if(Bool.and(Nat.is_eq(sid, id), Nat.is_eq(settlement_kind_tag(skind), kind_tok)), settlement_kind_count_loop(rest, id, kind_tok))

def settlement_kind_occurrences(+settlements: +List<DominatorSettlement>, +id: Nat, +kind: SettlementKind) -> Nat:
  settlement_kind_count_loop(settlements, id, settlement_kind_tag(kind))

def settlement_kind_status_count_loop(+settlements: +List<DominatorSettlement>, +id: Nat, +kind_tok: Nat, +status_tok: Nat) -> Nat:
  match settlements:
    case Nil{}:
      0n
    case DominatorSettlement{+sid, +skind, +sstatus, _} <> (+rest):
      add_if(Bool.and(Nat.is_eq(sid, id), Bool.and(Nat.is_eq(settlement_kind_tag(skind), kind_tok), Nat.is_eq(status_tag(sstatus), status_tok))), settlement_kind_status_count_loop(rest, id, kind_tok, status_tok))

def settlement_kind_status_occurrences(+settlements: +List<DominatorSettlement>, +id: Nat, +kind: SettlementKind, +status: ResultStatus) -> Nat:
  settlement_kind_status_count_loop(settlements, id, settlement_kind_tag(kind), status_tag(status))

def settlement_kind_reason_count_loop(+settlements: +List<DominatorSettlement>, +id: Nat, +kind_tok: Nat, +reason: Nat) -> Nat:
  match settlements:
    case Nil{}:
      0n
    case DominatorSettlement{+sid, +skind, _, +sreason} <> (+rest):
      add_if(Bool.and(Nat.is_eq(sid, id), Bool.and(Nat.is_eq(settlement_kind_tag(skind), kind_tok), Nat.is_eq(sreason, reason))), settlement_kind_reason_count_loop(rest, id, kind_tok, reason))

def settlement_kind_reason_occurrences(+settlements: +List<DominatorSettlement>, +id: Nat, +kind: SettlementKind, +reason: Nat) -> Nat:
  settlement_kind_reason_count_loop(settlements, id, settlement_kind_tag(kind), reason)

def ignored_reason_count_loop(+results: +List<ResultEntry>, +reason: Nat) -> Nat:
  match results:
    case Nil{}:
      0n
    case ResultEntry{_, +status, +ereason} <> (+rest):
      match status:
        case StatusIgnored{}:
          add_if(Nat.is_eq(ereason, reason), ignored_reason_count_loop(rest, reason))
        case StatusPending{}:
          ignored_reason_count_loop(rest, reason)
        case StatusKilled{}:
          ignored_reason_count_loop(rest, reason)
        case StatusSurvived{}:
          ignored_reason_count_loop(rest, reason)
        case StatusTimeout{}:
          ignored_reason_count_loop(rest, reason)
        case StatusNoCoverage{}:
          ignored_reason_count_loop(rest, reason)
        case StatusCompileError{}:
          ignored_reason_count_loop(rest, reason)
        case StatusRuntimeError{}:
          ignored_reason_count_loop(rest, reason)

def ignored_reason_count(+results: +List<ResultEntry>, +reason: Nat) -> Nat:
  ignored_reason_count_loop(results, reason)
