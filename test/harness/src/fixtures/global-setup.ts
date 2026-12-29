import { Cause, Exit, ManagedRuntime } from 'effect'

import { HarnessPlatformLive } from '../harness/harness-layers.js'
import { BakedFixtureCache } from './fixture-cache.service.js'

export default async function setup(): Promise<() => Promise<void>> {
  const runtime = ManagedRuntime.make(HarnessPlatformLive)
  const outcome = await runtime.runPromiseExit(BakedFixtureCache.bakeProgram)
  if (Exit.isFailure(outcome)) {
    await runtime.dispose()
    throw new Error(Cause.pretty(outcome.cause))
  }
  process.env[BakedFixtureCache.BAKED_ROOT_ENV] = outcome.value.root
  process.env[BakedFixtureCache.BAKED_KEYS_ENV] = JSON.stringify(outcome.value.keys)
  process.env[BakedFixtureCache.COMPOSITION_DIR_ENV] = outcome.value.compositionDir
  return async () => {
    try {
      await runtime.runPromise(BakedFixtureCache.teardownProgram(outcome.value))
    } finally {
      await runtime.dispose()
    }
  }
}
