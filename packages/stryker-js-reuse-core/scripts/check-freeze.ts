import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

type FreezeDocument = { readonly laws_sha256: string }

const isFreezeDocument = (value: unknown): value is FreezeDocument =>
  typeof value === 'object' &&
  value !== null &&
  !Array.isArray(value) &&
  'laws_sha256' in value &&
  typeof value.laws_sha256 === 'string'

const packageRoot = fileURLToPath(new URL('..', import.meta.url))

const decodeLawsSha256 = (text: string): string => {
  let document: FreezeDocument
  try {
    const parsed = JSON.parse(text)
    if (!isFreezeDocument(parsed)) {
      throw new Error('FREEZE.json must contain a JSON object with a string laws_sha256')
    }
    document = parsed
  } catch (cause) {
    if (cause instanceof SyntaxError) throw new Error('FREEZE.json is not valid JSON', { cause })
    throw cause
  }
  return document.laws_sha256
}

const lawsSha256 = decodeLawsSha256(readFileSync(join(packageRoot, 'FREEZE.json'), 'utf8'))
const actual = createHash('sha256').update(readFileSync(join(packageRoot, 'LAWS.bend'))).digest('hex')

if (lawsSha256 !== actual) {
  throw new Error(`FREEZE.json laws_sha256 ${lawsSha256} does not match LAWS.bend sha256 ${actual}`)
}
