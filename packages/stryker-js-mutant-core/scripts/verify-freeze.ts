import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { exit } from 'node:process'

interface Freeze {
  readonly laws_sha256?: string
}

const packageRoot = new URL('../', import.meta.url)
const freeze = JSON.parse(readFileSync(new URL('FREEZE.json', packageRoot), 'utf8')) as Freeze
const lawsSha256 = freeze.laws_sha256
const actual = createHash('sha256').update(readFileSync(new URL('LAWS.bend', packageRoot))).digest('hex')

if (lawsSha256 !== actual) {
  console.error(`FREEZE.json laws_sha256 ${String(lawsSha256)} does not match LAWS.bend sha256 ${actual}`)
  exit(1)
}
