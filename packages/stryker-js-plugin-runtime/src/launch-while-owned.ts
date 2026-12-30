import * as Effect from 'effect/Effect'
import * as Layer from 'effect/Layer'
import * as Stdio from 'effect/Stdio'
import * as Stream from 'effect/Stream'

/**
 * Launches a worker for as long as the process that spawned it lives. The engine holds the write end of the worker's
 * stdin and writes nothing to it, so stdin ends when the engine exits, however it exits: a killed engine runs no
 * finalizer, and the worker's socket never reports a client that is gone.
 */
export const launchWhileOwned = <A, E, R>(worker: Layer.Layer<A, E, R>): Effect.Effect<void, E, R | Stdio.Stdio> =>
  Effect.gen(function*() {
    const stdio = yield* Stdio.Stdio
    const orphaned = stdio.stdin.pipe(Stream.runDrain, Effect.ignore)
    yield* Effect.raceFirst(Layer.launch(worker), orphaned)
  })
