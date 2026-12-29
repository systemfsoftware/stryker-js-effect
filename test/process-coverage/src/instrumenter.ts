import { existsSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, isAbsolute, join, resolve } from 'node:path'

import {
  createInstrumenter,
  type InputSourceMap,
  type Instrumenter,
  type InstrumenterOptions,
} from '@vitest/istanbul-lib-instrument'

import { COVERAGE_GLOBAL_KEY } from './env.js'

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

const SOURCE_MAPPING_URL_COMMENT = /(?:\/\/[@#]\s*sourceMappingURL=|\/\*[@#]\s*sourceMappingURL=)/

export const hasSourceMappingUrl = (source: string): boolean => SOURCE_MAPPING_URL_COMMENT.test(source)

export const coverageInstrumenterOptions = (coverageVariable: string): Partial<InstrumenterOptions> => ({
  produceSourceMap: true,
  autoWrap: false,
  esModules: true,
  compact: false,
  coverageVariable,
  coverageGlobalScope: 'globalThis',
  coverageGlobalScopeFunc: false,
  ignoreLines: true,
})

export const createCoverageInstrumenter = (coverageVariable: string): Instrumenter =>
  createInstrumenter(coverageInstrumenterOptions(coverageVariable))

const instrumenterVersion = (): string => {
  const entry = createRequire(import.meta.url).resolve('@vitest/istanbul-lib-instrument')
  let directory = dirname(entry)
  for (;;) {
    const manifestPath = join(directory, 'package.json')
    if (existsSync(manifestPath)) {
      const parsed: unknown = JSON.parse(readFileSync(manifestPath, 'utf8'))
      if (isRecord(parsed) && typeof parsed['version'] === 'string') {
        return parsed['version']
      }
      throw new Error(`coverage instrumentation: invalid instrumenter manifest ${manifestPath}`)
    }
    const parent = dirname(directory)
    if (parent === directory) {
      break
    }
    directory = parent
  }
  throw new Error('coverage instrumentation: could not find the instrumenter package manifest')
}

export const coverageInstrumentationKey = JSON.stringify({
  instrumenterVersion: instrumenterVersion(),
  options: coverageInstrumenterOptions(COVERAGE_GLOBAL_KEY),
})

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
  workspaceDir: string,
): InputSourceMap => ({
  ...map,
  sources: map.sources.map((source) => source === null ? '' : rewriteSource(source, workspaceDir, outputFile)),
  ...(map.sourcesContent === undefined ? {} : { sourcesContent: map.sourcesContent }),
})

const readSourceMap = (file: string): InputSourceMap => {
  const mapFile = `${file}.map`
  if (!existsSync(mapFile)) {
    throw new Error(
      `coverage instrumentation: missing source map ${mapFile}; build product bundles with sourcemap enabled`,
    )
  }
  const parsed: unknown = JSON.parse(readFileSync(mapFile, 'utf8'))
  if (!isRecord(parsed) || !Array.isArray(parsed['sources']) || typeof parsed['mappings'] !== 'string') {
    throw new Error(`coverage instrumentation: invalid source map ${mapFile}`)
  }
  return parsed as unknown as InputSourceMap
}

const withoutSourcesContent = (map: InputSourceMap): InputSourceMap => {
  const { sourcesContent: _sourcesContent, ...rest } = map
  return rest
}

export const instrumentBundleFile = (
  file: string,
  workspaceDir: string,
  instrumenter: Instrumenter,
): boolean => {
  const source = readFileSync(file, 'utf8')
  if (!hasSourceMappingUrl(source)) {
    return false
  }
  const map = withoutSourcesContent(rewriteSourceMap(readSourceMap(file), file, workspaceDir))
  const instrumented = instrumenter.instrumentSync(source, file, map)
  const mode = statSync(file).mode & 0o777
  const temporary = `${file}.instrument-${process.pid}.tmp`
  writeFileSync(temporary, instrumented, { encoding: 'utf8', mode })
  renameSync(temporary, file)
  return true
}
