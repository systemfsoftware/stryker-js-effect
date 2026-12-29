import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

interface CoverageFile {
  readonly s?: Readonly<Record<string, number>>
}

const repoRoot = fileURLToPath(new URL('../../../', import.meta.url)).replace(/[/\\]$/, '')
const reportPath = fileURLToPath(new URL('../coverage/coverage-final.json', import.meta.url))

if (!existsSync(reportPath)) {
  throw new Error(`coverage report is missing at ${reportPath}; run the integration suite first`)
}

const report = JSON.parse(readFileSync(reportPath, 'utf8')) as Readonly<Record<string, CoverageFile>>
const files = Object.keys(report)

if (files.length === 0) {
  throw new Error('coverage report has no source files; the Istanbul provider recorded nothing')
}

const distFiles = files.filter((file) => /(?:^|[/\\])dist[/\\]/.test(file))
if (distFiles.length > 0) {
  throw new Error(`coverage report contains built bundle keys instead of source files:\n${distFiles.join('\n')}`)
}

const relativeToRoot = (file: string): string | undefined => {
  const normalized = file.replace(/\\/g, '/')
  const prefix = `${repoRoot.replace(/\\/g, '/')}/`
  return normalized.startsWith(prefix) ? normalized.slice(prefix.length) : undefined
}

const productSource = /^(?:apps\/[^/]+\/src\/|packages\/.+\/src\/|packages\/stryker-js-vitest-runner\/sandbox\/)/
const nonProductFiles = files.filter((file) => {
  const relative = relativeToRoot(file)
  return relative === undefined || !productSource.test(relative)
})
if (nonProductFiles.length > 0) {
  throw new Error(
    `coverage report contains non-product source keys:\n${
      nonProductFiles.join('\n')
    }\nA file built into a package's dist belongs in the list in this script; anything else must not be instrumented by test/process-coverage.`,
  )
}

const hasHits = (file: string): boolean => Object.values(report[file]?.s ?? {}).some((count) => count > 0)

const cliEntry = files.find((file) => relativeToRoot(file) === 'apps/stryker-js/src/bin/main.ts')
if (cliEntry === undefined || !hasHits(cliEntry)) {
  throw new Error(
    'coverage report has no child-process hits for the CLI entry (apps/stryker-js/src/bin/main.ts)',
  )
}

const workerSource = files.find(
  (file) =>
    /^packages\/stryker-js-(?:vitest-runner|typescript-checker|html-reporter)\/src\//.test(
      relativeToRoot(file) ?? '',
    ) &&
    hasHits(file),
)
if (workerSource === undefined) {
  throw new Error('coverage report has no child-process hits for a worker package under packages/stryker-js-*/src/')
}
