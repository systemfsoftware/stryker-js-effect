import { NodeCrypto } from '@effect/platform-node'
import { Format, Instrument, Mutator } from '@systemfsoftware/stryker-js-instrumenter'
import * as Effect from 'effect/Effect'

export const instrument = (
  files: readonly Instrument.File[],
  options: Instrument.InstrumenterOptions,
  registry?: Format.FormatRegistry,
) => Instrument.instrument(files, options, registry).pipe(Effect.provide(NodeCrypto.layerDigest))

export const stockOptions = (
  options: Omit<Instrument.InstrumenterOptions, 'mutators' | 'mutantSetPolicy'> & {
    readonly mutantSetPolicy?: Instrument.InstrumenterOptions['mutantSetPolicy']
  },
): Instrument.InstrumenterOptions => {
  const { mutantSetPolicy = 'default', ...rest } = options
  return { ...rest, mutantSetPolicy, mutators: Mutator.selectMutators(Mutator.stockRegistry, []) }
}
