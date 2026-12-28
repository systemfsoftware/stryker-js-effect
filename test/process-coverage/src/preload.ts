import { register } from 'node:module'

import { COVERAGE_GLOBAL_KEY, type RawCoverageMap, writeCoverageFile } from './coverage-files.js'
import { COVERAGE_DIR_ENV, COVERAGE_PACKAGES_ENV, COVERAGE_ROOTS_ENV } from './env.js'
import type { LoaderOptions, PackageRoot } from './loader.js'

export { COVERAGE_DIR_ENV, COVERAGE_PACKAGES_ENV, COVERAGE_ROOTS_ENV } from './env.js'

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const parseStringArray = (value: string | undefined): ReadonlyArray<string> => {
  if (value === undefined || value.trim() === '') {
    return []
  }
  try {
    const parsed: unknown = JSON.parse(value)
    return Array.isArray(parsed) && parsed.every((item) => typeof item === 'string') ? parsed : []
  } catch {
    return []
  }
}

const parsePackages = (value: string | undefined): ReadonlyArray<PackageRoot> => {
  if (value === undefined || value.trim() === '') {
    return []
  }
  try {
    const parsed: unknown = JSON.parse(value)
    if (!Array.isArray(parsed)) {
      return []
    }
    return parsed.flatMap((item) =>
      isRecord(item) && typeof item['name'] === 'string' && typeof item['dir'] === 'string'
        ? [{ name: item['name'], dir: item['dir'] }]
        : []
    )
  } catch {
    return []
  }
}

const coverageOf = (): RawCoverageMap | undefined => {
  const value = (globalThis as Record<string, unknown>)[COVERAGE_GLOBAL_KEY]
  return isRecord(value) ? (value as RawCoverageMap) : undefined
}

const directory = process.env[COVERAGE_DIR_ENV]
if (directory !== undefined && directory !== '') {
  const options: LoaderOptions = {
    roots: parseStringArray(process.env[COVERAGE_ROOTS_ENV]),
    packages: parsePackages(process.env[COVERAGE_PACKAGES_ENV]),
    coverageVariable: COVERAGE_GLOBAL_KEY,
  }
  register(new URL('./loader.mjs', import.meta.url), import.meta.url, { data: options })
  process.on('exit', () => {
    const coverage = coverageOf()
    if (coverage !== undefined && Object.keys(coverage).length > 0) {
      try {
        writeCoverageFile(directory, coverage)
      } catch (cause) {
        process.stderr.write(`stryker-process-coverage: failed to write coverage: ${String(cause)}\n`)
      }
    }
  })
}
