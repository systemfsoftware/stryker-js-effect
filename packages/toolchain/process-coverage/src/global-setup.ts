import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { COVERAGE_DIR_ENV, COVERAGE_PACKAGES_ENV, COVERAGE_ROOTS_ENV } from './env.js'

export interface CoverageGlobalSetupOptions {
  readonly rootDirectory?: string
}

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

export const setupCoverageDirectory = (options: CoverageGlobalSetupOptions = {}): () => void => {
  const parent = options.rootDirectory ?? tmpdir()
  mkdirSync(parent, { recursive: true })
  const directory = mkdtempSync(join(parent, 'stryker-coverage-'))
  process.env[COVERAGE_DIR_ENV] = directory
  if (process.env[COVERAGE_ROOTS_ENV] === undefined) {
    process.env[COVERAGE_ROOTS_ENV] = JSON.stringify([])
  }
  if (process.env[COVERAGE_PACKAGES_ENV] === undefined) {
    process.env[COVERAGE_PACKAGES_ENV] = JSON.stringify([])
  }
  return () => {
    delete process.env[COVERAGE_DIR_ENV]
    delete process.env[COVERAGE_ROOTS_ENV]
    delete process.env[COVERAGE_PACKAGES_ENV]
    rmSync(directory, { recursive: true, force: true })
  }
}

export default async function setup(): Promise<() => void> {
  return setupCoverageDirectory()
}

export const configuredRoots = (): ReadonlyArray<string> => parseStringArray(process.env[COVERAGE_ROOTS_ENV])
