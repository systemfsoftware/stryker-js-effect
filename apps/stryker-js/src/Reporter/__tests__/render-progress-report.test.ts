import { describe, it } from '@systemfsoftware/vitest'

import type { ProgressBarState, ProgressTally } from '../progress-report.schema.js'
import { renderProgressTick } from '../render-progress-report.js'

const TALLY: ProgressTally = {
  survived: 0,
  timedOut: 0,
  tested: 4,
  mutants: 10,
  total: 10,
  ticks: 4,
  ticksByMutantId: {},
  timing: { net: 0, overhead: 0 },
  capabilities: { reloadEnvironment: false },
  startedAt: 0,
}

const BAR: ProgressBarState = { total: 10, curr: 4 }

describe('rendering the remaining time of a progress tick', () => {
  it('Should_LabelRemainingTimeBelowOneMinute_When_TheRunHasJustStarted', function*({ expect }) {
    yield* expect(renderProgressTick({ bar: BAR, tally: TALLY, now: 1_000 })).toContain('remaining: <1m)')
  })

  it('Should_LabelRemainingTimeInMinutes_When_TwoMinutesRemain', function*({ expect }) {
    yield* expect(renderProgressTick({ bar: BAR, tally: TALLY, now: 100_000 })).toContain('remaining: ~2m)')
  })

  it('Should_LabelRemainingTimeUnavailable_When_NoTimeRemains', function*({ expect }) {
    yield* expect(renderProgressTick({ bar: BAR, tally: TALLY, now: 0 })).toContain('remaining: n/a)')
  })
})
