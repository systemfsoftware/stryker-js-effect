import { describe, it } from '@systemfsoftware/vitest'
import * as Result from 'effect/Result'
import * as S from 'effect/Schema'

import { Options } from '@systemfsoftware/stryker-js-plugin-interface'

const decodeIncremental = (
  input: { readonly incremental?: boolean; readonly force?: boolean },
): { readonly incremental: boolean; readonly incrementalFile: string } | string => {
  const decoded = S.decodeResult(Options.StrykerOptionsSchema)(input)
  return Result.isSuccess(decoded)
    ? { incremental: decoded.success.incremental, incrementalFile: decoded.success.incrementalFile }
    : `refused: ${decoded.failure.message}`
}

const rows = [
  {
    name: 'an empty configuration opts in and names the default file',
    input: {},
    expected: { incremental: true, incrementalFile: 'reports/stryker-incremental.json' },
  },
  {
    name: 'an explicit opt-out stays off',
    input: { incremental: false },
    expected: { incremental: false, incrementalFile: 'reports/stryker-incremental.json' },
  },
  {
    name: 'a forced run keeps incremental on',
    input: { incremental: true, force: true },
    expected: { incremental: true, incrementalFile: 'reports/stryker-incremental.json' },
  },
] as const

describe('mutation testing is incremental by default', () => {
  it.each(rows)('$name', function*(row, { expect }) {
    yield* expect(decodeIncremental(row.input)).toEqual(row.expected)
  })
})
