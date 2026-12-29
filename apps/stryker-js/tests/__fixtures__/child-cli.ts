import { RunEvent } from '@systemfsoftware/stryker-js-cli-contract'
import type { Options } from '@systemfsoftware/stryker-js-plugin-interface'
import * as Effect from 'effect/Effect'
import * as Fiber from 'effect/Fiber'
import * as FileSystem from 'effect/FileSystem'
import { dual } from 'effect/Function'
import * as Option from 'effect/Option'
import type { PlatformError } from 'effect/PlatformError'
import * as ChildProcess from 'effect/process/ChildProcess'
import * as ChildProcessSpawner from 'effect/process/ChildProcessSpawner'
import * as S from 'effect/Schema'
import * as Stream from 'effect/Stream'

import { BUILT_CLI } from './fixture-store.js'

export interface BuiltCliRun {
  readonly exitCode: number
  readonly stdout: string
  readonly stderr: string
  readonly events: Option.Option<ReadonlyArray<RunEvent.RunEvent>>
}

export const runBuiltCli = (
  input: {
    readonly root: string
    readonly args?: ReadonlyArray<string>
    readonly env?: Readonly<Record<string, string>>
  },
): Effect.Effect<BuiltCliRun, never, ChildProcessSpawner.ChildProcessSpawner> =>
  Effect.scoped(
    Effect.gen(function*() {
      const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
      const handle = yield* spawner.spawn(
        ChildProcess.make(globalThis.process.execPath, [BUILT_CLI, ...(input.args ?? ['run'])], {
          cwd: input.root,
          stdin: 'ignore',
          stdout: 'pipe',
          stderr: 'pipe',
          env: {
            STRYKER_MODE: 'machine',
            NO_COLOR: '1',
            GITHUB_ACTIONS: '',
            ALLOW_LOCAL_MUTATION: '1',
            ...input.env,
          },
          extendEnv: true,
        }),
      )
      const stdout = yield* Effect.forkScoped(handle.stdout.pipe(Stream.decodeText, Stream.mkString))
      const stderr = yield* Effect.forkScoped(handle.stderr.pipe(Stream.decodeText, Stream.mkString))
      const exitCode = Number(yield* handle.exitCode)
      const printed = yield* Fiber.join(stdout)
      const logged = yield* Fiber.join(stderr)
      return {
        exitCode,
        stdout: printed,
        stderr: logged,
        events: S.decodeOption(RunEvent.RunEventWireText)(printed),
      }
    }),
  ).pipe(Effect.orDie)

export const childFailureDetailOf = (run: BuiltCliRun): string => {
  const stderr = run.stderr.trim()
  return stderr.length > 0 ? stderr : run.stdout.trim()
}

export const childEventsOf: {
  (run: BuiltCliRun, label: string): Effect.Effect<ReadonlyArray<RunEvent.RunEvent>, never>
  (label: string): (run: BuiltCliRun) => Effect.Effect<ReadonlyArray<RunEvent.RunEvent>, never>
} = dual(
  2,
  (run: BuiltCliRun, label: string) =>
    Option.match(run.events, {
      onNone: () =>
        Effect.die(
          new Error(`${label} did not print decodable run events (exit ${run.exitCode}): ${childFailureDetailOf(run)}`),
        ),
      onSome: (events) => Effect.succeed(events),
    }),
)

const encodeJsonText = (value: Options.PartialStrykerOptions): string =>
  Option.getOrThrowWith(
    S.encodeOption(S.fromJsonString(S.Json))(value as S.Json),
    () => new Error('fixture options must encode as JSON'),
  )

const configModuleOf = (options: Options.PartialStrykerOptions): string => `export default ${encodeJsonText(options)}\n`

export const withTemporaryConfig: {
  <A, E, R>(
    root: string,
    options: Options.PartialStrykerOptions,
    use: (configFile: string) => Effect.Effect<A, E, R>,
  ): Effect.Effect<A, E | PlatformError, R | FileSystem.FileSystem>
  <A, E, R>(
    options: Options.PartialStrykerOptions,
    use: (configFile: string) => Effect.Effect<A, E, R>,
  ): (root: string) => Effect.Effect<A, E | PlatformError, R | FileSystem.FileSystem>
} = dual(
  3,
  <A, E, R>(
    root: string,
    options: Options.PartialStrykerOptions,
    use: (configFile: string) => Effect.Effect<A, E, R>,
  ): Effect.Effect<A, E | PlatformError, R | FileSystem.FileSystem> =>
    Effect.gen(function*() {
      const fs = yield* FileSystem.FileSystem
      const configPath = yield* fs.makeTempFile({ prefix: 'stryker-config-', suffix: '.mjs' })
      yield* fs.writeFileString(configPath, configModuleOf(options)).pipe(Effect.orDie)
      return yield* use(configPath).pipe(Effect.ensuring(fs.remove(configPath, { force: true }).pipe(Effect.ignore)))
    }),
)
