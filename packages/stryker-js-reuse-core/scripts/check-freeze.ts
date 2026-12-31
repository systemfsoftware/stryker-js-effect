import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

type JsonObject = { readonly [key: string]: JsonValue }
type JsonValue = JsonObject | ReadonlyArray<JsonValue> | string | number | boolean | null

const isJsonObject = (value: JsonValue): value is JsonObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const packageRoot = fileURLToPath(new URL('..', import.meta.url))
const freeze = JSON.parse(readFileSync(join(packageRoot, 'FREEZE.json'), 'utf8')) as JsonValue

if (!isJsonObject(freeze)) {
  throw new Error('FREEZE.json must contain a JSON object')
}

const lawsSha256 = freeze['laws_sha256']

if (typeof lawsSha256 !== 'string') {
  throw new Error('FREEZE.json must contain a string laws_sha256')
}

const actual = createHash('sha256').update(readFileSync(join(packageRoot, 'LAWS.bend'))).digest('hex')

if (lawsSha256 !== actual) {
  throw new Error(`FREEZE.json laws_sha256 ${lawsSha256} does not match LAWS.bend sha256 ${actual}`)
}
