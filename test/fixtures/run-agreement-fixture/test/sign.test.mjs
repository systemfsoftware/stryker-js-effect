import { expect, test } from 'vitest'
import signModule from '../src/sign.js'
import { holdWhenCheckpointSettled } from './hold.mjs'

test('names positive values', () => {
  holdWhenCheckpointSettled()
  expect(signModule.sign(1)).toBe('positive')
})
