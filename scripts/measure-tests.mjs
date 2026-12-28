import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'

const root = process.cwd()
const seconds = (ms) => Math.round(ms / 100) / 10

const packagesUnder = (dir, depth) =>
  !existsSync(dir) || depth < 0
    ? []
    : readdirSync(dir, { withFileTypes: true })
      .filter((entry) =>
        entry.isDirectory() && !['node_modules', 'dist', 'fixtures', 'testResources'].includes(entry.name)
      )
      .flatMap((entry) => {
        const child = join(dir, entry.name)
        return existsSync(join(child, 'package.json')) ? [child] : packagesUnder(child, depth - 1)
      })

const suites = ['apps', 'packages', 'test']
  .flatMap((dir) => packagesUnder(join(root, dir), 2))
  .filter((dir) => /vitest run/.test(JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')).scripts?.test ?? ''))

const build = spawnSync('pnpm', ['turbo', 'run', 'build', 'api:check'], { stdio: 'inherit' })
if (build.status !== 0) process.exit(build.status ?? 1)

const files = []
const packages = []
for (const dir of suites) {
  const name = relative(root, dir)
  const output = join(tmpdir(), `${name.replaceAll('/', '-')}.json`)
  const start = Date.now()
  const run = spawnSync('pnpm', ['exec', 'vitest', 'run', '--reporter=json', `--outputFile=${output}`], {
    cwd: dir,
    encoding: 'utf8',
    maxBuffer: 1 << 28,
    timeout: 25 * 60_000,
  })
  const wall = seconds(Date.now() - start)
  const report = existsSync(output) ? JSON.parse(readFileSync(output, 'utf8')) : undefined
  if (report === undefined) console.log(`NO REPORT ${name}\n${`${run.stdout}${run.stderr}`.slice(-3000)}`)
  const results = report?.testResults ?? []
  packages.push({
    name,
    wall,
    files: results.length,
    cases: report?.numTotalTests ?? 0,
    failed: report?.numFailedTests ?? -1,
    exit: run.status,
  })
  console.log(`PACKAGE ${JSON.stringify(packages.at(-1))}`)
  for (const result of results) {
    const cases = result.assertionResults
    files.push({
      file: relative(root, result.name),
      s: seconds(result.endTime - result.startTime),
      n: cases.length,
      status: result.status,
      top: cases.map((c) => [seconds(c.duration ?? 0), c.fullName.slice(0, 160)]).sort((a, b) => b[0] - a[0]).slice(
        0,
        8,
      ),
    })
    if (result.status !== 'passed') {
      const why = result.message || cases.flatMap((c) => c.failureMessages).join('\n')
      console.log(`FAILED ${relative(root, result.name)} ${why.slice(0, 600)}`)
    }
  }
}
files.sort((a, b) => b.s - a.s)
for (const file of files) console.log(`FILE ${JSON.stringify(file)}`)
console.log(`MEASURE ${
  JSON.stringify({
    test_wall_seconds: Math.round(packages.reduce((sum, p) => sum + p.wall, 0)),
    suite_passed: packages.every((p) => p.exit === 0) ? 1 : 0,
    files: files.length,
    cases: packages.reduce((sum, p) => sum + p.cases, 0),
  })
}`)
