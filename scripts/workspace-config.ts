import { execFileSync } from 'node:child_process'
import { dirname, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

interface WorkspacePackage {
  readonly name: string
  readonly path: string
}

interface PnpmListedPackage {
  readonly name: string
  readonly path: string
}

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')

const listWorkspacePackages = (): readonly WorkspacePackage[] => {
  const stdout = execFileSync('pnpm', ['list', '--recursive', '--depth', '-1', '--json'], {
    cwd: repositoryRoot,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  const listed = JSON.parse(stdout) as readonly PnpmListedPackage[]
  return listed.flatMap((entry) => {
    const path = relative(repositoryRoot, entry.path).split(sep).join('/')
    return path === '' ? [] : [{ name: entry.name, path }]
  })
}

let cachedPackages: readonly WorkspacePackage[] | undefined

const workspacePackages = (): readonly WorkspacePackage[] => {
  cachedPackages ??= listWorkspacePackages()
  return cachedPackages
}

export const packageDirectoryOf = (packageName: string): string => {
  const found = workspacePackages().find((entry) => entry.name === packageName)
  if (found === undefined) throw new Error(`workspace package missing: ${packageName}`)
  return found.path
}

export const applicationDirectoryOf = (packageName: string): string => packageDirectoryOf(packageName)

export const workspaceRoots = (): readonly string[] =>
  [...new Set(workspacePackages().map((entry) => entry.path.split('/')[0]!))].sort()
