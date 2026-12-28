import { randomUUID } from 'node:crypto'
import { mkdirSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { createCoverageMap } from '@vitest/istanbul-lib-coverage'
import type { FileCoverageData } from '@vitest/istanbul-lib-coverage'
import type { InputSourceMap } from '@vitest/istanbul-lib-instrument'

export { COVERAGE_GLOBAL_KEY } from './env.js'
import { COVERAGE_GLOBAL_KEY } from './env.js'

export interface InstrumentedFileCoverage extends FileCoverageData {
  readonly inputSourceMap?: InputSourceMap
}

export type RawCoverageMap = Record<string, InstrumentedFileCoverage>

export class CoverageFileDecodeError extends Error {
  constructor(
    readonly file: string,
    readonly reason: string,
  ) {
    super(`coverage file ${file} failed to decode: ${reason}`)
    this.name = 'CoverageFileDecodeError'
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

export const parseCoverageFile = (file: string, text: string): RawCoverageMap => {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch (cause) {
    throw new CoverageFileDecodeError(file, cause instanceof Error ? cause.message : String(cause))
  }
  if (!isRecord(parsed)) {
    throw new CoverageFileDecodeError(file, 'expected a JSON object keyed by covered file')
  }
  return parsed as RawCoverageMap
}

export const mergeRawCoverage = (
  target: RawCoverageMap | undefined,
  incoming: RawCoverageMap,
): RawCoverageMap => {
  const merged = createCoverageMap(target ?? {})
  merged.merge(incoming)
  return Object.fromEntries(
    merged.files().map((file) => [file, merged.fileCoverageFor(file).toJSON() as InstrumentedFileCoverage]),
  )
}

export const writeCoverageFile = (directory: string, coverage: RawCoverageMap): string => {
  mkdirSync(directory, { recursive: true })
  const id = randomUUID()
  const final = join(directory, `${process.pid}-${id}.json`)
  const pending = join(directory, `.${process.pid}-${id}.tmp`)
  writeFileSync(pending, JSON.stringify(coverage), { encoding: 'utf8', mode: 0o600 })
  renameSync(pending, final)
  return final
}
