import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const require = createRequire(import.meta.url)
const packageJsonPath = require.resolve('@systemfsoftware/stryker-test-harness/package.json')

export const harnessPackageDirectory = dirname(packageJsonPath)
export const repositoryRoot = resolve(harnessPackageDirectory, '..', '..')
export const fixturesDirectory = join(repositoryRoot, 'test', 'fixtures')

export const fixtureUrlOf = (fixture: string): URL => pathToFileURL(join(fixturesDirectory, fixture))
