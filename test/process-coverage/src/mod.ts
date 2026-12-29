export {
  COVERAGE_GLOBAL_KEY,
  CoverageFileDecodeError,
  type InstrumentedFileCoverage,
  mergeRawCoverage,
  parseCoverageFile,
  type RawCoverageMap,
  writeCoverageFile,
} from './coverage-files.js'
export { COVERAGE_DIR_ENV } from './env.js'
export { type CoverageGlobalSetupOptions, setupCoverageDirectory } from './global-setup.js'
export { instrumentProduct, type InstrumentProductOptions, type ProductPackage } from './instrument-product.js'
export { coverageInstrumentationKey } from './instrumenter.js'
export { mergeCoverageDirectory } from './merge.js'
