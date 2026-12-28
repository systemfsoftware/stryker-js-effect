import fallowConfig from '../.fallowrc.json' with { type: 'json' }

interface FallowZone {
  readonly name: string
  readonly patterns?: readonly string[]
}

const config = fallowConfig as unknown as {
  readonly boundaries: { readonly zones: readonly FallowZone[] }
}

const zoneOf = (name: string): FallowZone => {
  const zone = config.boundaries.zones.find((candidate) => candidate.name === name)
  if (zone === undefined) throw new Error(`fallow zone missing: ${name}`)
  return zone
}

const directoryOf = (pattern: string): string => {
  const withoutGlob = pattern.endsWith('/**') ? pattern.slice(0, -3) : pattern
  const srcAt = withoutGlob.indexOf('/src/')
  return srcAt === -1 ? withoutGlob : withoutGlob.slice(0, srcAt)
}

const directoryOfZone = (name: string): string => {
  const pattern = zoneOf(name).patterns?.[0]
  if (pattern === undefined) throw new Error(`fallow zone has no patterns: ${name}`)
  return directoryOf(pattern)
}

export const applicationDirectoryOf = (packageName: string): string => {
  const shortName = packageName.startsWith('@systemfsoftware/')
    ? packageName.slice('@systemfsoftware/'.length)
    : packageName
  return directoryOfZone(`app/${shortName}`)
}

export const applicationDirectories = (): readonly string[] =>
  config.boundaries.zones.filter((zone) => zone.name.startsWith('app/')).map((zone) => directoryOfZone(zone.name))

export const librariesDirectory = (): string => directoryOfZone('libraries')

export const workspaceRoots = (): readonly string[] =>
  [
    ...new Set([
      ...applicationDirectories().map((directory) => directory.split('/')[0]!),
      librariesDirectory().split('/')[0]!,
      directoryOfZone('test-integration').split('/')[0]!,
    ]),
  ].sort()
