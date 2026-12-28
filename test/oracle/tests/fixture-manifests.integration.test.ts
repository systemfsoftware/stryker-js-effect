import { NodeFileSystem, NodePath } from '@effect/platform-node'
import { Gherkin, Given, it, makeFeature, Then, When } from '@systemfsoftware/effect-gherkin-spec'
import {
  isSampleAppDirectory,
  parseFixtureManifest,
  parseWorkspaceCatalogs,
  resolvedManifestText,
} from '@systemfsoftware/stryker-oracle'
import * as Effect from 'effect/Effect'
import * as FileSystem from 'effect/FileSystem'
import * as Layer from 'effect/Layer'
import * as Option from 'effect/Option'
import * as Path from 'effect/Path'
import * as Result from 'effect/Result'

const Feature = makeFeature({ it })

const PORTS = Layer.mergeAll(NodeFileSystem.layer, NodePath.layer)

const RESOURCES_URL = new URL('../../fixtures', import.meta.url)

const WORKSPACE_URL = new URL('../../../pnpm-workspace.yaml', import.meta.url)

const MANIFEST_FILE = 'package.json'

const manifestsUnder = (
  root: string,
  relativeDirectory: string,
): Effect.Effect<ReadonlyArray<string>, never, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const entries = yield* Effect.orDie(fs.readDirectory(path.join(root, relativeDirectory)))
    const batches = yield* Effect.forEach(
      entries,
      (entry): Effect.Effect<ReadonlyArray<string>, never, FileSystem.FileSystem | Path.Path> =>
        Effect.gen(function*() {
          if (entry === 'node_modules') {
            return []
          }
          const relativePath = path.join(relativeDirectory, entry)
          const absolutePath = path.join(root, relativePath)
          const info = yield* Effect.option(fs.stat(absolutePath))
          if (Option.exists(info, (stat) => stat.type === 'Directory')) {
            return yield* manifestsUnder(root, relativePath)
          }
          return entry === MANIFEST_FILE ? [relativePath] : []
        }),
    )
    return batches.flat()
  })

const resolveEveryFixtureManifest = Effect.gen(function*() {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const resources = yield* path.fromFileUrl(RESOURCES_URL)
  const catalogs = parseWorkspaceCatalogs(yield* fs.readFileString(yield* path.fromFileUrl(WORKSPACE_URL)))
  const sampleApps = yield* Effect.forEach(
    yield* fs.readDirectory(resources),
    (entry) => Effect.map(isSampleAppDirectory(path.join(resources, entry)), (isApp) => (isApp ? [entry] : [])),
  )
  const manifests = (yield* Effect.forEach(sampleApps.flat(), (app) => manifestsUnder(resources, app))).flat()
  const outcomes = yield* Effect.forEach(manifests, (manifest) =>
    Effect.map(
      fs.readFile(path.join(resources, manifest)),
      (bytes) => [manifest, resolvedManifestText(manifest, bytes, catalogs)] as const,
    ))
  return {
    manifests: manifests.length,
    refused: outcomes.flatMap(([, outcome]) =>
      Result.match(outcome, { onFailure: (failure) => [failure.message], onSuccess: () => [] })
    ),
  }
})

type FixtureDocument = Readonly<Record<string, string | Readonly<Record<string, string>>>>

const manifestBytesOf = (document: FixtureDocument): Uint8Array => new TextEncoder().encode(JSON.stringify(document))

const readBackOf = (document: FixtureDocument): string =>
  Result.match(parseFixtureManifest('fixture/package.json', manifestBytesOf(document)), {
    onFailure: (failure) => failure.message,
    onSuccess: (manifest) => JSON.stringify(manifest),
  })

Feature('Reading fixture manifests')
  .withLayer(PORTS)
  .live('the committed fixture manifests are read from the repository, offline')
  .body(({ scenario, scenarioOutline }) => {
    scenario(
      'Every committed fixture manifest resolves against the workspace catalogs',
      Gherkin.Do.pipe(
        Given('the fixtures under test/fixtures')(
          'resources',
          () => Effect.succeed(RESOURCES_URL.href),
        ),
        When('each committed package.json is resolved against pnpm-workspace.yaml')(
          'resolved',
          () => resolveEveryFixtureManifest,
        ),
        Then('no manifest is refused')((s, expect) =>
          expect({ read: s.resolved.manifests > 0, refused: s.resolved.refused.join('\n') }).toStrictEqual({
            read: true,
            refused: '',
          })
        ),
      ),
    )

    scenarioOutline(
      'A manifest keeps a key that needs a JSON escape after a manifest with a key ending in a backslash was read',
      [
        { key: 'a lone surrogate', lead: 'nodejs-63785-surrogate', escaped: '\ud800', nested: false },
        { key: 'NUL', lead: 'nodejs-63785-nul', escaped: '\u0000', nested: false },
        { key: 'a tab', lead: 'nodejs-63785-tab', escaped: '\t', nested: false },
        { key: 'a quote', lead: 'nodejs-63785-quote', escaped: '"', nested: false },
        { key: 'a lone surrogate inside dependencies', lead: 'nodejs-63785-nested', escaped: '\ud800', nested: true },
      ],
      ({ key, lead, escaped, nested }) =>
        Gherkin.Do.pipe(
          Given(`a manifest with the key "${lead}" followed by a key ending in a backslash has been read`)(
            'primed',
            () =>
              Effect.succeed(
                readBackOf(nested ? { dependencies: { [lead]: '0', '\\': '0' } } : { [lead]: '0', '\\': '0' }),
              ),
          ),
          Given(`a manifest with the key "${lead}" followed by a key holding ${key}`)(
            'document',
            () =>
              Effect.succeed(
                nested ? { dependencies: { [lead]: '0', [escaped]: '1' } } : { [lead]: '0', [escaped]: '1' },
              ),
          ),
          When('the manifest is read')('read', (s) => Effect.succeed(readBackOf(s.document))),
          Then('it decodes to the document that was written, key for key')((s, expect) =>
            expect(s.read).toStrictEqual(JSON.stringify(s.document))
          ),
        ),
    )
  })
