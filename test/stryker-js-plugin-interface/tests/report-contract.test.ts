import * as NodeFileSystem from '@effect/platform-node-shared/NodeFileSystem'
import * as NodePath from '@effect/platform-node-shared/NodePath'
import { it, layer } from '@systemfsoftware/vitest'
import * as FileSystem from 'effect/FileSystem'
import * as Layer from 'effect/Layer'
import * as Path from 'effect/Path'
import * as S from 'effect/Schema'

import {
  reportDocumentSource,
  reportModuleSource,
} from '../../../packages/stryker-js-plugin-interface/scripts/report-contract.js'

const platformLayer = Layer.mergeAll(NodeFileSystem.layer, NodePath.layer)

const generatedRows = [
  {
    name: 'the committed generated report module equals the generator output',
    relativePath: 'src/generated/report.schema.ts',
    source: reportModuleSource,
  },
  {
    name: 'the committed report contract document equals the assembler output',
    relativePath: 'contract/report.schema.json',
    source: reportDocumentSource,
  },
] as const

type JsonObject = { readonly [key: string]: S.Json }

const isJsonObject = (value: S.Json | undefined): value is JsonObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const objectAt = (value: S.Json | undefined, keyPath: readonly string[]): S.Json | undefined => {
  let current = value
  for (const key of keyPath) {
    if (!isJsonObject(current)) return undefined
    current = current[key]
  }
  return current
}

layer(platformLayer)('the published report contract', (it) => {
  it.each(generatedRows)('$name', function*(row, { expect }) {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const root = yield* path.fromFileUrl(new URL('../../../', import.meta.url))
    const committed = yield* fs.readFileString(
      path.join(root, 'packages/stryker-js-plugin-interface', row.relativePath),
    )
    yield* expect(row.source()).toEqual(committed)
  })

  it('the published document carries the product break threshold on the thresholds definition', function*({ expect }) {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const root = yield* path.fromFileUrl(new URL('../../../', import.meta.url))
    const text = yield* fs.readFileString(
      path.join(root, 'packages/stryker-js-plugin-interface/contract/report.schema.json'),
    )
    const document = yield* S.decodeEffect(S.fromJsonString(S.Json))(text)
    yield* expect(objectAt(document, ['definitions', 'thresholds', 'properties', 'break'])).toEqual({
      description: 'The mutation score below which the run breaks. Null disables the break.',
      anyOf: [{ type: 'number', minimum: 0, maximum: 100 }, { type: 'null' }],
    })
  })
})
