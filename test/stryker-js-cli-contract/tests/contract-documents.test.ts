import * as NodeFileSystem from '@effect/platform-node-shared/NodeFileSystem'
import * as NodePath from '@effect/platform-node-shared/NodePath'
import { it, layer } from '@systemfsoftware/vitest'
import * as FileSystem from 'effect/FileSystem'
import * as Layer from 'effect/Layer'
import * as Path from 'effect/Path'

import {
  spanTaxonomyDocumentSource,
  stockCatalogDocumentSource,
  streamDocumentSource,
} from '../../../packages/stryker-js-cli-contract/scripts/contract-documents.js'

const platformLayer = Layer.mergeAll(NodeFileSystem.layer, NodePath.layer)

const generatedRows = [
  {
    name: 'the committed stream document equals the document generated from the event union',
    relativePath: 'contract/stream.schema.json',
    source: streamDocumentSource,
  },
  {
    name: 'the committed stock catalog document equals the document generated from the catalog',
    relativePath: 'contract/stock-catalog.json',
    source: stockCatalogDocumentSource,
  },
  {
    name: 'the committed span taxonomy document equals the document generated from the taxonomy',
    relativePath: 'contract/span-taxonomy.json',
    source: spanTaxonomyDocumentSource,
  },
] as const

layer(platformLayer)('the published CLI contract documents', (it) => {
  it.each(generatedRows)('$name', function*(row, { expect }) {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const root = yield* path.fromFileUrl(new URL('../../../', import.meta.url))
    const committed = yield* fs.readFileString(
      path.join(root, 'packages/stryker-js-cli-contract', row.relativePath),
    )
    yield* expect(row.source()).toEqual(committed)
  })
})
