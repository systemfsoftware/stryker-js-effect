import { readdirSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'

import { COVERAGE_GLOBAL_KEY, mergeRawCoverage, parseCoverageFile, type RawCoverageMap } from './coverage-files.js'

const readDirectoryCoverage = (directory: string): ReadonlyArray<readonly [string, RawCoverageMap]> => {
  const names = readdirSync(directory)
    .filter((name: string) => name.endsWith('.json') && !name.startsWith('.'))
    .sort()
  return names.map((name) => {
    const file = join(directory, name)
    const text = readFileSync(file, 'utf8')
    return [file, parseCoverageFile(name, text)] as const
  })
}

export const mergeCoverageDirectory = (directory: string | undefined): void => {
  if (directory === undefined || directory === '') {
    return
  }
  const globalRecord = globalThis as Record<string, unknown>
  let merged = globalRecord[COVERAGE_GLOBAL_KEY] as RawCoverageMap | undefined
  for (const [file, coverage] of readDirectoryCoverage(directory)) {
    merged = mergeRawCoverage(merged, coverage)
    rmSync(file, { force: true })
  }
  if (merged !== undefined) {
    globalRecord[COVERAGE_GLOBAL_KEY] = merged
  }
}
