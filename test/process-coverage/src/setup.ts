import { afterAll } from 'vitest'

import { COVERAGE_DIR_ENV } from './env.js'
import { mergeCoverageDirectory } from './merge.js'

afterAll(() => {
  mergeCoverageDirectory(process.env[COVERAGE_DIR_ENV])
})
