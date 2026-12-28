import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { availableParallelism, tmpdir } from 'node:os'
import { join } from 'node:path'

const bin = join(process.cwd(), 'packages/stryker-js/dist/main.mjs')
const build = spawnSync('pnpm', ['turbo', 'run', 'build', '--output-logs=errors-only'], { stdio: 'inherit' })
if (build.status !== 0) process.exit(build.status ?? 1)

const project = (extra = '') => {
  const root = mkdtempSync(join(tmpdir(), 'probe-'))
  mkdirSync(join(root, 'src'))
  writeFileSync(join(root, 'package.json'), '{ "name": "probe", "type": "module" }\n')
  writeFileSync(join(root, 'src/math.ts'), 'export const add = (left: number, right: number): number => left + right\n')
  writeFileSync(
    join(root, 'stryker.config.mjs'),
    `export default { testRunner: 'command', commandRunner: { command: 'true' }, coverageAnalysis: 'off', mutate: ['src/**/*.ts'], checkers: [], reporters: ['json'], concurrency: 1, incremental: true, ignorePatterns: [], incrementalFile: 'out/incremental.json', progressStreamFile: 'out/stream.jsonl', jsonReporter: { fileName: 'out/report.json' }, ${extra} }\n`,
  )
  return root
}

const run = (label, root, args, nodeArgs = []) => {
  const start = performance.now()
  const result = spawnSync(process.execPath, [...nodeArgs, bin, ...args], { cwd: root, encoding: 'utf8' })
  console.log(`PROBE ${label} ${Math.round(performance.now() - start)}ms exit=${result.status} usr+sys see profile`)
  return result
}

console.log(`PROBE cores ${availableParallelism()} node ${process.version}`)
console.log(`PROBE dist ${readdirSync(join(bin, '..')).length} entries, main ${readFileSync(bin).length} bytes`)
const bare = performance.now()
spawnSync(process.execPath, ['-e', '0'])
console.log(`PROBE bare node ${Math.round(performance.now() - bare)}ms`)

for (let round = 0; round < 3; round += 1) {
  const root = project()
  run(`help r${round}`, root, ['--help', '--json'])
  run(`cold r${round}`, root, ['run', '--json'])
  run(`warm r${round}`, root, ['run', '--json'])
  rmSync(root, { recursive: true, force: true })
}
const refused = project('progressStreamFile: null,')
run('refused config', refused, ['run', '--json'])

const profiled = project()
const profiles = join(profiled, 'prof')
const outcome = run('profiled cold', profiled, ['run', '--json'], ['--cpu-prof', `--cpu-prof-dir=${profiles}`])
for (const line of outcome.stdout.split('\n').slice(0, 60)) console.log(`STREAM ${line.slice(0, 260)}`)
for (const name of readdirSync(profiles)) {
  const profile = JSON.parse(readFileSync(join(profiles, name), 'utf8'))
  const nodes = new Map(profile.nodes.map((node) => [node.id, node]))
  const self = new Map()
  profile.samples.forEach((id, index) => {
    const { functionName, url, lineNumber } = nodes.get(id).callFrame
    const key = `${functionName || '(anonymous)'} ${url.split('/').slice(-3).join('/')}:${lineNumber}`
    self.set(key, (self.get(key) ?? 0) + (profile.timeDeltas[index] ?? 0) / 1000)
  })
  console.log(`PROFILE ${name} wall ${Math.round((profile.endTime - profile.startTime) / 1000)}ms`)
  for (const [key, ms] of [...self].sort((a, b) => b[1] - a[1]).slice(0, 25)) {
    console.log(`PROFILE   ${Math.round(ms)}ms ${key}`)
  }
}
