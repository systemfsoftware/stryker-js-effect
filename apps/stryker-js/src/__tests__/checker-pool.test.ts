import { describe, it } from '@systemfsoftware/vitest'

import { checkerReleaseOutcomes } from './checker-pool.helpers.js'

describe('checker pool', () => {
  it('Should_release checker resources exactly once for every scope outcome', function*({ expect }) {
    const outcomes = yield* checkerReleaseOutcomes
    yield* expect(outcomes).toEqual({ finished: true, failed: true, interrupted: true })
  })
})
