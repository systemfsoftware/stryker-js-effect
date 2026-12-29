import { NodeServices } from '@effect/platform-node'
import * as Effect from 'effect/Effect'
import * as FileSystem from 'effect/FileSystem'
import type { TestProject } from 'vitest/node'

import { bakeFirstRuns } from './first-runs.js'
import { BUILT_CLI, setFixtureRoot } from './fixture-store.js'
import { buildTemplates } from './templates.js'

const nodeLayer = NodeServices.layer

const makeRoot: Effect.Effect<string, never, FileSystem.FileSystem> = Effect.gen(function*() {
  const fs = yield* FileSystem.FileSystem
  const built = yield* fs.exists(BUILT_CLI)
  if (!built) {
    return yield* Effect.die(new Error('dist/main.mjs is missing - build the package first'))
  }
  return yield* fs.realPath(yield* fs.makeTempDirectory({ prefix: 'stryker-js-fixtures-' }))
}).pipe(Effect.orDie)

export default async function setup(project: TestProject): Promise<() => Promise<void>> {
  const root = await Effect.runPromise(makeRoot.pipe(Effect.provide(nodeLayer)))
  setFixtureRoot(root)
  project.provide('fixtureRoot', root)
  await Effect.runPromise(
    Effect.gen(function*() {
      yield* buildTemplates
      yield* bakeFirstRuns(root)
    }).pipe(Effect.provide(nodeLayer)),
  )
  return async () => {
    await Effect.runPromise(
      Effect.gen(function*() {
        const fs = yield* FileSystem.FileSystem
        yield* fs.remove(root, { recursive: true, force: true })
      }).pipe(Effect.provide(nodeLayer), Effect.ignore),
    )
  }
}
