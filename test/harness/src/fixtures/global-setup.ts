import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { Cause, Exit, ManagedRuntime } from 'effect'

import {
  COVERAGE_PACKAGES_ENV,
  COVERAGE_ROOTS_ENV,
  setupCoverageDirectory,
} from '@systemfsoftware/stryker-process-coverage'

import { HarnessPlatformLive } from '../harness/harness-layers.js'
import { BakedFixtureCache } from './fixture-cache.service.js'

const packageDir = fileURLToPath(new URL('../../', import.meta.url))
const coverageParent = join(packageDir, 'node_modules', '.cache', 'stryker-integration', 'coverage')

export default async function setup(): Promise<() => Promise<void>> {
  const disposeCoverage = setupCoverageDirectory({ rootDirectory: coverageParent })
  const runtime = ManagedRuntime.make(HarnessPlatformLive)
  const outcome = await runtime.runPromiseExit(BakedFixtureCache.bakeProgram)
  if (Exit.isFailure(outcome)) {
    disposeCoverage()
    await runtime.dispose()
    throw new Error(Cause.pretty(outcome.cause))
  }
  process.env[BakedFixtureCache.BAKED_ROOT_ENV] = outcome.value.root
  process.env[BakedFixtureCache.BAKED_KEYS_ENV] = JSON.stringify(outcome.value.keys)
  process.env[BakedFixtureCache.COMPOSITION_DIR_ENV] = outcome.value.compositionDir
  process.env[BakedFixtureCache.PACKAGES_ENV] = JSON.stringify(outcome.value.packages)
  process.env[COVERAGE_ROOTS_ENV] = JSON.stringify(outcome.value.coverageRoots)
  process.env[COVERAGE_PACKAGES_ENV] = JSON.stringify(outcome.value.packages)
  return async () => {
    try {
      await runtime.runPromise(BakedFixtureCache.teardownProgram(outcome.value))
    } finally {
      await runtime.dispose()
      disposeCoverage()
    }
  }
}
