import { describe, it } from '@systemfsoftware/vitest'
import * as Result from 'effect/Result'

import { classifyShardChildExit, ClassifyShardChildExitCommand } from '../classify-shard-child-exit.workflow.js'

const exitClassOf = (exitCode: number): string =>
  Result.getOrElse(
    classifyShardChildExit(ClassifyShardChildExitCommand.make({ exitCode })),
    (neverError) => neverError,
  ).exitClass

const rows = [
  { name: 'Should_ClassifyAsConfigError_When_ExitCodeIs2', exitCode: 2, expected: 'ConfigError' },
  { name: 'Should_ClassifyAsRuntimeError_When_ExitCodeIs0', exitCode: 0, expected: 'RuntimeError' },
  { name: 'Should_ClassifyAsRuntimeError_When_ExitCodeIs1', exitCode: 1, expected: 'RuntimeError' },
  { name: 'Should_ClassifyAsRuntimeError_When_ExitCodeIs3', exitCode: 3, expected: 'RuntimeError' },
  { name: 'Should_ClassifyAsRuntimeError_When_ExitCodeIsNegative2', exitCode: -2, expected: 'RuntimeError' },
] as const

describe('classifyShardChildExit', () => {
  it.each(rows)('$name', function*(row, { expect }) {
    yield* expect(exitClassOf(row.exitCode)).toEqual(row.expected)
  })
})
