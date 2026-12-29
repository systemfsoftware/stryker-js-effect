import * as NodeFileSystem from '@effect/platform-node-shared/NodeFileSystem'
import * as NodePath from '@effect/platform-node-shared/NodePath'
import { RunEvent, SpanTaxonomy, StockCatalog } from '@systemfsoftware/stryker-js-cli-contract'
import { layer } from '@systemfsoftware/vitest'
import * as FileSystem from 'effect/FileSystem'
import * as JsonSchema from 'effect/JsonSchema'
import * as Layer from 'effect/Layer'
import * as Path from 'effect/Path'
import * as Result from 'effect/Result'
import * as Schema from 'effect/Schema'

const platformLayer = Layer.mergeAll(NodeFileSystem.layer, NodePath.layer)

const streamDocumentSource = (): string => {
  const draft07 = RunEvent.RunEvent.pipe(Schema.toJsonSchemaDocument, JsonSchema.toDocumentDraft07)
  const published = {
    $schema: JsonSchema.META_SCHEMA_URI_DRAFT_07,
    ...draft07.schema,
    definitions: draft07.definitions,
  }
  return `${JSON.stringify(published, null, 2)}\n`
}

const stockCatalogDocumentSource = (): string => `${JSON.stringify(StockCatalog.StockCatalog.entries, null, 2)}\n`

const spanDocumentOf = (member: (typeof SpanTaxonomy.spanMembers)[number]) => ({
  id: member.name,
  name: member.name,
  attributes: Object.fromEntries(
    Object.entries(member.attributes).map((
      [key, schema],
    ) => [key, {
      ...Schema.toJsonSchemaDocument(schema).schema,
      ...(schema.ast.context?.isOptional === true ? { optional: true } : {}),
    }]),
  ),
})

const spanTaxonomyDocumentSource = (): string =>
  `${
    JSON.stringify(
      Result.getOrThrowWith(
        Schema.decodeUnknownResult(SpanTaxonomy.SpanDocuments)(SpanTaxonomy.spanMembers.map(spanDocumentOf)),
        (error) => new Error(`the span taxonomy is not a valid contract document: ${error.message}`),
      ),
      null,
      2,
    )
  }\n`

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
