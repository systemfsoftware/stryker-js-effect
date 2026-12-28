import { existsSync, readFileSync } from 'node:fs'
import { dirname, isAbsolute, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

import { createInstrumenter } from '@vitest/istanbul-lib-instrument'
import type { InputSourceMap } from '@vitest/istanbul-lib-instrument'

import { COVERAGE_GLOBAL_KEY } from './coverage-files.js'

export interface PackageRoot {
  readonly name: string
  readonly dir: string
}

export interface LoaderOptions {
  readonly roots: ReadonlyArray<string>
  readonly packages: ReadonlyArray<PackageRoot>
  readonly coverageVariable: string
}

const DEFAULT_OPTIONS: LoaderOptions = {
  roots: [],
  packages: [],
  coverageVariable: COVERAGE_GLOBAL_KEY,
}

let options: LoaderOptions = DEFAULT_OPTIONS

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const parseRoots = (value: unknown): ReadonlyArray<string> =>
  Array.isArray(value) && value.every((item) => typeof item === 'string') ? value : []

const parsePackages = (value: unknown): ReadonlyArray<PackageRoot> =>
  Array.isArray(value)
    ? value.flatMap((item) =>
      isRecord(item) && typeof item['name'] === 'string' && typeof item['dir'] === 'string'
        ? [{ name: item['name'], dir: item['dir'] }]
        : []
    )
    : []

export const initialize = (data: unknown): void => {
  if (!isRecord(data)) {
    return
  }
  options = {
    roots: parseRoots(data['roots']),
    packages: parsePackages(data['packages']),
    coverageVariable: typeof data['coverageVariable'] === 'string'
      ? data['coverageVariable']
      : COVERAGE_GLOBAL_KEY,
  }
}

const isJavaScriptPath = (file: string): boolean => {
  const last = file.slice(file.lastIndexOf('/') + 1)
  return (last.endsWith('.mjs') || last.endsWith('.js')) && !last.endsWith('.map')
}

const packageNameFromPath = (file: string): string | undefined => {
  const marker = `${sep}node_modules${sep}`
  const index = file.lastIndexOf(marker)
  if (index === -1) {
    return undefined
  }
  const rest = file.slice(index + marker.length)
  const parts = rest.split(sep)
  const first = parts[0]
  if (first === undefined) {
    return undefined
  }
  if (first.startsWith('@')) {
    const second = parts[1]
    return second === undefined ? undefined : `${first}/${second}`
  }
  return first
}

const isInstrumentable = (file: string): boolean => {
  if (!isJavaScriptPath(file)) {
    return false
  }
  const inDist = file.includes(`${sep}dist${sep}`) || file.includes('/dist/')
  if (!inDist) {
    return false
  }
  const underRoot = options.roots.some((root) => {
    const normalized = root.endsWith(sep) ? root.slice(0, -1) : root
    return file.startsWith(`${normalized}${sep}`)
  })
  if (underRoot) {
    return true
  }
  const packageName = packageNameFromPath(file)
  return packageName !== undefined && options.packages.some((entry) => entry.name === packageName)
}

const workspaceDirectoryOf = (file: string): string | undefined => {
  const name = packageNameFromPath(file)
  if (name !== undefined) {
    const match = options.packages.find((entry) => entry.name === name)
    if (match !== undefined) {
      return match.dir
    }
  }
  return options.packages
    .filter((entry) => {
      const normalized = entry.dir.endsWith(sep) ? entry.dir.slice(0, -1) : entry.dir
      return file.startsWith(`${normalized}${sep}`)
    })
    .sort((left, right) => right.dir.length - left.dir.length)[0]?.dir
}

const rewriteSource = (source: string, workspaceDir: string, outputFile: string): string => {
  if (isAbsolute(source)) {
    return source
  }
  const candidates = [
    resolve(workspaceDir, 'dist', source),
    resolve(workspaceDir, source),
    resolve(dirname(outputFile), source),
  ]
  return candidates.find((candidate) => existsSync(candidate)) ?? candidates[0] ?? source
}

export const rewriteSourceMap = (
  map: InputSourceMap,
  outputFile: string,
): InputSourceMap => {
  const workspaceDir = workspaceDirectoryOf(outputFile)
  if (workspaceDir === undefined) {
    return map
  }
  return {
    ...map,
    sources: map.sources.map((source) => source === null ? '' : rewriteSource(source, workspaceDir, outputFile)),
    ...(map.sourcesContent === undefined ? {} : { sourcesContent: map.sourcesContent }),
  }
}

const SOURCE_MAPPING_URL_COMMENT = /(?:\/\/[@#]\s*sourceMappingURL=|\/\*[@#]\s*sourceMappingURL=)/

const hasSourceMappingUrl = (source: string): boolean => SOURCE_MAPPING_URL_COMMENT.test(source)

const readSourceMap = (file: string): InputSourceMap => {
  const mapFile = `${file}.map`
  if (!existsSync(mapFile)) {
    throw new Error(`coverage loader: missing source map ${mapFile}; build product bundles with sourcemap enabled`)
  }
  const parsed: unknown = JSON.parse(readFileSync(mapFile, 'utf8'))
  if (!isRecord(parsed) || !Array.isArray(parsed['sources']) || typeof parsed['mappings'] !== 'string') {
    throw new Error(`coverage loader: invalid source map ${mapFile}`)
  }
  return parsed as unknown as InputSourceMap
}

const withoutSourcesContent = (map: InputSourceMap): InputSourceMap => {
  const { sourcesContent: _sourcesContent, ...rest } = map
  return rest
}

export const load = async (
  url: string,
  context: unknown,
  nextLoad: (url: string, context: unknown) => Promise<{
    readonly format?: string | null
    readonly source?: string | Uint8Array | ArrayBufferView | null
    readonly shortCircuit?: boolean
  }>,
): Promise<{
  readonly format?: string | null
  readonly source?: string | Uint8Array | ArrayBufferView | null
  readonly shortCircuit?: boolean
}> => {
  const loaded = await nextLoad(url, context)
  if (!url.startsWith('file:')) {
    return loaded
  }
  const file = fileURLToPath(url)
  if (!isInstrumentable(file)) {
    return loaded
  }
  const source = typeof loaded.source === 'string'
    ? loaded.source
    : loaded.source == null
    ? undefined
    : Buffer.from(loaded.source as Uint8Array).toString('utf8')
  if (source === undefined) {
    return loaded
  }
  if (!hasSourceMappingUrl(source)) {
    return loaded
  }
  const readMap = readSourceMap(file)
  const map = withoutSourcesContent(rewriteSourceMap(readMap, file))
  const instrumenter = createInstrumenter({
    produceSourceMap: true,
    autoWrap: false,
    esModules: true,
    compact: false,
    coverageVariable: options.coverageVariable,
    coverageGlobalScope: 'globalThis',
    coverageGlobalScopeFunc: false,
    ignoreLines: true,
  })
  const instrumented = instrumenter.instrumentSync(source, file, map)
  return {
    ...loaded,
    source: instrumented,
    shortCircuit: true,
  }
}
