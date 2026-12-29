import { it } from '@systemfsoftware/vitest'

import { Alpha } from './pair.schema.js'

it('Should_DeclareCountField_When_Defined', function*({ expect }) {
  yield* expect(Object.keys(Alpha.fields)).toEqual(['count'])
})
