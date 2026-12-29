import * as NodeFileSystem from '@effect/platform-node-shared/NodeFileSystem'
import * as NodePath from '@effect/platform-node-shared/NodePath'
import { Mutant } from '@systemfsoftware/stryker-js-plugin-interface'
import { layer } from '@systemfsoftware/vitest'
import * as Codegen from 'effect/Codegen'
import * as FileSystem from 'effect/FileSystem'
import * as JsonSchema from 'effect/JsonSchema'
import * as Layer from 'effect/Layer'
import * as Path from 'effect/Path'
import * as Schema from 'effect/Schema'
import * as Representation from 'effect/SchemaRepresentation'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const platformLayer = Layer.mergeAll(NodeFileSystem.layer, NodePath.layer)

const UPSTREAM_PACKAGE = 'mutation-testing-report-schema'
const UPSTREAM_VERSION = '3.9.0'
const GENERATOR = 'scripts/generate-report.ts'

const BREAK_THRESHOLD = {
  description: 'The mutation score below which the run breaks. Null disables the break.',
  anyOf: [{ type: 'number', minimum: 0, maximum: 100 }, { type: 'null' }],
} as const

const upstreamDocument = fileURLToPath(import.meta.resolve(`${UPSTREAM_PACKAGE}/mutation-testing-report-schema.json`))

type JsonObject = { readonly [key: string]: JsonValue }
type JsonValue = JsonObject | ReadonlyArray<JsonValue> | string | number | boolean | null

const isJsonObject = (value: JsonValue): value is JsonObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const objectAt = (node: JsonValue | undefined, path: string): JsonObject => {
  let current: JsonValue | undefined = node
  for (const segment of path.split('.')) {
    current = current !== undefined && isJsonObject(current) ? current[segment] : undefined
  }
  if (current === undefined || !isJsonObject(current)) {
    throw new Error(`the upstream report schema has no object at ${path}`)
  }
  return current
}

const readUpstreamDocument = (): JsonObject => JSON.parse(readFileSync(upstreamDocument, 'utf8')) as JsonObject

const statusEnum = (document: JsonObject): ReadonlyArray<string> => {
  const status = objectAt(document, 'properties.files.additionalProperties.properties.mutants.items.properties.status')
  const declared = status['enum']
  if (!Array.isArray(declared) || !declared.every((member) => typeof member === 'string')) {
    throw new Error('the upstream report schema declares no mutant status enum')
  }
  return declared
}

const sameStatuses = (declared: ReadonlyArray<string>, ours: ReadonlyArray<string>): boolean =>
  declared.length === ours.length && declared.every((member) => ours.includes(member))

const withBreakThreshold = (document: JsonObject): JsonObject => {
  const properties = objectAt(document, 'properties')
  const thresholds = objectAt(properties, 'thresholds')
  return {
    ...document,
    properties: {
      ...properties,
      thresholds: { ...thresholds, properties: { ...objectAt(thresholds, 'properties'), break: BREAK_THRESHOLD } },
    },
  }
}

const assembleDocument = (document: JsonObject): JsonObject => {
  const definitions: Record<string, JsonValue> = {}
  const promoteMembers = (node: JsonValue): JsonValue => {
    if (Array.isArray(node)) return node.map(promoteMembers)
    if (!isJsonObject(node)) return node
    const walked: Record<string, JsonValue> = {}
    for (const [key, value] of Object.entries(node)) walked[key] = promoteMember(value)
    return walked
  }
  const promoteMember = (value: JsonValue): JsonValue => {
    const walked = promoteMembers(value)
    const title = isJsonObject(walked) ? walked['title'] : undefined
    if (!isJsonObject(walked) || typeof title !== 'string' || walked['type'] !== 'object') return walked
    const key = `${title.charAt(0).toLowerCase()}${title.slice(1)}`
    definitions[key] = walked
    return { $ref: `#/definitions/${key}` }
  }
  const declared = document['definitions']
  if (isJsonObject(declared)) {
    for (const [key, value] of Object.entries(declared)) definitions[key] = promoteMembers(value)
  }
  const { definitions: _dropped, ...root } = document
  return { ...(promoteMembers(root) as JsonObject), definitions }
}

const TESTS_COMPLETED = {
  description:
    'The number of tests actually completed in order to test this mutant. Can differ from "coveredBy" because of bailing a mutant test run after first failing test.',
  type: 'integer',
  minimum: 0,
  maximum: Number.MAX_SAFE_INTEGER,
} as const

const withCountedTests = (document: JsonObject): JsonObject => {
  const properties = objectAt(document, 'properties')
  const files = objectAt(properties, 'files')
  const file = objectAt(files, 'additionalProperties')
  const mutants = objectAt(objectAt(file, 'properties'), 'mutants')
  const mutant = objectAt(mutants, 'items')
  return {
    ...document,
    properties: {
      ...properties,
      files: {
        ...files,
        additionalProperties: {
          ...file,
          properties: {
            ...objectAt(file, 'properties'),
            mutants: {
              ...mutants,
              items: {
                ...mutant,
                properties: { ...objectAt(mutant, 'properties'), testsCompleted: TESTS_COMPLETED },
              },
            },
          },
        },
      },
    },
  }
}

const contractDocument = (upstream: JsonObject): JsonObject =>
  assembleDocument(withCountedTests(withBreakThreshold(upstream)))

const liveSchema = (document: JsonObject): Schema.Top =>
  Representation.fromJsonSchemaDocument(JsonSchema.fromSchemaDraft07(document), { patterns: 'apply' })

const literalsSource = (members: ReadonlyArray<string>): string =>
  `Schema.Literals([${members.map((member) => JSON.stringify(member)).join(', ')}])`

const unionSource = (members: ReadonlyArray<string>): string =>
  members.map((member) => JSON.stringify(member)).join(' | ')

const countOccurrences = (source: string, needle: string): number => source.split(needle).length - 1

const PRINTED_IMPORT = 'import * as Schema from "effect/Schema"\n'

const reportModuleSource = (): string => {
  const upstream = readUpstreamDocument()
  const members = [...Mutant.MutantStatusSchema.literals]
  const declared = statusEnum(upstream)
  const document = contractDocument(upstream)
  if (!sameStatuses(declared, members)) {
    throw new Error(
      `upstream mutant statuses [${declared.join(', ')}] differ from MutantStatusSchema [${members.join(', ')}]`,
    )
  }
  const { representation, references } = Representation.toRepresentation(liveSchema(document).ast)
  const module = new Codegen.Module()
  module.addSchemas({ MutationTestResult: representation }, { references })
  const printed = module.print()
  const literal = literalsSource(members)
  const union = unionSource(members)
  const literalCount = countOccurrences(printed, literal)
  const unionCount = countOccurrences(printed, union)
  if (!printed.startsWith(PRINTED_IMPORT) || literalCount !== 1 || unionCount !== 1) {
    throw new Error(
      `the generated report schema carries ${literalCount} mutant status literals and ${unionCount} unions after its Schema import, expected one of each`,
    )
  }
  return [
    `// Generated from ${UPSTREAM_PACKAGE}@${UPSTREAM_VERSION} by ${GENERATOR}. Do not edit.`,
    `import * as Schema from 'effect/Schema'`,
    '',
    `import { type MutantStatus, MutantStatusSchema } from '../Mutant.schema.js'`,
    printed
      .slice(PRINTED_IMPORT.length)
      .replace(literal, 'MutantStatusSchema')
      .replace(union, 'MutantStatus')
      .replaceAll(/\bSchema\.Number\b/gu, 'Schema.Finite'),
  ].join('\n')
}

const reportDocumentSource = (): string => {
  const draft07 = liveSchema(contractDocument(readUpstreamDocument())).pipe(
    Schema.toJsonSchemaDocument,
    JsonSchema.toDocumentDraft07,
  )
  const published = {
    $schema: JsonSchema.META_SCHEMA_URI_DRAFT_07,
    ...draft07.schema,
    definitions: draft07.definitions,
  }
  return `${JSON.stringify(published, null, 2)}\n`
}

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

type JsonJson = Schema.Json

const isJsonObjectValue = (value: JsonJson | undefined): value is { readonly [key: string]: JsonJson } =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const objectAtPath = (value: JsonJson | undefined, keyPath: readonly string[]): JsonJson | undefined => {
  let current = value
  for (const key of keyPath) {
    if (!isJsonObjectValue(current)) return undefined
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
    const document = yield* Schema.decodeEffect(Schema.fromJsonString(Schema.Json))(text)
    yield* expect(objectAtPath(document, ['definitions', 'thresholds', 'properties', 'break'])).toEqual({
      description: 'The mutation score below which the run breaks. Null disables the break.',
      anyOf: [{ type: 'number', minimum: 0, maximum: 100 }, { type: 'null' }],
    })
  })
})
