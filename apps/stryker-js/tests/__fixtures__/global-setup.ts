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

const removeRoot = (root: string): Effect.Effect<void, never, FileSystem.FileSystem> =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    yield* fs.remove(root, { recursive: true, force: true })
  }).pipe(Effect.ignore)

const teardownOf = (root: string): () => Promise<void> => () =>
  Effect.runPromise(removeRoot(root).pipe(Effect.provide(nodeLayer)))

export default function setup(project: TestProject): Promise<() => Promise<void>> {
  const program = Effect.gen(function*() {
    const root = yield* makeRoot
    setFixtureRoot(root)
    project.provide('fixtureRoot', root)
    yield* Effect.gen(function*() {
      yield* buildTemplates
      yield* bakeFirstRuns
    }).pipe(
      Effect.catchCause((cause) =>
        Effect.gen(function*() {
          yield* removeRoot(root)
          return yield* Effect.failCause(cause)
        })
      ),
    )
    return teardownOf(root)
  }).pipe(Effect.provide(nodeLayer))
  return Effect.runPromise(program)
}
