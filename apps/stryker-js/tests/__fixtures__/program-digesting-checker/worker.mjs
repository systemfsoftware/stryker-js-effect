import { NodeCrypto, NodeFileSystem, NodePath, NodeSocketServer } from '@effect/platform-node'
import * as NodeRuntime from '@effect/platform-node/NodeRuntime'
import { Plugin, TypeQuery } from '@systemfsoftware/stryker-js-plugin-interface'
import { Worker } from '@systemfsoftware/stryker-js-plugin-runtime'
import * as Config from 'effect/Config'
import * as Digest from 'effect/crypto/Digest'
import * as Effect from 'effect/Effect'
import * as FileSystem from 'effect/FileSystem'
import * as Layer from 'effect/Layer'
import * as Path from 'effect/Path'

const PROGRAM_FILES = ['src/lib/chain.ts', 'src/lib/subject.ts', 'src/types/transitive.d.ts']

const CONFIG_FILE = 'tsconfig.json'

const MUTATED_FILE = 'src/lib/subject.ts'
const REJECTION_REASON = 'rejected by the fixture checker'
const CHAIN_FILE = 'src/lib/chain.ts'
const ACCEPT_ALL_MARKER = 'checker-accepts-all'

const encoder = new TextEncoder()

const relativeToCwd = (path, file) => path.relative(path.resolve('.'), path.resolve(file)).replaceAll('\\', '/')

const configFileChain = (fs, path) =>
  Effect.gen(function*() {
    const files = []
    const seen = new Set()
    const pending = [CONFIG_FILE]
    while (pending.length > 0) {
      const configFile = pending.pop()
      if (seen.has(configFile)) {
        continue
      }
      seen.add(configFile)
      files.push(configFile)
      const config = JSON.parse(yield* fs.readFileString(configFile))
      for (const specifier of [].concat(config.extends ?? [])) {
        pending.push(relativeToCwd(path, specifier))
      }
    }
    return files
  })

const programDigestOf = Effect.gen(function*() {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const digest = yield* Digest.Digest
  const files = [...PROGRAM_FILES, ...(yield* configFileChain(fs, path))].sort()
  const lines = yield* Effect.forEach(
    files,
    (file) => Effect.map(fs.readFileString(file), (content) => `${file}\u0000${content}`),
  )
  return yield* digest.digestHex(Digest.sha256, encoder.encode(lines.join('\n')))
})

const rejects = (mutant) => mutant.fileName === MUTATED_FILE || mutant.fileName.endsWith(`/${MUTATED_FILE}`)

const answersOf = (mutants) =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const acceptsAll = (yield* fs.readFileString(CHAIN_FILE)).includes(ACCEPT_ALL_MARKER)
    return Object.fromEntries(
      mutants.map((mutant) => [
        mutant.id,
        !acceptsAll && rejects(mutant) ? { status: 'compileError', reason: REJECTION_REASON } : { status: 'passed' },
      ]),
    )
  })

const handlers = Plugin.CheckerRpcs.toLayer({
  group: ({ mutants }) => Effect.succeed([mutants.map((mutant) => mutant.id)]),
  digest: () => programDigestOf,
  capabilities: () => Effect.succeed({ typeQuery: [] }),
  typeQuery: ({ version }) =>
    Effect.fail(
      TypeQuery.TypeQueryRefused.make({
        version,
        reason: 'unsupported-version',
        nextAction:
          'This checker declares no type-query versions; send type queries to one whose capabilities list the version.',
      }),
    ),
  check: ({ mutants }) => answersOf(mutants),
})

const platform = Layer.unwrap(
  Effect.gen(function*() {
    const socketPath = yield* Config.String('STRYKER_SOCKET')
    return Layer.mergeAll(
      NodeSocketServer.layer({ path: socketPath }),
      NodeFileSystem.layer,
      NodePath.layer,
      NodeCrypto.layerDigest,
    )
  }),
)

NodeRuntime.runMain(
  Worker.workerServerLayer({ rpcs: Plugin.CheckerRpcs, handlers, schemaServices: Layer.empty }).pipe(
    Layer.provide(platform),
    Layer.launch,
  ),
)
