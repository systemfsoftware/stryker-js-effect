import { NodeCrypto, NodeFileSystem } from '@effect/platform-node'
import { Gherkin, Given, it, makeFeature, Then, When } from '@systemfsoftware/effect-gherkin-spec'
import { Instrument } from '@systemfsoftware/stryker-js-instrumenter'
import { Effect, Layer } from 'effect'

import { type ShapeEntry, shapes } from '../testResources/effect-concurrency/shapes.js'
import { effectConcurrencyFixtureFiles, type FixtureFile } from './__fixtures__/effect-concurrency-files.js'
import { instrument, stockOptions } from './__fixtures__/instrument.js'

const CONCURRENCY_MUTATOR_NAMES: readonly string[] = ['AtomicUpdateSplit', 'FinalizerEscape', 'SynchronizationRemoval']

const R6_PAIRS: Record<string, true> = {
  'Ref.modify': true,
  'Ref.modifySome': true,
  'Ref.update': true,
  'Ref.updateSome': true,
  'Ref.updateAndGet': true,
  'Ref.getAndUpdate': true,
  'SynchronizedRef.modify': true,
  'SynchronizedRef.modifySome': true,
  'SynchronizedRef.update': true,
  'SynchronizedRef.updateSome': true,
  'SynchronizedRef.updateAndGet': true,
  'SynchronizedRef.getAndUpdate': true,
}

const R7_PAIRS: Record<string, true> = {
  'Semaphore.withPermits': true,
  'Semaphore.withPermit': true,
  'Effect.uninterruptible': true,
  'Effect.uninterruptibleMask': true,
}

const R8_PAIRS: Record<string, true> = {
  'Effect.ensuring': true,
  'Effect.onExit': true,
  'Effect.onError': true,
  'Effect.onInterrupt': true,
  'Effect.acquireRelease': true,
  'Effect.acquireUseRelease': true,
}

const pairOf = (entry: ShapeEntry): string => `${entry.module}.${entry.operation}`

const Feature = makeFeature({ it })

Feature('Planting the Effect concurrency faults by default')
  .live('reads fixture files from disk and parses real source with the oxc parser')
  .withLayer(Layer.mergeAll(NodeFileSystem.layer, NodeCrypto.layerDigest))
  .body(({ scenario }) => {
    scenario(
      "A run whose mutator selection is the stock registry's defaults with an empty opt-in list plants every concurrency fault, and every fixture still carries ordinary mutants",
      Gherkin.Do.pipe(
        Given('every concurrency fixture module has been read from disk')(
          'fixtures',
          () => effectConcurrencyFixtureFiles,
        ),
        When("the files are instrumented with the stock registry's default selection and an empty opt-in list")(
          'result',
          ({ fixtures }: { fixtures: readonly FixtureFile[] }) =>
            instrument(
              fixtures.map((fixture) => ({ name: fixture.name, content: fixture.content, mutate: true })),
              stockOptions({ ignorers: [], excludedMutations: [] }),
            ),
        ),
        Then('the report names every concurrency mutator, and no fixture came out empty')((
          { fixtures, result }: { fixtures: readonly FixtureFile[]; result: Instrument.InstrumentResult },
          expect,
        ) =>
          expect({
            concurrencyMutators: [
              ...new Set(
                result.mutants
                  .map((mutant) => mutant.mutatorName)
                  .filter((name) => CONCURRENCY_MUTATOR_NAMES.includes(name)),
              ),
            ].sort(),
            emptyFiles: fixtures
              .filter((fixture) => !result.mutants.some((mutant) => mutant.fileName === fixture.name))
              .map((fixture) => fixture.name),
          }).toEqual({ concurrencyMutators: CONCURRENCY_MUTATOR_NAMES, emptyFiles: [] })
        ),
      ),
    )

    scenario(
      'The shape table names exactly the operations the product contract lists',
      Gherkin.Do.pipe(
        Given('the shape table of covered calls')('table', () => Effect.succeed(shapes)),
        When('the module and operation pairs are collected from the table')(
          'pairs',
          ({ table }: { table: readonly ShapeEntry[] }) =>
            Effect.succeed(
              Object.keys(Object.fromEntries(table.map((entry) => [pairOf(entry), true]))).sort(),
            ),
        ),
        Then('they match the contract lists exactly, nothing more and nothing missing')((
          { pairs }: { pairs: readonly string[] },
          expect,
        ) => expect(pairs).toEqual(Object.keys({ ...R6_PAIRS, ...R7_PAIRS, ...R8_PAIRS }).sort())),
      ),
    )
  })
