/** @type {import('dependency-cruiser').IConfiguration} */
const applicationRoot = 'apps'
const packagesRoot = 'packages'
const testsRoot = 'test'
const workspaceParents = [applicationRoot, packagesRoot, testsRoot]
const escape = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const workspaceRoot = `^(?:${workspaceParents.map(escape).join('|')})/`
const ownPackage = `^(${escape(applicationRoot)}/[^/]+|${
  escape(packagesRoot)
}/(?:(?:frameworks|ignorers|toolchain)/)?[^/]+|${escape(testsRoot)}/[^/]+)/`
const parserPackage = '(^|/)node_modules/(?:oxc-parser|oxc-walker)/'
const ignorerKitRoot = `${escape(packagesRoot)}/ignorers/kit/src/`
const productionSource = `^(?:${escape(applicationRoot)}/[^/]+|${
  escape(packagesRoot)
}/(?:[^/]+|(?:frameworks|ignorers|toolchain)/[^/]+))/src/`
const notProductionTest = '(?:^|/)(?:__tests__|tests?|__fixtures__)/|\\.(?:test|spec)\\.[cm]?[jt]sx?$'

module.exports = {
  forbidden: [
    {
      name: 'no-dev-dependency-in-production-code',
      comment:
        'Production source imports only dependencies, never devDependencies. Packages that inline their runtime closure from devDependencies are exempt.',
      severity: 'error',
      from: {
        path: productionSource,
        pathNot: [
          notProductionTest,
          `^${escape(applicationRoot)}/stryker-js/`,
          `^${escape(packagesRoot)}/(?:stryker-js-vitest-runner|stryker-js-typescript-checker)/`,
        ],
      },
      to: {
        dependencyTypes: ['npm-dev'],
        dependencyTypesNot: ['npm-peer', 'type-only', 'pre-compilation-only'],
        pathNot: [
          'node_modules/vitest/',
          'node_modules/@systemfsoftware/vitest/',
          '/\\.pnpm/vitest@',
          '/\\.pnpm/@systemfsoftware\\+vitest@',
        ],
      },
    },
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
