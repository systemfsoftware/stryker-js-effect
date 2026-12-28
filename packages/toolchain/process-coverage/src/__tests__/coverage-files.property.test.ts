import { describe, it } from '@systemfsoftware/vitest'
import * as fc from 'fast-check'

import {
  CoverageFileDecodeError,
  type InstrumentedFileCoverage,
  mergeRawCoverage,
  parseCoverageFile,
  type RawCoverageMap,
} from '../coverage-files.js'

const coverageOf = (statementHits: number): InstrumentedFileCoverage => ({
  path: '/repo/packages/example/dist/index.mjs',
  statementMap: {
    '0': {
      start: { line: 1, column: 0 },
      end: { line: 1, column: 10 },
    },
  },
  fnMap: {},
  branchMap: {},
  s: { '0': statementHits },
  f: {},
  b: {},
})

const hitsArb = fc.integer({ min: 0, max: 1000 })

const decodeOutcomeOf = (text: string): { readonly tag: string; readonly file: string; readonly named: boolean } => {
  try {
    parseCoverageFile('broken.json', text)
    return { tag: 'accepted', file: '', named: false }
  } catch (error) {
    return error instanceof CoverageFileDecodeError
      ? { tag: error.name, file: error.file, named: error.message.includes('broken.json') }
      : { tag: error instanceof Error ? error.name : String(error), file: '', named: false }
  }
}

const sourceMap: NonNullable<InstrumentedFileCoverage['inputSourceMap']> = {
  version: 3,
  file: 'index.mjs',
  names: [],
  mappings: 'AAAA',
  sources: ['/repo/packages/example/src/index.ts'],
  sourcesContent: [''],
}

describe('mergeRawCoverage', () => {
  it('sums statement hits for the same file and keeps its source map', function*({ expect }) {
    const left: RawCoverageMap = {
      '/repo/packages/example/dist/index.mjs': {
        ...coverageOf(2),
        inputSourceMap: sourceMap,
      },
    }
    const right: RawCoverageMap = {
      '/repo/packages/example/dist/index.mjs': {
        ...coverageOf(3),
        inputSourceMap: sourceMap,
      },
    }
    const merged = mergeRawCoverage(left, right)
    const entry = merged['/repo/packages/example/dist/index.mjs']
    yield* expect({ hits: entry?.s['0'], sources: entry?.inputSourceMap?.sources }).toEqual({
      hits: 5,
      sources: ['/repo/packages/example/src/index.ts'],
    })
  })

  it('sums any pair of non-negative hit counts', function*({ expect }) {
    const samples = fc.sample(hitsArb, 50)
    const sums: Array<{ readonly expected: number; readonly actual: number }> = []
    for (const leftHits of samples) {
      for (const rightHits of samples.slice(0, 5)) {
        const merged = mergeRawCoverage(
          { '/repo/packages/example/dist/index.mjs': coverageOf(leftHits) },
          { '/repo/packages/example/dist/index.mjs': coverageOf(rightHits) },
        )
        sums.push({
          expected: leftHits + rightHits,
          actual: merged['/repo/packages/example/dist/index.mjs']?.s['0'] ?? -1,
        })
      }
    }
    yield* expect(sums).toSatisfy(
      (pairs) => pairs.every((pair) => pair.actual === pair.expected),
      'every merged statement count equals the sum of the two inputs',
    )
  })

  it('merges distinct files without dropping either', function*({ expect }) {
    const merged = mergeRawCoverage(
      { '/repo/a.mjs': coverageOf(1) },
      { '/repo/b.mjs': { ...coverageOf(2), path: '/repo/b.mjs' } },
    )
    yield* expect(Object.keys(merged).sort()).toEqual(['/repo/a.mjs', '/repo/b.mjs'])
  })
})

describe('parseCoverageFile', () => {
  it('names the file and reason on malformed JSON', function*({ expect }) {
    yield* expect(decodeOutcomeOf('{')).toEqual({
      tag: 'CoverageFileDecodeError',
      file: 'broken.json',
      named: true,
    })
  })

  it('rejects a JSON value that is not a coverage map', function*({ expect }) {
    yield* expect(decodeOutcomeOf('[]')).toEqual({
      tag: 'CoverageFileDecodeError',
      file: 'broken.json',
      named: true,
    })
  })
})
