/// <reference types="vitest/importMeta" />
import * as S from 'effect/Schema'

export const WrittenSchemaVersion = S.Literal('1.0')

if (import.meta.vitest !== void 0) {
  const { describe, it } = await import('@systemfsoftware/vitest')
  const Result = await import('effect/Result')
  const { MutationTestResult } = await import('./generated/report.schema.js')

  type ReportProbe = { readonly [key: string]: S.Json }

  const sampleMutant = (): ReportProbe => ({
    id: '0000000000000001',
    mutatorName: 'ArithmeticOperator',
    status: 'Killed',
    location: { start: { line: 1, column: 1 }, end: { line: 1, column: 2 } },
  })

  const sampleFile = (): ReportProbe => ({
    language: 'typescript',
    source: 'const a = 1',
    mutants: [sampleMutant()],
  })

  const sampleReport = (): ReportProbe => ({
    schemaVersion: '1.1',
    thresholds: { high: 80, low: 60, break: 70 },
    files: { 'src/order.ts': sampleFile() },
    performance: { setup: 1, initialRun: 2, mutation: 3 },
    system: { ci: true, os: { platform: 'linux' } },
  })

  const withoutKey = (record: ReportProbe, key: string): ReportProbe => {
    const { [key]: _dropped, ...rest } = record
    return rest
  }

  const reportWith = (fields: ReportProbe): ReportProbe => ({ ...sampleReport(), ...fields })

  const reportWithVersion = (schemaVersion: string): ReportProbe => reportWith({ schemaVersion })

  const reportWithThresholds = (thresholds: ReportProbe): ReportProbe => reportWith({ thresholds })

  const reportWithHighThreshold = (high: number): ReportProbe => reportWithThresholds({ high, low: 60 })

  const reportWithBreakThreshold = (breaking: null | number): ReportProbe =>
    reportWithThresholds({ high: 80, low: 60, break: breaking })

  const reportWithMutant = (mutant: ReportProbe): ReportProbe =>
    reportWith({ files: { 'src/order.ts': { ...sampleFile(), mutants: [mutant] } } })

  const reportWithStatus = (status: string): ReportProbe => reportWithMutant({ ...sampleMutant(), status })

  const reportWithLine = (line: number): ReportProbe =>
    reportWithMutant({ ...sampleMutant(), location: { start: { line, column: 1 }, end: { line, column: 2 } } })

  const reportWithoutThresholds = (): ReportProbe => withoutKey(sampleReport(), 'thresholds')

  const reportWithoutMutantKey = (key: string): ReportProbe => reportWithMutant(withoutKey(sampleMutant(), key))

  const reportOutcome = (document: S.Json): string => {
    const decoded = S.decodeUnknownResult(MutationTestResult, { reportInput: true })(document)
    return Result.isSuccess(decoded) ? 'accepted' : `refused: ${decoded.failure.message}`
  }

  const acceptedRows: ReadonlyArray<{ readonly name: string; readonly document: ReportProbe }> = [
    { name: 'a report naming the pinned upstream minor version is accepted', document: reportWithVersion('1.1') },
    { name: 'a mutant status from the shared vocabulary is accepted', document: reportWithStatus('Killed') },
    { name: 'an integer high threshold inside the range is accepted', document: reportWithHighThreshold(80) },
    { name: 'a fractional break threshold is accepted', document: reportWithBreakThreshold(80.5) },
    { name: 'a null break threshold is accepted', document: reportWithBreakThreshold(null) },
    { name: 'a mutant on the first line is accepted', document: reportWithLine(1) },
    { name: 'a report carrying thresholds, mutant location and mutant status is accepted', document: sampleReport() },
  ]

  const refusedRows: ReadonlyArray<{
    readonly name: string
    readonly document: ReportProbe
    readonly error: RegExp
  }> = [
    {
      name: 'a report naming another major version is refused naming the version',
      document: reportWithVersion('3'),
      error: /^refused:[\s\S]*3/,
    },
    {
      name: 'an undeclared mutant status is refused naming it',
      document: reportWithStatus('NotAStatus'),
      error: /^refused:[\s\S]*NotAStatus/,
    },
    {
      name: 'a fractional high threshold is refused',
      document: reportWithHighThreshold(80.5),
      error: /^refused:/,
    },
    {
      name: 'a high threshold above the range is refused',
      document: reportWithHighThreshold(101),
      error: /^refused:/,
    },
    {
      name: 'a break threshold above the range is refused',
      document: reportWithBreakThreshold(101),
      error: /^refused:/,
    },
    {
      name: 'a mutant on line zero is refused',
      document: reportWithLine(0),
      error: /^refused:/,
    },
    {
      name: 'a report that omits its thresholds is refused',
      document: reportWithoutThresholds(),
      error: /^refused:/,
    },
    {
      name: 'a mutant that omits its location is refused',
      document: reportWithoutMutantKey('location'),
      error: /^refused:/,
    },
    {
      name: 'a mutant that omits its status is refused',
      document: reportWithoutMutantKey('status'),
      error: /^refused:/,
    },
  ]

  describe('the report codec decodes what the upstream report schema declares', () => {
    it.each(acceptedRows)('$name', function*(row, { expect }) {
      yield* expect(reportOutcome(row.document)).toEqual('accepted')
    })

    it.each(refusedRows)('$name', function*(row, { expect }) {
      yield* expect(reportOutcome(row.document)).toMatch(row.error)
    })
  })
}
