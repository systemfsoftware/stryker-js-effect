/** @type {import('dependency-cruiser').IConfiguration} */
const { readFileSync } = require('node:fs')
const { join } = require('node:path')

const fallow = JSON.parse(readFileSync(join(__dirname, '.fallowrc.json'), 'utf8'))
const zones = fallow.boundaries.zones
const zone = (name) => {
  const found = zones.find((candidate) => candidate.name === name)
  if (found === undefined || found.patterns === undefined || found.patterns.length === 0) {
    throw new Error(`.fallowrc.json has no patterns for zone ${name}`)
  }
  return found
}
const directoryOf = (pattern) => {
  const withoutGlob = pattern.endsWith('/**') ? pattern.slice(0, -3) : pattern
  const srcAt = withoutGlob.indexOf('/src/')
  return srcAt === -1 ? withoutGlob : withoutGlob.slice(0, srcAt)
}
const directoryOfZone = (name) => directoryOf(zone(name).patterns[0])
const escape = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const applicationDirs = zones.filter((entry) => entry.name.startsWith('app/')).map((entry) =>
  directoryOfZone(entry.name)
)
const librariesDir = directoryOfZone('libraries')
const testsRoot = directoryOfZone('test-integration').split('/')[0]
const workspaceParents = [
  ...new Set([...applicationDirs.map((directory) => directory.split('/')[0]), librariesDir.split('/')[0], testsRoot]),
]
const workspaceRoot = `^(?:${workspaceParents.map(escape).join('|')})/`
const ownPackage = `^(${applicationDirs.map(escape).join('|')}|${
  escape(librariesDir)
}/(?:(?:frameworks|ignorers|toolchain)/)?[^/]+|${escape(testsRoot)}/[^/]+)/`
const parserPackage = '(^|/)node_modules/(?:oxc-parser|oxc-walker)/'
const ignorerKitRoot = `${escape(librariesDir)}/ignorers/kit/src/`

module.exports = {
  forbidden: [
    {
      name: 'package-reaches-no-other-package-internals',
      comment: 'A package imports another package by its name and exports, never by a path into its folder.',
      severity: 'error',
      from: { path: ownPackage },
      to: { path: workspaceRoot, pathNot: '^$1/', dependencyTypes: ['local'] },
    },
    {
      name: 'ignorer-kit-root-reaches-no-parser',
      comment: 'The parser-free root entry of @systemfsoftware/stryker-ignorer-kit never reaches parser packages.',
      severity: 'error',
      from: { path: `^${ignorerKitRoot}`, pathNot: `^${ignorerKitRoot}tester/` },
      to: { path: parserPackage, reachable: true },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    exclude: {
      path: `^(?:(?:${
        workspaceParents.map(escape).join('|')
      })/(?:[^/]+|(?:frameworks|ignorers|toolchain)/[^/]+)/(?:dist|build|coverage)|${escape(testsRoot)}/fixtures)/`,
    },
    tsPreCompilationDeps: 'specify',
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['@systemfsoftware/source', 'import', 'require', 'node', 'default', 'types'],
      mainFields: ['module', 'main', 'types'],
    },
    skipAnalysisNotInRules: true,
    cache: { folder: 'node_modules/.cache/dependency-cruiser', strategy: 'content' },
  },
}
