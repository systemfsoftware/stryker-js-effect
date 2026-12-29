import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { COVERAGE_DIR_ENV } from './env.js'

export interface CoverageGlobalSetupOptions {
  readonly rootDirectory?: string
}

export const setupCoverageDirectory = (options: CoverageGlobalSetupOptions = {}): () => void => {
  const parent = options.rootDirectory ?? tmpdir()
  mkdirSync(parent, { recursive: true })
  const directory = mkdtempSync(join(parent, 'stryker-coverage-'))
  process.env[COVERAGE_DIR_ENV] = directory
  return () => {
    delete process.env[COVERAGE_DIR_ENV]
    rmSync(directory, { recursive: true, force: true })
  }
}

export default async function setup(): Promise<() => void> {
  return setupCoverageDirectory()
}
