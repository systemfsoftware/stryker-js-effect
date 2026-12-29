import { Gherkin, Given, it, makeFeature, Then, When } from '@systemfsoftware/effect-gherkin-spec'
import { Engine } from '@systemfsoftware/stryker-js'
import { RunEvent } from '@systemfsoftware/stryker-js-cli-contract'
import * as Effect from 'effect/Effect'
import * as Fiber from 'effect/Fiber'
import * as FileSystem from 'effect/FileSystem'
import * as Path from 'effect/Path'
import * as ChildProcess from 'effect/process/ChildProcess'
import * as ChildProcessSpawner from 'effect/process/ChildProcessSpawner'
import * as S from 'effect/Schema'
import * as Scope from 'effect/Scope'
import * as Stream from 'effect/Stream'

import { copyTemplate } from './__fixtures__/fixture-store.js'

const Feature = makeFeature({ it })

const STRYKER_BIN = decodeURIComponent(new URL('../dist/main.mjs', import.meta.url).pathname)

const decodeVerdictLine = S.decodeUnknownEffect(S.fromJsonString(RunEvent.VerdictReached))

interface RunOutcome {
  readonly exitCode: number
  readonly lastLine: string
}

const prepareProject = (
  breakThreshold: number | null,
): Effect.Effect<string, never, FileSystem.FileSystem | Path.Path | Scope.Scope> =>
  copyTemplate(breakThreshold === null ? 'break-threshold/null' : 'break-threshold/100')

const runStryker = (
  root: string,
  mode: 'human' | 'machine',
): Effect.Effect<RunOutcome, never, ChildProcessSpawner.ChildProcessSpawner> =>
  Effect.scoped(
    Effect.gen(function*() {
      const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
      const handle = yield* spawner.spawn(
        ChildProcess.make(globalThis.process.execPath, [STRYKER_BIN, 'run'], {
          cwd: root,
          stdin: 'ignore',
          stdout: 'pipe',
          stderr: 'pipe',
          env: { STRYKER_MODE: mode, NO_COLOR: '1' },
          extendEnv: true,
        }),
      )
      const printed = yield* Effect.forkScoped(handle.stdout.pipe(Stream.decodeText, Stream.mkString))
      const exitCode = yield* handle.exitCode
      const output = yield* Fiber.join(printed)
      return { exitCode: Number(exitCode), lastLine: output.trim().split('\n').at(-1) ?? '' }
    }),
  ).pipe(Effect.orDie)

Feature('Failing the build when the mutation score is under the break threshold', { timeout: 180_000 })
  .withLayer(Engine.nodePlatformLayer)
  .live('the built stryker binary runs a consumer project in a real Node process')
  .body(({ scenario }) => {
    scenario(
      'A score under the break threshold exits 1',
      Gherkin.Do.pipe(
        Given('a project whose tests kill no mutant and whose break threshold is 100')(
          'root',
          () => prepareProject(100),
        ),
        When('stryker runs it in human mode')('ran', (s) => runStryker(s.root, 'human')),
        Then('the process exits 1')((s, expect) => expect(s.ran.exitCode).toBe(1)),
      ),
    )

    scenario(
      'A score under the break threshold exits 1 in machine mode and still ends the stream with the verdict',
      Gherkin.Do.pipe(
        Given('a project whose tests kill no mutant and whose break threshold is 100')(
          'root',
          () => prepareProject(100),
        ),
        When('stryker runs it in machine mode')('ran', (s) => runStryker(s.root, 'machine')),
        When('the last stdout line is decoded as a verdict')('verdict', (s) => decodeVerdictLine(s.ran.lastLine)),
        Then('the process exits 1 and the verdict reports survivors under the break threshold')((s, expect) =>
          expect({
            exitCode: s.ran.exitCode,
            tag: s.verdict._tag,
            survivedIsPositive: s.verdict.counts.survived > 0,
            breakThreshold: s.verdict.thresholds.break,
          }).toEqual({
            exitCode: 1,
            tag: 'verdict',
            survivedIsPositive: true,
            breakThreshold: 100,
          })
        ),
      ),
    )

    scenario(
      'Without a break threshold the same score exits 0',
      Gherkin.Do.pipe(
        Given('a project whose tests kill no mutant and that sets no break threshold')(
          'root',
          () => prepareProject(null),
        ),
        When('stryker runs it in human mode')('ran', (s) => runStryker(s.root, 'human')),
        Then('the process exits 0')((s, expect) => expect(s.ran.exitCode).toBe(0)),
      ),
    )
  })
