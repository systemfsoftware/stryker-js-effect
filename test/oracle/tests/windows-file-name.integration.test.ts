import { NodeCrypto, NodePath } from '@effect/platform-node'
import { Gherkin, it, makeFeature, Then, When } from '@systemfsoftware/effect-gherkin-spec'
import { Instrument, Mutator } from '@systemfsoftware/stryker-js-instrumenter'
import { Effect, Layer } from 'effect'

const Feature = makeFeature({ it })

const stockOptions = (
  options: Omit<Instrument.InstrumenterOptions, 'mutators' | 'mutantSetPolicy'> & {
    readonly mutantSetPolicy?: Instrument.InstrumenterOptions['mutantSetPolicy']
  },
): Instrument.InstrumenterOptions => {
  const { mutantSetPolicy = 'default', ...rest } = options
  return { ...rest, mutantSetPolicy, mutators: Mutator.selectMutators(Mutator.stockRegistry, []) }
}

Feature('Windows file names in the instrumenter')
  .live('parses real source with the oxc parser loaded at run time')
  .withLayer(Layer.empty)
  .body(({ scenario }) => {
    scenario(
      'Windows and POSIX sources keep canonical names on both files and mutants',
      Gherkin.Do.pipe(
        When('a Windows path under the Windows separator and a POSIX path are instrumented')(
          'results',
          () =>
            Effect.all([
              Instrument.instrument(
                [{ name: 'C:\\src\\a.ts', content: 'export const a = true', mutate: true }],
                stockOptions({ ignorers: [], excludedMutations: [] }),
              ).pipe(Effect.provide(Layer.merge(NodePath.layerWin32, NodeCrypto.layerDigest))),
              Instrument.instrument(
                [{ name: '/src/b.ts', content: 'export const a = true', mutate: true }],
                stockOptions({ ignorers: [], excludedMutations: [] }),
              ).pipe(Effect.provide(Layer.merge(NodePath.layerPosix, NodeCrypto.layerDigest))),
            ]),
        ),
        Then('the mutant names match each returned file name per platform')(({ results }, expect) =>
          expect(results.map((result) => ({
            files: result.files.map((file) => file.name).sort(),
            mutants: [...new Set(result.mutants.map((mutant) => mutant.fileName))].sort(),
          }))).toEqual([
            { files: ['C:/src/a.ts'], mutants: ['C:/src/a.ts'] },
            { files: ['/src/b.ts'], mutants: ['/src/b.ts'] },
          ])
        ),
      ),
    )

    scenario(
      'A POSIX source name holding a backslash is refused at the boundary',
      Gherkin.Do.pipe(
        When('a POSIX file name with a backslash is instrumented')('error', () =>
          Instrument.instrument(
            [{ name: '/src/a\\b.ts', content: 'export const a = true', mutate: true }],
            stockOptions({ ignorers: [], excludedMutations: [] }),
          ).pipe(Effect.provide(Layer.merge(NodePath.layerPosix, NodeCrypto.layerDigest)), Effect.flip)),
        Then('the typed InstrumentError names the refused file')((
          { error }: { error: Instrument.InstrumentError },
          expect,
        ) =>
          expect({
            tag: error._tag,
            namesFile: error.message.includes('/src/a\\b.ts'),
          }).toEqual({ tag: 'InstrumentError', namesFile: true })
        ),
      ),
    )
  })
