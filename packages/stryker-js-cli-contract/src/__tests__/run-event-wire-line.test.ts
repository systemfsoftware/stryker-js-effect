import { Mutant } from '@systemfsoftware/stryker-js-plugin-interface'
import { describe, it } from '@systemfsoftware/vitest'
import * as Match from 'effect/Match'
import * as Result from 'effect/Result'
import * as S from 'effect/Schema'

import { RunEvent } from '@systemfsoftware/stryker-js-cli-contract'

const LOCATION = '"location":{"start":{"line":1,"column":1},"end":{"line":1,"column":2}}'

const COST = '{"fixedOverheadMs":1,"testBodyMs":2,"testsExecuted":1,"shared":false}'

const WORKER = '{"_tag":"worker","schemaVersion":"10.0","role":"testRunner","index":0,"startupMs":12.5}'

const READS_NOWHERE = '"subsumption":null'

const NO_REASON = 'null'

const mutantLine = (status: string, file: string | null, cost: string, reason: string = NO_REASON): string =>
  `{"_tag":"mutant","id":"0000000000000001","status":"${status}",${
    file === null ? '' : `"file":"${file}",`
  }${LOCATION},"mutator":"ArithmeticOperator","replacement":null,"completed":1,"total":3,"static":false,"cost":${cost},"statusReason":${reason},${READS_NOWHERE}}`

const SUBSUMED_REFERENCE = '{"_tag":"Subsumed","rule":"complement","dominators":["0000000000000002"]}'

const READMITTED_REFERENCE =
  '{"_tag":"Readmitted","rule":"complement","causes":[{"dominator":"0000000000000002","code":"dominator-compile-error","detail":"x"}]}'

const IGNORED_REASON = '"redundant-relational: subsumed by 0000000000000002"'

const lineWith = (status: string, reason: string, subsumption: string): string =>
  `{"_tag":"mutant","id":"0000000000000001","status":"${status}","file":"src/a.ts",${LOCATION},"mutator":"ArithmeticOperator","replacement":null,"completed":1,"total":3,"static":false,"cost":${COST},"statusReason":${reason},"subsumption":${subsumption}}`

const planLine = (scope: string): string =>
  `{"_tag":"plan","total":2,"shardPlan":{"version":2,"scope":${scope},"targetSeconds":60,"shards":[],"matrix":{"include":[]}}}`

const decode = (line: string) => S.decodeResult(RunEvent.RunEventWireLine)(line)

const subsumedReferenceOf = (line: string): string =>
  Result.match(decode(line), {
    onFailure: (failure) => `refused: ${failure.message}`,
    onSuccess: (event) =>
      S.is(RunEvent.RunMutantTestedEvent)(event) && S.is(Mutant.Subsumed)(event.subsumption)
        ? `subsumedBy: ${event.subsumption.dominators[0]}`
        : 'noReference',
  })

const reasonOf = (line: string): string | null => {
  const decoded = decode(line)
  return Result.isSuccess(decoded) && S.is(RunEvent.RunMutantTested)(decoded.success)
    ? decoded.success.statusReason
    : null
}

const refusalOf = (line: string): string => {
  const decoded = decode(line)
  return Result.isSuccess(decoded) ? `accepted: ${decoded.success._tag}` : `refused: ${decoded.failure.message}`
}

const COUNTS =
  '{"pending":0,"killed":1,"timeout":0,"survived":0,"noCoverage":0,"runtimeErrors":0,"compileErrors":0,"ignored":0}'

const PHASES = '"prepare":1,"instrument":2,"dry-run":3,"mutation-test":4'

const verdictLine = (phaseDurations: string): string =>
  `{"_tag":"verdict","schemaVersion":"10.0","runId":"01ARZ3NDEKTSV4RRFFQ69G5FAV","mode":"machine","signal":"flag","score":100,"thresholds":{"high":80,"low":60,"break":null},"reportFile":null,"counts":${COUNTS},"mutants":[],"scope":"full","mutantSetPolicy":"default","phaseDurations":${phaseDurations},"static":null,"budget":{"predictedSeconds":0,"actualSeconds":1}}`

const durationOf = (line: string, phase: 'check' | 'reporting'): string =>
  Result.match(decode(line), {
    onFailure: (error) => `refused: ${error.message}`,
    onSuccess: (event) =>
      Match.value(event).pipe(
        Match.tag('verdict', (verdict) =>
          verdict.phaseDurations === null
            ? 'accepted without phase durations: verdict'
            : JSON.stringify(verdict.phaseDurations[phase])),
        Match.orElse(() => 'accepted as a non-verdict event'),
      ),
  })

const reencodedOf = (line: string): string =>
  Result.match(Result.flatMap(decode(line), S.encodeResult(RunEvent.RunEventWireLine)), {
    onFailure: (error) => `refused: ${error.message}`,
    onSuccess: (encoded) => encoded,
  })

const kindOf = (line: string): string =>
  Result.match(decode(line), {
    onFailure: (error) => `refused: ${error.message}`,
    onSuccess: (event) => RunEvent.RunEvent.guards.mutantTested(event) ? `mutantTested:${event.status}` : 'other',
  })

const declaredMutant = mutantLine('Killed', 'src/a.ts', COST)
const subsumedIgnored = lineWith('Ignored', IGNORED_REASON, SUBSUMED_REFERENCE)
const readmittedKilled = lineWith('Killed', NO_REASON, READMITTED_REFERENCE)
const measuredVerdict = verdictLine(
  `{${PHASES},"check":{"_tag":"measured","ms":2.5},"reporting":{"_tag":"measured","ms":0.5}}`,
)
const notRunVerdict = verdictLine(`{${PHASES},"check":{"_tag":"not-run"},"reporting":{"_tag":"measured","ms":0.5}}`)

const acceptedRows: ReadonlyArray<{ readonly name: string; readonly actual: string; readonly expected: string }> = [
  {
    name: 'a declared mutant status is accepted',
    actual: refusalOf(declaredMutant),
    expected: 'accepted: mutantTested',
  },
  {
    name: 'a diff-scoped plan is accepted',
    actual: refusalOf(planLine('{"_tag":"DiffScoped","base":"b","head":"h","sources":"s","files":["src/a.ts"]}')),
    expected: 'accepted: plan',
  },
  {
    name: 'a full-scoped plan is accepted',
    actual: refusalOf(planLine(
      '{"_tag":"FullScope","base":"b","head":"h","sources":"s","files":[],"reason":"package.json changed"}',
    )),
    expected: 'accepted: plan',
  },
  {
    name: 'an unscoped plan is accepted',
    actual: refusalOf(planLine('{"_tag":"Unscoped"}')),
    expected: 'accepted: plan',
  },
  {
    name: 'a mutant line carrying its file is accepted',
    actual: refusalOf(declaredMutant),
    expected: 'accepted: mutantTested',
  },
  {
    name: 'a mutant line carrying its cost is accepted',
    actual: refusalOf(declaredMutant),
    expected: 'accepted: mutantTested',
  },
  {
    name: 'a Subsumed reference is carried on an Ignored line',
    actual: subsumedReferenceOf(subsumedIgnored),
    expected: 'subsumedBy: 0000000000000002',
  },
  {
    name: 'a Subsumed reference on an Ignored line is accepted',
    actual: refusalOf(subsumedIgnored),
    expected: 'accepted: mutantTested',
  },
  {
    name: 'a Readmitted reference on a Killed line is accepted',
    actual: refusalOf(readmittedKilled),
    expected: 'accepted: mutantTested',
  },
  {
    name: 'an Ignored line naming a vocabulary rule is accepted',
    actual: refusalOf(mutantLine('Ignored', 'src/a.ts', 'null', '"arid-logging: Effect.logInfo"')),
    expected: 'accepted: mutantTested',
  },
  { name: 'a Killed line with no reason keeps null', actual: String(reasonOf(declaredMutant)), expected: 'null' },
  {
    name: 'a Timeout line keeps its timeout kind',
    actual: String(reasonOf(mutantLine('Timeout', 'src/a.ts', COST, '"wall-clock-timeout"'))),
    expected: 'wall-clock-timeout',
  },
  {
    name: 'an Ignored line keeps its duplicate-at-site reason',
    actual: String(reasonOf(mutantLine('Ignored', 'src/a.ts', 'null', '"duplicate-at-site: tce"'))),
    expected: 'duplicate-at-site: tce',
  },
  { name: 'a worker line with a start-up cost is accepted', actual: refusalOf(WORKER), expected: 'accepted: worker' },
  {
    name: 'a verdict without check and reporting durations decodes check as not recorded',
    actual: durationOf(verdictLine(`{${PHASES}}`), 'check'),
    expected: '{"_tag":"not-recorded"}',
  },
  {
    name: 'a verdict without check and reporting durations decodes reporting as not recorded',
    actual: durationOf(verdictLine(`{${PHASES}}`), 'reporting'),
    expected: '{"_tag":"not-recorded"}',
  },
  {
    name: 'a measured verdict re-encodes byte for byte',
    actual: reencodedOf(measuredVerdict),
    expected: `${measuredVerdict}\n`,
  },
  {
    name: 'a not-run check verdict re-encodes byte for byte',
    actual: reencodedOf(notRunVerdict),
    expected: `${notRunVerdict}\n`,
  },
  {
    name: 'a measured zero check duration is accepted',
    actual: refusalOf(verdictLine(`{${PHASES},"check":{"_tag":"measured","ms":0}}`)),
    expected: 'accepted: verdict',
  },
  {
    name: 'an Ignored line dispatches to mutantTested',
    actual: kindOf(mutantLine('Ignored', 'src/a.ts', COST, '"arid-logging: console.log"')),
    expected: 'mutantTested:Ignored',
  },
  { name: 'a Killed line dispatches to mutantTested', actual: kindOf(declaredMutant), expected: 'mutantTested:Killed' },
]

const refusedRows: ReadonlyArray<{ readonly name: string; readonly actual: string; readonly error: RegExp }> = [
  {
    name: 'an undeclared mutant status is refused',
    actual: refusalOf(mutantLine('NotAStatus', 'src/a.ts', COST)),
    error: /^refused:/,
  },
  {
    name: 'a diff scope without sources is refused naming sources',
    actual: refusalOf(planLine('{"_tag":"DiffScoped","base":"b","head":"h","files":["src/a.ts"]}')),
    error: /\bsources\b/,
  },
  {
    name: 'a mutant line omitting its file is refused',
    actual: refusalOf(mutantLine('Killed', null, COST)),
    error: /file/,
  },
  {
    name: 'a mutant line omitting its cost is refused',
    actual: refusalOf(
      `{"_tag":"mutant","id":"0000000000000001","status":"Killed","file":"src/a.ts",${LOCATION},"mutator":"ArithmeticOperator","replacement":null,"completed":1,"total":3,"static":false,"statusReason":null,${READS_NOWHERE}}`,
    ),
    error: /cost/,
  },
  {
    name: 'a line omitting the subsumption key is refused',
    actual: refusalOf(
      `{"_tag":"mutant","id":"0000000000000001","status":"Ignored","file":"src/a.ts",${LOCATION},"mutator":"ArithmeticOperator","replacement":null,"completed":1,"total":3,"static":false,"cost":${COST},"statusReason":${IGNORED_REASON}}`,
    ),
    error: /subsumption/,
  },
  {
    name: 'a Subsumed reference on a Killed line is refused',
    actual: refusalOf(lineWith('Killed', NO_REASON, SUBSUMED_REFERENCE)),
    error: /Subsumed reference only on an Ignored/,
  },
  {
    name: 'a Readmitted reference on an Ignored line is refused',
    actual: refusalOf(lineWith('Ignored', IGNORED_REASON, READMITTED_REFERENCE)),
    error: /Subsumed reference only on an Ignored/,
  },
  {
    name: 'an Ignored line with no rule reason is refused',
    actual: refusalOf(mutantLine('Ignored', 'src/a.ts', 'null')),
    error: /^refused:/,
  },
  {
    name: 'an Ignored line with a rule outside the vocabulary is refused',
    actual: refusalOf(mutantLine('Ignored', 'src/a.ts', 'null', '"made-up-rule: x"')),
    error: /^refused:/,
  },
  {
    name: 'an Ignored line naming a bare rule is refused',
    actual: refusalOf(mutantLine('Ignored', 'src/a.ts', 'null', '"arid-logging"')),
    error: /^refused:/,
  },
  { name: 'an unknown event tag is refused', actual: refusalOf('{"_tag":"notAnEvent","total":1}'), error: /^refused:/ },
  {
    name: 'a worker line omitting startupMs is refused',
    actual: refusalOf('{"_tag":"worker","schemaVersion":"10.0","role":"testRunner","index":0}'),
    error: /^refused:/,
  },
  {
    name: 'a negative check duration is refused',
    actual: refusalOf(verdictLine(`{${PHASES},"check":{"_tag":"measured","ms":-1}}`)),
    error: /^refused:/,
  },
  {
    name: 'a non-finite check duration is refused',
    actual: refusalOf(verdictLine(`{${PHASES},"check":{"_tag":"measured","ms":"Infinity"}}`)),
    error: /^refused:/,
  },
  {
    name: 'an undeclared check duration kind is refused',
    actual: refusalOf(verdictLine(`{${PHASES},"check":{"_tag":"zero"}}`)),
    error: /^refused:/,
  },
]

describe('the machine-stream wire codec', () => {
  it.each(acceptedRows)('$name', function*(row, { expect }) {
    yield* expect(row.actual).toEqual(row.expected)
  })

  it.each(refusedRows)('$name', function*(row, { expect }) {
    yield* expect(row.actual).toMatch(row.error)
  })
})
