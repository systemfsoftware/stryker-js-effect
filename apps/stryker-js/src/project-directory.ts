import * as Arr from 'effect/Array'
import * as Effect from 'effect/Effect'
import { dual } from 'effect/Function'
import * as Option from 'effect/Option'

export const projectsOf = (projects: ReadonlyArray<string> | undefined): ReadonlyArray<string> =>
  Option.getOrElse(Option.filter(Option.fromUndefinedOr(projects), Arr.isReadonlyArrayNonEmpty), () => ['.'])

/**
 * Runs `body` once per `--projects` entry, one at a time. No entries means the
 * project root alone.
 */
export const forEachProjectDirectory: {
  <A, E, R>(
    body: (directory: string) => Effect.Effect<A, E, R>,
  ): (projects: ReadonlyArray<string> | undefined) => Effect.Effect<ReadonlyArray<A>, E, R>
  <A, E, R>(
    projects: ReadonlyArray<string> | undefined,
    body: (directory: string) => Effect.Effect<A, E, R>,
  ): Effect.Effect<ReadonlyArray<A>, E, R>
} = dual(2, <A, E, R>(
  projects: ReadonlyArray<string> | undefined,
  body: (directory: string) => Effect.Effect<A, E, R>,
): Effect.Effect<ReadonlyArray<A>, E, R> =>
  Effect.forEach(projectsOf(projects), (directory) => body(directory), {
    concurrency: 1,
  }))
