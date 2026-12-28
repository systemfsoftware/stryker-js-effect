export {
  COVERAGE_GLOBAL_KEY,
  CoverageFileDecodeError,
  type InstrumentedFileCoverage,
  mergeRawCoverage,
  parseCoverageFile,
  type RawCoverageMap,
  writeCoverageFile,
} from './coverage-files.js'
export { COVERAGE_DIR_ENV, COVERAGE_PACKAGES_ENV, COVERAGE_ROOTS_ENV } from './env.js'
export { configuredRoots, type CoverageGlobalSetupOptions, setupCoverageDirectory } from './global-setup.js'
export type { LoaderOptions, PackageRoot } from './loader.js'
export { mergeCoverageDirectory } from './merge.js'
