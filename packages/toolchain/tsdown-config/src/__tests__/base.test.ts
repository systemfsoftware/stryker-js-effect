import { SOURCE_CONDITION, sourceExports, typesPathFor, withSourceFirst } from '@systemfsoftware/tsdown-config'
import { describe, it } from '@systemfsoftware/vitest'

const typesPathRows = [
  {
    name: 'a trailing .mjs is swapped for .d.ts',
    dtsExt: '.d.ts',
    path: 'dist/index.mjs',
    expected: 'dist/index.d.ts',
  },
  {
    name: 'a trailing .mjs is swapped for .d.mts',
    dtsExt: '.d.mts',
    path: 'dist/index.mjs',
    expected: 'dist/index.d.mts',
  },
  { name: 'a path not ending in .mjs is untouched', dtsExt: '.d.ts', path: 'dist/index.js', expected: 'dist/index.js' },
  { name: 'only the trailing .mjs is swapped', dtsExt: '.d.ts', path: 'dist/a.mjs.mjs', expected: 'dist/a.mjs.d.ts' },
] as const

const withSourceRows: ReadonlyArray<{
  readonly name: string
  readonly entry: string | { readonly [key: string]: string | undefined; readonly default: string }
  readonly dtsExt: string
  readonly keys: readonly string[]
  readonly expected: string | Record<string, string | undefined>
}> = [
  {
    name: 'a condition entry keeps condition, types and default in that order with values conserved',
    entry: { [SOURCE_CONDITION]: './src/index.ts', types: './dist/index.d.ts', default: './dist/index.mjs' },
    dtsExt: '.d.mts',
    keys: [SOURCE_CONDITION, 'types', 'default'],
    expected: { [SOURCE_CONDITION]: './src/index.ts', types: './dist/index.d.ts', default: './dist/index.mjs' },
  },
  {
    name: 'an entry without a condition orders types before default',
    entry: { default: './dist/index.mjs', types: './dist/index.d.ts' },
    dtsExt: '.d.mts',
    keys: ['types', 'default'],
    expected: { types: './dist/index.d.ts', default: './dist/index.mjs' },
  },
  {
    name: 'an entry without types derives types from the default path',
    entry: { default: './dist/index.mjs' },
    dtsExt: '.d.mts',
    keys: ['types', 'default'],
    expected: { types: './dist/index.d.mts', default: './dist/index.mjs' },
  },
  {
    name: 'an entry carrying types never re-derives them',
    entry: { default: './dist/index.js', types: './types/custom.d.ts' },
    dtsExt: '.d.mts',
    keys: ['types', 'default'],
    expected: { types: './types/custom.d.ts', default: './dist/index.js' },
  },
  {
    name: 'a condition entry without types derives types between condition and default',
    entry: { [SOURCE_CONDITION]: './src/index.ts', default: './dist/index.mjs' },
    dtsExt: '.d.mts',
    keys: [SOURCE_CONDITION, 'types', 'default'],
    expected: { [SOURCE_CONDITION]: './src/index.ts', types: './dist/index.d.mts', default: './dist/index.mjs' },
  },
  {
    name: 'a string entry is normalized to derived types followed by the path',
    entry: './dist/index.mjs',
    dtsExt: '.d.mts',
    keys: ['types', 'default'],
    expected: { types: './dist/index.d.mts', default: './dist/index.mjs' },
  },
]

const exportsRows: ReadonlyArray<{
  readonly name: string
  readonly manifest: Record<string, string | Record<string, string | undefined>>
  readonly documents?: readonly string[]
  readonly expected: Record<string, string | Record<string, string | undefined>>
}> = [
  {
    name: 'the ./package.json self-reference passes through untouched while other entries are mapped',
    manifest: { '.': { default: './dist/index.mjs' }, './package.json': './package.json' },
    expected: {
      '.': { types: './dist/index.d.mts', default: './dist/index.mjs' },
      './package.json': './package.json',
    },
  },
  {
    name: 'the key set is conserved for string and object entries',
    manifest: {
      '.': './dist/index.mjs',
      './feature': { [SOURCE_CONDITION]: './src/feature.ts', default: './dist/feature.mjs' },
    },
    expected: {
      '.': { types: './dist/index.d.mts', default: './dist/index.mjs' },
      './feature': {
        [SOURCE_CONDITION]: './src/feature.ts',
        types: './dist/feature.d.mts',
        default: './dist/feature.mjs',
      },
    },
  },
  {
    name: 'explicit entry types are carried through and never re-derived',
    manifest: { '.': { types: './types/index.d.ts', default: './dist/index.js' } },
    expected: { '.': { types: './types/index.d.ts', default: './dist/index.js' } },
  },
  {
    name: 'documents map to default alone while other entries map as without documents',
    manifest: { '.': './dist/index.mjs' },
    documents: ['./schema.json', './report.json'],
    expected: {
      '.': { types: './dist/index.d.mts', default: './dist/index.mjs' },
      './schema.json': { default: './schema.json' },
      './report.json': { default: './report.json' },
    },
  },
]

const idempotenceManifest = {
  '.': './dist/index.mjs',
  './feature': { [SOURCE_CONDITION]: './src/feature.ts', default: './dist/feature.mjs' },
} as const

const idempotenceExpected = {
  '.': { types: './dist/index.d.mts', default: './dist/index.mjs' },
  './feature': {
    [SOURCE_CONDITION]: './src/feature.ts',
    types: './dist/feature.d.mts',
    default: './dist/feature.mjs',
  },
} as const

describe('typesPathFor', () => {
  it.each(typesPathRows)('$name', function*(row, { expect }) {
    yield* expect(typesPathFor(row.dtsExt, row.path)).toEqual(row.expected)
  })
})

describe('withSourceFirst', () => {
  it.each(withSourceRows)('$name', function*(row, { expect }) {
    const actual = withSourceFirst(row.entry, row.dtsExt)
    yield* expect({ keys: Object.keys(actual), entry: actual }).toEqual({ keys: row.keys, entry: row.expected })
  })
})

describe('sourceExports', () => {
  const config = sourceExports({ dtsExt: '.d.mts' })

  it('Should_DeclareSourceConditionAsDevExports_When_Configured', function*({ expect }) {
    yield* expect(config.devExports).toEqual('@systemfsoftware/source')
  })

  it.each(exportsRows)('$name', function*(row, { expect }) {
    const actual = sourceExports({ dtsExt: '.d.mts', documents: row.documents ?? [] }).customExports({
      ...row.manifest,
    })
    yield* expect(actual).toEqual(row.expected)
  })

  it('Should_MapTwiceLikeOnce_When_Mapping', function*({ expect }) {
    const once = config.customExports({ ...idempotenceManifest })
    const twice = config.customExports({ ...once })
    yield* expect({ once, twice }).toEqual({ once: idempotenceExpected, twice: idempotenceExpected })
  })
})
