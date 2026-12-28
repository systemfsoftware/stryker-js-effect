import { appendFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import math from '../src/math.js'
import { EXECUTION_LOG, holdWhenCheckpointSettled } from './hold.mjs'

test('adds two numbers', () => {
  appendFileSync(EXECUTION_LOG, 'adds two numbers\n')
  holdWhenCheckpointSettled()
  expect(math.add(1, 2)).toBe(3)
})
