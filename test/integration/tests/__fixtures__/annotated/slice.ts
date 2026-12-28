import type { PlacementSliceEncoded } from '../placement-slice.schema.js'

export const annotatedSampleSlice: PlacementSliceEncoded = {
  id: 'annotated-sample',
  fixtureDir: 'test/integration/tests/__fixtures__/annotated',
  mutateFiles: ['src/arithmetic.ts', 'src/effect-concurrency.ts'],
  packageGlobs: ['.'],
  excludedMutations: ['UpdateOperator'],
  optInMutations: ['acme/FlipSide'],
  providerModules: ['provider.mjs'],
  coverageAnalysis: 'perTest',
  waivers: [],
}
