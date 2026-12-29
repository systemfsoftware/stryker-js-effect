import { COVERAGE_GLOBAL_KEY, type RawCoverageMap, writeCoverageFile } from './coverage-files.js'
import { COVERAGE_DIR_ENV } from './env.js'

export { COVERAGE_DIR_ENV } from './env.js'

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const coverageOf = (): RawCoverageMap | undefined => {
  const value = (globalThis as Record<string, unknown>)[COVERAGE_GLOBAL_KEY]
  return isRecord(value) ? (value as RawCoverageMap) : undefined
}

const directory = process.env[COVERAGE_DIR_ENV]
if (directory !== undefined && directory !== '') {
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
