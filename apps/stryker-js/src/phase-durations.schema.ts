import { RunEvent } from '@systemfsoftware/stryker-js-cli-contract'
import { Report } from '@systemfsoftware/stryker-js-plugin-interface'
import * as S from 'effect/Schema'

export const PhaseMarkSchema = S.Struct({
  phase: RunEvent.RunPhase,
  elapsedMs: Report.NonNegativeFinite,
})
export type PhaseMark = typeof PhaseMarkSchema.Type

const MAX_DATE_MS = 8_640_000_000_000_000
const CheckerBusyMsSchema = S.Int.check(S.isBetween({ minimum: 0, maximum: MAX_DATE_MS }))

export const CheckerBusyReadingSchema = S.Struct({
  startMs: CheckerBusyMsSchema,
  endMs: CheckerBusyMsSchema,
})
export type CheckerBusyReading = typeof CheckerBusyReadingSchema.Type

export const CheckerBusyIntervalSchema = CheckerBusyReadingSchema.check(
  S.makeFilter(
    (reading: CheckerBusyReading) => reading.endMs >= reading.startMs,
    { expected: 'a checker-busy interval whose end does not precede its start' },
  ),
)
export type CheckerBusyInterval = typeof CheckerBusyIntervalSchema.Type

export const checkerBusyIntervalOf = (reading: CheckerBusyReading): CheckerBusyInterval => ({
  startMs: reading.startMs,
  endMs: Math.max(reading.startMs, reading.endMs),
})

export const checkerBusyMsOf = (intervals: readonly CheckerBusyInterval[]): number =>
  [...intervals]
    .sort((left, right) => left.startMs - right.startMs)
    .reduce(
      ({ busyMs, reach }, span) => ({
        busyMs: busyMs + Math.max(0, span.endMs - Math.max(span.startMs, reach)),
        reach: Math.max(reach, span.endMs),
      }),
      { busyMs: 0, reach: Number.NEGATIVE_INFINITY },
    ).busyMs

if (import.meta.vitest !== void 0) {
  const { it } = await import('@systemfsoftware/vitest')
  const Arr = await import('effect/Array')

  const holds = (conditions: readonly boolean[]): boolean => conditions.every((condition) => condition)

  const isSupportedMs = (ms: number): boolean => holds([Number.isInteger(ms), ms >= 0, ms <= MAX_DATE_MS])

  const isBusyReading = (reading: CheckerBusyReading): boolean =>
    holds([isSupportedMs(reading.startMs), isSupportedMs(reading.endMs), reading.endMs >= reading.startMs])

  const orderedEndOf = (reading: CheckerBusyReading, interval: CheckerBusyInterval): boolean =>
    reading.endMs >= reading.startMs ? interval.endMs === reading.endMs : interval.endMs === reading.startMs

  const acceptedByTheSchema = S.is(CheckerBusyIntervalSchema)

  const BOUNDARY_MS = [-1, 0, 0.5, 1, MAX_DATE_MS, MAX_DATE_MS + 1, Number.MAX_SAFE_INTEGER]
  const withBoundaryMs = (drawn: number): ReadonlyArray<number> => [...BOUNDARY_MS, drawn]

  const coveredMsOf = (intervals: readonly CheckerBusyInterval[], start: number, end: number): number =>
    intervals.some((interval) => holds([interval.startMs <= start, interval.endMs >= end])) ? end - start : 0

  const unionMsOf = (intervals: readonly CheckerBusyInterval[]): number => {
    const endpoints = [...new Set(intervals.flatMap(({ startMs, endMs }) => [startMs, endMs]))].sort((a, b) => a - b)
    const pairs = endpoints.slice(1).map((end, index) => [endpoints[index] ?? end, end] as const)
    return pairs.reduce((total, [start, end]) => total + coveredMsOf(intervals, start, end), 0)
  }

  it.prop(
    '∀r_CheckerBusyReading_≡RefusedExactlyWhenAReadingIsNotASupportedMsOrItsEndPrecedesItsStart',
    { of: [S.Tuple([S.Int, S.Int])], subject: acceptedByTheSchema },
    (subject, [[drawnStart, drawnEnd]]) =>
      Arr.every(
        withBoundaryMs(drawnStart),
        (startMs) =>
          Arr.every(withBoundaryMs(drawnEnd), (endMs) =>
            subject({ startMs, endMs }) === isBusyReading({ startMs, endMs })),
      ),
  )

  it.prop(
    '∀r_CheckerBusyReading_≡ClampedToTheLaterReadingAndAccepted',
    { of: [CheckerBusyReadingSchema], subject: checkerBusyIntervalOf },
    (subject, [reading]) => {
      const interval = subject(reading)
      return holds([
        acceptedByTheSchema(interval),
        interval.startMs === reading.startMs,
        orderedEndOf(reading, interval),
      ])
    },
  )

  it.prop(
    '∀intervals_CheckerBusyMs_⊆LongestAndSum',
    { of: [S.Array(CheckerBusyIntervalSchema)], subject: checkerBusyMsOf },
    (subject, [intervals]) => {
      const spans = intervals.map((interval) => interval.endMs - interval.startMs)
      const longest = Math.max(0, ...spans)
      const sum = spans.reduce((total, span) => total + span, 0)
      const busyMs = subject(intervals)
      return holds([busyMs === unionMsOf(intervals), busyMs >= longest, busyMs <= sum])
    },
  )

  it.prop(
    '∀segments_DisjointCheckerBusyMs_≡Sum',
    { of: [S.Array(CheckerBusyIntervalSchema)], subject: checkerBusyMsOf },
    (subject, [drawn]) => {
      const endpoints = [...new Set(drawn.flatMap(({ startMs, endMs }) => [startMs, endMs]))].sort((a, b) => a - b)
      const intervals = endpoints
        .slice(1)
        .map((end, index) => ({ startMs: endpoints[index] ?? end, endMs: end }))
      return subject(intervals) ===
        intervals.reduce((total, interval) => total + (interval.endMs - interval.startMs), 0)
    },
  )

  it.prop(
    '∀intervals_CheckerBusyMs_≡Reordered',
    { of: [S.Array(CheckerBusyIntervalSchema)], subject: checkerBusyMsOf },
    (subject, [intervals]) =>
      subject(intervals) === unionMsOf(intervals) &&
      subject([...intervals].reverse()) === unionMsOf(intervals),
  )

  it.prop(
    '∀intervals_CheckerBusyMs_≡SplitFirst',
    {
      of: [S.Array(CheckerBusyIntervalSchema), CheckerBusyMsSchema],
      subject: checkerBusyMsOf,
    },
    (subject, [intervals, rawCut]) => {
      const first = intervals[0]
      if (first === undefined) {
        return true
      }
      const cut = first.startMs + Math.min(first.endMs - first.startMs, rawCut)
      return subject(intervals) ===
        subject([{ startMs: first.startMs, endMs: cut }, { startMs: cut, endMs: first.endMs }, ...intervals.slice(1)])
    },
  )

  it.prop(
    '∀intervals_CheckerBusyMs_≡Duplicated',
    { of: [S.Array(CheckerBusyIntervalSchema)], subject: checkerBusyMsOf },
    (subject, [intervals]) =>
      subject(intervals) === unionMsOf(intervals) &&
      subject([...intervals, ...intervals]) === unionMsOf(intervals),
  )
}
