import { runMain } from '@effect/platform-node/NodeRuntime'
import { Effect } from 'effect'

import { BakedFixtureCache } from '../src/fixtures/fixture-cache.service.js'
import { HarnessPlatformLive } from '../src/harness/harness-layers.js'

runMain(BakedFixtureCache.lockProgram.pipe(Effect.provide(HarnessPlatformLive)))
