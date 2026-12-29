import * as NodeChildProcessSpawner from '@effect/platform-node-shared/NodeChildProcessSpawner'
import * as NodeFileSystem from '@effect/platform-node-shared/NodeFileSystem'
import * as NodePath from '@effect/platform-node-shared/NodePath'
import { layer } from '@systemfsoftware/vitest'
import * as Effect from 'effect/Effect'
import * as FileSystem from 'effect/FileSystem'
import * as Layer from 'effect/Layer'
import * as Path from 'effect/Path'
import * as ChildProcess from 'effect/process/ChildProcess'
import * as ChildProcessSpawner from 'effect/process/ChildProcessSpawner'
import * as Result from 'effect/Result'
import type { Json } from 'effect/Schema'
import * as Stream from 'effect/Stream'

import {
  type ChangeIntent,
  type ChangesetFile,
  decodePackageVersion,
  decodeShippedManifest,
  decodeWorkspaceGlobs,
  pendingIntentsOf,
} from './__fixtures__/changeset-intents.fixture.js'
import { decodeJsonDocument } from './__fixtures__/contract-compat.fixture.js'
import {
  type ContractDocument,
  type ContractLawInput,
  type ContractVersionFailure,
  evaluateContractLaw,
  mainBaselineUnavailableOf,
  type PackageContracts,
  type ReleasedBaselineUnavailable,
  renderFailure,
  type VersionCommitEvidence,
  versionCommitOf,
  type VersionCommitParent,
} from './__fixtures__/contract-law.fixture.js'

const fsPathLayer = Layer.mergeAll(NodeFileSystem.layer, NodePath.layer)
const platformLayer = Layer.mergeAll(fsPathLayer, NodeChildProcessSpawner.layer.pipe(Layer.provide(fsPathLayer)))

const CLI_CONTRACT = '@systemfsoftware/stryker-js-cli-contract'
const CLI_CONTRACT_DIRECTORY = 'packages/stryker-js-cli-contract'
const PLUGIN_INTERFACE = '@systemfsoftware/stryker-js-plugin-interface'
const PLUGIN_INTERFACE_DIRECTORY = 'packages/stryker-js-plugin-interface'

const CONTRACT_DIRECTORY = 'contract'
const CHANGESET_DIRECTORY = '.changeset'
const CHANGESET_LEDGER = 'ledger.yaml'
const CHANGESET_README = 'README.md'
const JSON_EXTENSION = '.json'
const MARKDOWN_EXTENSION = '.md'
const MANIFEST_FILE = 'package.json'
const WORKSPACE_MANIFEST = 'pnpm-workspace.yaml'
const DIRECTORY_GLOB = '/*'
const MAIN_REF = 'origin/main'
const STREAM_DOCUMENT = 'stream.schema.json'
const REPORT_DOCUMENT = 'report.schema.json'
const STOCK_CATALOG_DOCUMENT = 'stock-catalog.json'
const SPAN_TAXONOMY_DOCUMENT = 'span-taxonomy.json'

type PackageRef = {
  readonly name: string
  readonly directory: string
}

const PACKAGES: readonly PackageRef[] = [
  { name: CLI_CONTRACT, directory: CLI_CONTRACT_DIRECTORY },
  { name: PLUGIN_INTERFACE, directory: PLUGIN_INTERFACE_DIRECTORY },
]

const decodedDocumentOf = (name: string, location: string, text: string) => {
  const decoded = decodeJsonDocument(text)
  return Result.isFailure(decoded)
    ? Effect.die(new Error(`cannot decode the contract document at ${location}: ${decoded.failure.message}`))
    : Effect.succeed<ContractDocument>({ name, document: decoded.success })
}

const isJsonDocument = (name: string): boolean => name.endsWith(JSON_EXTENSION)

const readJsonDocuments = (directory: string) =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const names = (yield* fs.readDirectory(directory)).filter(isJsonDocument).sort()
    return yield* Effect.forEach(names, (name) => {
      const file = path.join(directory, name)
      return Effect.flatMap(fs.readFileString(file), (text) => decodedDocumentOf(name, file, text))
    })
  })

const versionFrom = (location: string, text: string) =>
  Effect.gen(function*() {
    const decoded = decodePackageVersion(text)
    if (Result.isFailure(decoded)) {
      return yield* Effect.die(new Error(`cannot read a version from ${location}: ${decoded.failure.message}`))
    }
    return decoded.success
  })

const readVersion = (manifestPath: string) =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    return yield* versionFrom(manifestPath, yield* fs.readFileString(manifestPath))
  })

const runGit = (cwd: string, args: readonly string[]) =>
  Effect.scoped(Effect.gen(function*() {
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
    const handle = yield* ChildProcess.make('git', args, {
      cwd,
      stdin: 'ignore',
      stdout: 'pipe',
      stderr: 'pipe',
    }).pipe(Effect.provideService(ChildProcessSpawner.ChildProcessSpawner, spawner))
    const [stdout, stderr] = yield* Effect.all([
      handle.stdout.pipe(Stream.decodeText, Stream.mkString),
      handle.stderr.pipe(Stream.decodeText, Stream.mkString),
    ], { concurrency: 2 })
    return { stdout, stderr: stderr.trim(), exitCode: Number(yield* handle.exitCode) }
  })).pipe(Effect.orDie)

const gitOutput = (cwd: string, args: readonly string[]) =>
  Effect.gen(function*() {
    const ran = yield* runGit(cwd, args)
    if (ran.exitCode !== 0) {
      return yield* Effect.die(new Error(`git ${args.join(' ')} exited ${ran.exitCode}: ${ran.stderr}`))
    }
    return ran.stdout
  })

const readMainBase = (repositoryRoot: string) =>
  Effect.map(runGit(repositoryRoot, ['merge-base', MAIN_REF, 'HEAD']), (ran) =>
    ran.exitCode === 0
      ? Result.succeed(ran.stdout.trim())
      : Result.fail(mainBaselineUnavailableOf({ ref: MAIN_REF, detail: ran.stderr })))

const readVersionAt = (repositoryRoot: string, commit: string, directory: string) =>
  Effect.gen(function*() {
    const manifest = `${commit}:${directory}/${MANIFEST_FILE}`
    return yield* versionFrom(manifest, yield* gitOutput(repositoryRoot, ['show', manifest]))
  })

const OUTSIDE_HISTORY: VersionCommitParent = { status: 'outside-history' }
const NO_MANIFEST: VersionCommitParent = { status: 'no-manifest' }

const readDeclaredVersionAt = (repositoryRoot: string, commit: string, directory: string) =>
  Effect.gen(function*() {
    const held = yield* runGit(repositoryRoot, ['cat-file', '-e', `${commit}:${directory}/${MANIFEST_FILE}`])
    if (held.exitCode !== 0) return undefined
    return yield* readVersionAt(repositoryRoot, commit, directory)
  })

const readVersionCommitParent = (repositoryRoot: string, parent: string | undefined, directory: string) =>
  Effect.gen(function*() {
    if (parent === undefined) {
      const shallow = yield* gitOutput(repositoryRoot, ['rev-parse', '--is-shallow-repository'])
      return shallow.trim() === 'true' ? OUTSIDE_HISTORY : NO_MANIFEST
    }
    const version = yield* readDeclaredVersionAt(repositoryRoot, parent, directory)
    return version === undefined ? NO_MANIFEST : { status: 'declares', version } satisfies VersionCommitParent
  })

const readVersionCommitEvidence = (repositoryRoot: string, mainBase: string, ref: PackageRef, mainVersion: string) =>
  Effect.gen(function*() {
    const manifest = `${ref.directory}/${MANIFEST_FILE}`
    const fields = (yield* gitOutput(repositoryRoot, [
      'log',
      '--first-parent',
      '-1',
      '--format=%H %P',
      `-S"version": "${mainVersion}"`,
      mainBase,
      '--',
      manifest,
    ])).trim().split(' ').filter((field) => field !== '')
    const commit = fields.at(0)
    const evidence: VersionCommitEvidence = {
      package: ref.name,
      manifest,
      mainVersion,
      candidate: commit === undefined
        ? undefined
        : {
          commit,
          declares: yield* readDeclaredVersionAt(repositoryRoot, commit, ref.directory),
          parent: yield* readVersionCommitParent(repositoryRoot, fields.at(1), ref.directory),
        },
    }
    return evidence
  })

const isMissingTree = (repositoryRoot: string, tree: string) =>
  Effect.gen(function*() {
    const args = ['--no-lazy-fetch', 'cat-file', '-e', tree]
    const probed = yield* runGit(repositoryRoot, args)
    if (probed.exitCode === 0) return false
    if (probed.exitCode === 1 && probed.stderr === '') return true
    return yield* Effect.die(new Error(`git ${args.join(' ')} exited ${probed.exitCode}: ${probed.stderr}`))
  })

// GitHub serves a want only for a commit tip, not for a tree hash (`bad revision`), so the missing trees
// come from one refetch of the base commit; the fixture origin allows any want, which hid that.
const prefetchFirstParentTrees = (repositoryRoot: string, mainBase: string) =>
  Effect.gen(function*() {
    const trees = (yield* gitOutput(repositoryRoot, ['log', '--first-parent', '--format=%T', mainBase]))
      .split('\n')
      .filter((tree) => tree !== '')
    const oldest = trees.at(-1)
    if (oldest !== undefined && (yield* isMissingTree(repositoryRoot, oldest))) {
      yield* gitOutput(repositoryRoot, [
        'fetch',
        '--no-tags',
        '--no-write-fetch-head',
        '--filter=blob:none',
        '--refetch',
        'origin',
        mainBase,
      ])
    }
  })

const readMainBaseWithTrees = (repositoryRoot: string) =>
  Effect.gen(function*() {
    const mainBase = yield* readMainBase(repositoryRoot)
    if (Result.isSuccess(mainBase)) yield* prefetchFirstParentTrees(repositoryRoot, mainBase.success)
    return mainBase
  })

const readJsonDocumentsAt = (repositoryRoot: string, commit: string, directory: string) =>
  Effect.gen(function*() {
    const contract = `${commit}:${directory}/${CONTRACT_DIRECTORY}`
    const names = (yield* gitOutput(repositoryRoot, ['ls-tree', '--name-only', contract]))
      .split('\n')
      .filter(isJsonDocument)
      .sort()
    return yield* Effect.forEach(names, (name) => {
      const location = `${contract}/${name}`
      return Effect.flatMap(
        gitOutput(repositoryRoot, ['show', location]),
        (text) => decodedDocumentOf(name, location, text),
      )
    })
  })

const readPendingIntents = (changesetDirectory: string) =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const names = (yield* fs.readDirectory(changesetDirectory))
      .filter((name) => name.endsWith(MARKDOWN_EXTENSION) && name !== CHANGESET_README)
      .sort()
    const files: ChangesetFile[] = []
    for (const name of names) {
      files.push({ name, markdown: yield* fs.readFileString(path.join(changesetDirectory, name)) })
    }
    const intents = pendingIntentsOf({
      files,
      ledgerYamlText: yield* fs.readFileString(path.join(changesetDirectory, CHANGESET_LEDGER)),
    })
    if (Result.isFailure(intents)) {
      return yield* Effect.die(new Error(`cannot read the pending changesets: ${intents.failure}`))
    }
    return intents.success
  })

const repositoryRootOf = () =>
  Effect.flatMap(Path.Path, (path) => path.fromFileUrl(new URL('../../../', import.meta.url)))

const readWorkspace = (repositoryRoot: string) =>
  Effect.gen(function*() {
    const path = yield* Path.Path
    const mainBase = yield* readMainBaseWithTrees(repositoryRoot)
    if (Result.isFailure(mainBase)) return Result.fail<readonly ContractVersionFailure[]>([mainBase.failure])
    const packages: PackageContracts[] = []
    const refusals: ContractVersionFailure[] = []
    for (const ref of PACKAGES) {
      const packageDirectory = path.join(repositoryRoot, ref.directory)
      const mainVersion = yield* readVersionAt(repositoryRoot, mainBase.success, ref.directory)
      const versionCommit = versionCommitOf(
        yield* readVersionCommitEvidence(repositoryRoot, mainBase.success, ref, mainVersion),
      )
      if (Result.isFailure(versionCommit)) {
        refusals.push(versionCommit.failure)
        continue
      }
      packages.push({
        name: ref.name,
        directory: ref.directory,
        mainVersion,
        committedVersion: yield* readVersion(path.join(packageDirectory, MANIFEST_FILE)),
        releasedDocuments: yield* readJsonDocumentsAt(repositoryRoot, versionCommit.success, ref.directory),
        committedDocuments: yield* readJsonDocuments(path.join(packageDirectory, CONTRACT_DIRECTORY)),
      })
    }
    if (refusals.length > 0) return Result.fail<readonly ContractVersionFailure[]>(refusals)
    const pendingIntents = yield* readPendingIntents(path.join(repositoryRoot, CHANGESET_DIRECTORY))
    return Result.succeed<ContractLawInput>({ packages, pendingIntents })
  })

const readContractShippingPackages = (repositoryRoot: string) =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const globs = decodeWorkspaceGlobs(yield* fs.readFileString(path.join(repositoryRoot, WORKSPACE_MANIFEST)))
    if (Result.isFailure(globs)) {
      return yield* Effect.die(new Error(`cannot read the workspace package globs: ${globs.failure.message}`))
    }
    const shipping: string[] = []
    for (const glob of globs.success) {
      if (!glob.endsWith(DIRECTORY_GLOB)) {
        return yield* Effect.die(new Error(`the workspace glob ${glob} is not a <directory>/* glob the law can expand`))
      }
      const parent = path.join(repositoryRoot, glob.slice(0, -DIRECTORY_GLOB.length))
      for (const entry of yield* fs.readDirectory(parent)) {
        const packageDirectory = path.join(parent, entry)
        const manifestPath = path.join(packageDirectory, MANIFEST_FILE)
        const isDirectory = (yield* fs.stat(packageDirectory)).type === 'Directory'
        if (isDirectory && (yield* fs.exists(manifestPath))) {
          const manifest = decodeShippedManifest(yield* fs.readFileString(manifestPath))
          if (Result.isFailure(manifest)) {
            return yield* Effect.die(new Error(`cannot read ${manifestPath}: ${manifest.failure.message}`))
          }
          if (manifest.success.files.includes(CONTRACT_DIRECTORY)) shipping.push(manifest.success.name)
        }
      }
    }
    return shipping.sort()
  })

const SCRATCH_PACKAGE = 'packages/scratch'
const COMMITTER = ['-c', 'user.email=law@test', '-c', 'user.name=law', '-c', 'commit.gpgsign=false'] as const

const commitVersion = (root: string, version: string) =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const directory = path.join(root, SCRATCH_PACKAGE)
    yield* fs.makeDirectory(directory, { recursive: true })
    yield* fs.writeFileString(path.join(directory, MANIFEST_FILE), `{ "name": "scratch", "version": "${version}" }\n`)
    yield* gitOutput(root, ['add', '-A'])
    yield* gitOutput(root, [...COMMITTER, 'commit', '-q', '--no-verify', '-m', version])
  }).pipe(Effect.orDie)

const repositoryWithoutMain = () =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const root = yield* fs.realPath(yield* fs.makeTempDirectory())
    yield* gitOutput(root, ['init', '-q', '-b', 'work'])
    yield* commitVersion(root, '1.2.0')
    return root
  }).pipe(Effect.orDie)

const forkedRepository = () =>
  Effect.gen(function*() {
    const root = yield* repositoryWithoutMain()
    yield* commitVersion(root, '2.0.0')
    yield* gitOutput(root, ['checkout', '-q', '-b', 'mainline', 'HEAD~1'])
    yield* commitVersion(root, '1.3.0')
    yield* gitOutput(root, ['update-ref', `refs/remotes/${MAIN_REF}`, 'HEAD'])
    yield* gitOutput(root, ['checkout', '-q', 'work'])
    return root
  })

const SCRATCH_REF: PackageRef = { name: 'scratch', directory: SCRATCH_PACKAGE }

const releasedRepository = (versions: readonly string[]) =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const root = yield* fs.realPath(yield* fs.makeTempDirectory())
    yield* gitOutput(root, ['init', '-q', '-b', 'main'])
    yield* Effect.forEach(versions, (version) => commitVersion(root, version), { discard: true })
    yield* fs.writeFileString(path.join(root, 'NOTES'), 'after the release\n')
    yield* gitOutput(root, ['add', '-A'])
    yield* gitOutput(root, [...COMMITTER, 'commit', '-q', '--no-verify', '-m', 'notes'])
    yield* gitOutput(root, ['update-ref', `refs/remotes/${MAIN_REF}`, 'HEAD'])
    return root
  }).pipe(Effect.orDie)

const shallowCloneOf = (source: string, depth: number) =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const root = yield* fs.realPath(yield* fs.makeTempDirectory())
    yield* gitOutput(root, ['clone', '-q', `--depth=${depth}`, '--branch', 'main', `file://${source}`, '.'])
    return root
  }).pipe(Effect.orDie)

const MANIFEST_EDIT_AFTER_RELEASE = 2

const commitsAfterTheRelease = (root: string, version: string, count: number) =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    yield* Effect.forEach(Array.from({ length: count }, (_, offset) => offset + 1), (index) =>
      Effect.gen(function*() {
        if (index === MANIFEST_EDIT_AFTER_RELEASE) {
          yield* fs.writeFileString(
            path.join(root, SCRATCH_PACKAGE, MANIFEST_FILE),
            `{ "name": "scratch", "version": "${version}", "private": true }\n`,
          )
        }
        yield* fs.writeFileString(path.join(root, 'NOTES'), `main moved on ${index}\n`)
        yield* gitOutput(root, ['add', '-A'])
        yield* gitOutput(root, [...COMMITTER, 'commit', '-q', '--no-verify', '-m', `moved on ${index}`])
      }), { discard: true })
    yield* gitOutput(root, ['config', 'uploadpack.allowFilter', 'true'])
    yield* gitOutput(root, ['config', 'uploadpack.allowAnySHA1InWant', 'true'])
  }).pipe(Effect.orDie)

type CountedClone = {
  readonly root: string
  readonly clone: string
  readonly roundTrips: string
}

const countedCloneOf = (source: string, filter: readonly string[]) =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const root = yield* fs.realPath(yield* fs.makeTempDirectory())
    return yield* Effect.gen(function*() {
      const roundTrips = path.join(root, 'round-trips')
      const uploadPack = path.join(root, 'upload-pack')
      yield* fs.writeFileString(uploadPack, `#!/bin/sh\necho >> '${roundTrips}'\nexec git-upload-pack "$@"\n`)
      yield* fs.chmod(uploadPack, 0o755)
      const clone = path.join(root, 'clone')
      yield* gitOutput(root, [
        'clone',
        '-q',
        ...filter,
        '--branch',
        'main',
        `--upload-pack=${uploadPack}`,
        `file://${source}`,
        clone,
      ])
      yield* gitOutput(clone, ['config', 'remote.origin.uploadpack', uploadPack])
      yield* fs.writeFileString(roundTrips, '')
      const counted: CountedClone = { root, clone, roundTrips }
      return counted
    }).pipe(Effect.onError(() => removeRepository(root)))
  }).pipe(Effect.orDie)

const roundTripsOf = (counted: CountedClone) =>
  Effect.map(
    Effect.flatMap(FileSystem.FileSystem, (fs) => fs.readFileString(counted.roundTrips)),
    (text) => text.split('\n').length - 1,
  ).pipe(Effect.orDie)

const pickVersionCommit = (root: string) =>
  Effect.gen(function*() {
    const mainBase = yield* readMainBaseWithTrees(root)
    if (Result.isFailure(mainBase)) return yield* Effect.die(new Error(renderFailure(mainBase.failure)))
    const mainVersion = yield* readVersionAt(root, mainBase.success, SCRATCH_PACKAGE)
    return versionCommitOf(yield* readVersionCommitEvidence(root, mainBase.success, SCRATCH_REF, mainVersion))
  })

const removeRepository = (root: string) =>
  Effect.ignore(Effect.flatMap(FileSystem.FileSystem, (fs) => fs.remove(root, { recursive: true, force: true })))

const streamDocument = (options: { readonly schemaVersion: string; readonly pid: boolean }): Json => ({
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  definitions: {
    runStart: {
      type: 'object',
      properties: {
        _tag: { const: 'runStart' },
        schemaVersion: { type: 'string', const: options.schemaVersion },
        ...options.pid ? { pid: { type: 'integer' } } : {},
      },
      required: ['_tag', 'schemaVersion'],
    },
  },
  anyOf: [{ $ref: '#/definitions/runStart' }],
})

type LawScenario = {
  readonly package: string
  readonly directory: string
  readonly mainVersion: string
  readonly committedVersion: string
  readonly releasedDocuments: readonly ContractDocument[]
  readonly committedDocuments: readonly ContractDocument[]
  readonly pendingIntents: readonly ChangeIntent[]
}

const lawInputOf = (request: LawScenario): ContractLawInput => ({
  packages: [{
    name: request.package,
    directory: request.directory,
    mainVersion: request.mainVersion,
    committedVersion: request.committedVersion,
    releasedDocuments: request.releasedDocuments,
    committedDocuments: request.committedDocuments,
  }],
  pendingIntents: request.pendingIntents,
})

const releasedDocumentOf = (name: string): ContractDocument => ({
  name,
  document: { $schema: 'https://json-schema.org/draft/2020-12/schema', title: `released ${name}` },
})

const streamDocumentPair = (committedVersion: string, pid: boolean): readonly ContractDocument[] => [
  { name: STREAM_DOCUMENT, document: streamDocument({ schemaVersion: committedVersion, pid }) },
]

const schemaDocument = (options: { readonly testFiles: boolean; readonly wideLevel: boolean }): Json => ({
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  type: 'object',
  properties: {
    schemaVersion: { type: 'string' },
    level: { type: options.wideLevel ? ['string', 'number'] : 'string' },
    ...options.testFiles ? { testFiles: { type: 'object' } } : {},
  },
  required: ['schemaVersion'],
})

const nullableStructDocument = (properties: Json, required: readonly string[]): Json => ({
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  type: 'object',
  properties: {
    durations: { anyOf: [{ type: 'object', properties, required: [...required] }, { type: 'null' }] },
  },
})

const constrainedUnionDocument = (branches: readonly Json[]): Json => ({
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  type: 'object',
  properties: {
    level: { anyOf: [...branches] },
  },
})

const catalogEntry: Json = {
  id: 'arithmetic-operator',
  name: 'ArithmeticOperator',
  tier: 'default',
  definition: 'a binary arithmetic operator',
  examples: [],
}

const spanTaxonomy = (attributes: readonly string[]): Json => [{
  id: 'stryker.checker.check',
  name: 'stryker.checker.check',
  attributes: Object.fromEntries(attributes.map((key) => [key, { type: 'string' }])),
}]

const unchangedStream: LawScenario = {
  package: CLI_CONTRACT,
  directory: CLI_CONTRACT_DIRECTORY,
  mainVersion: '0.4.0',
  committedVersion: '0.4.0',
  releasedDocuments: [{ name: STREAM_DOCUMENT, document: streamDocument({ schemaVersion: '6.0', pid: true }) }],
  committedDocuments: streamDocumentPair('6.0', false),
  pendingIntents: [{ package: CLI_CONTRACT, bump: 'major' }],
}

const raisedStream: LawScenario = { ...unchangedStream, committedDocuments: streamDocumentPair('7.0', false) }

const unclassifiableDocument: LawScenario = {
  package: PLUGIN_INTERFACE,
  directory: PLUGIN_INTERFACE_DIRECTORY,
  mainVersion: '15.0.0',
  committedVersion: '15.0.0',
  releasedDocuments: [{ name: REPORT_DOCUMENT, document: { released: true } }],
  committedDocuments: [{ name: REPORT_DOCUMENT, document: { committed: true } }],
  pendingIntents: [{ package: PLUGIN_INTERFACE, bump: 'major' }],
}

const narrowingAfterVersionCommit: LawScenario = {
  package: PLUGIN_INTERFACE,
  directory: PLUGIN_INTERFACE_DIRECTORY,
  mainVersion: '16.0.0',
  committedVersion: '16.0.0',
  releasedDocuments: [{ name: REPORT_DOCUMENT, document: schemaDocument({ testFiles: true, wideLevel: true }) }],
  committedDocuments: [{ name: REPORT_DOCUMENT, document: schemaDocument({ testFiles: false, wideLevel: true }) }],
  pendingIntents: [],
}

const VERSION_COMMIT = '9e81669b84711a9635eaa97b17dd13efea9f0c8c'
const CLI_CONTRACT_MANIFEST = `${CLI_CONTRACT_DIRECTORY}/${MANIFEST_FILE}`
const RELEASE_NEXT =
  `add a changeset for ${CLI_CONTRACT} and merge the version PR, so a release writes a version its manifest has not declared before`

const changeFailure = (
  pkg: string,
  directory: string,
  document: string,
  pointer: string,
  reason: string,
  requiredLevel: 'minor' | 'major',
  requiredVersion: string,
  declaredVersion: string,
): ContractVersionFailure => ({
  kind: 'contract-change',
  package: pkg,
  document: `${directory}/contract/${document}`,
  pointer,
  reason,
  requiredLevel,
  requiredVersion,
  declaredVersion,
})

const lawRows: ReadonlyArray<{
  readonly name: string
  readonly input: LawScenario
  readonly expected: readonly ContractVersionFailure[]
}> = [
  {
    name: 'a shared report document removed under a patch intent needs a major version',
    input: {
      package: PLUGIN_INTERFACE,
      directory: PLUGIN_INTERFACE_DIRECTORY,
      mainVersion: '15.0.0',
      committedVersion: '15.0.0',
      releasedDocuments: [releasedDocumentOf(REPORT_DOCUMENT)],
      committedDocuments: [],
      pendingIntents: [{ package: PLUGIN_INTERFACE, bump: 'patch' }],
    },
    expected: [changeFailure(
      PLUGIN_INTERFACE,
      PLUGIN_INTERFACE_DIRECTORY,
      REPORT_DOCUMENT,
      '',
      'document removed',
      'major',
      '16.0.0',
      '15.0.1',
    )],
  },
  {
    name: 'a stream document removed under a patch intent needs a minor version',
    input: {
      package: CLI_CONTRACT,
      directory: CLI_CONTRACT_DIRECTORY,
      mainVersion: '0.4.0',
      committedVersion: '0.4.0',
      releasedDocuments: [releasedDocumentOf(STREAM_DOCUMENT)],
      committedDocuments: [],
      pendingIntents: [{ package: CLI_CONTRACT, bump: 'patch' }],
    },
    expected: [changeFailure(
      CLI_CONTRACT,
      CLI_CONTRACT_DIRECTORY,
      STREAM_DOCUMENT,
      '',
      'document removed',
      'minor',
      '0.5.0',
      '0.4.1',
    )],
  },
  {
    name: 'a schema property dropped under a patch intent is refused at its pointer',
    input: {
      package: CLI_CONTRACT,
      directory: CLI_CONTRACT_DIRECTORY,
      mainVersion: '0.4.0',
      committedVersion: '0.4.0',
      releasedDocuments: [{
        name: STREAM_DOCUMENT,
        document: schemaDocument({ testFiles: true, wideLevel: true }),
      }],
      committedDocuments: [{
        name: STREAM_DOCUMENT,
        document: schemaDocument({ testFiles: false, wideLevel: true }),
      }],
      pendingIntents: [{ package: CLI_CONTRACT, bump: 'patch' }],
    },
    expected: [changeFailure(
      CLI_CONTRACT,
      CLI_CONTRACT_DIRECTORY,
      STREAM_DOCUMENT,
      '/properties/testFiles',
      'property removed: testFiles',
      'minor',
      '0.5.0',
      '0.4.1',
    )],
  },
  {
    name: 'a schema type narrowed under a patch intent is refused at its pointer',
    input: {
      package: CLI_CONTRACT,
      directory: CLI_CONTRACT_DIRECTORY,
      mainVersion: '0.4.0',
      committedVersion: '0.4.0',
      releasedDocuments: [{
        name: STREAM_DOCUMENT,
        document: schemaDocument({ testFiles: true, wideLevel: true }),
      }],
      committedDocuments: [{
        name: STREAM_DOCUMENT,
        document: schemaDocument({ testFiles: true, wideLevel: false }),
      }],
      pendingIntents: [{ package: CLI_CONTRACT, bump: 'patch' }],
    },
    expected: [changeFailure(
      CLI_CONTRACT,
      CLI_CONTRACT_DIRECTORY,
      STREAM_DOCUMENT,
      '/properties/level/type',
      'type narrowed: number no longer allowed',
      'minor',
      '0.5.0',
      '0.4.1',
    )],
  },
  {
    name: 'a catalog entry removed under a patch intent is refused at its index',
    input: {
      package: CLI_CONTRACT,
      directory: CLI_CONTRACT_DIRECTORY,
      mainVersion: '0.4.0',
      committedVersion: '0.4.0',
      releasedDocuments: [{ name: STOCK_CATALOG_DOCUMENT, document: [catalogEntry] }],
      committedDocuments: [{ name: STOCK_CATALOG_DOCUMENT, document: [] }],
      pendingIntents: [{ package: CLI_CONTRACT, bump: 'patch' }],
    },
    expected: [changeFailure(
      CLI_CONTRACT,
      CLI_CONTRACT_DIRECTORY,
      STOCK_CATALOG_DOCUMENT,
      '/0',
      'catalog entry removed: id "arithmetic-operator"',
      'minor',
      '0.5.0',
      '0.4.1',
    )],
  },
  {
    name: 'a span attribute removed under a patch intent is refused at its pointer',
    input: {
      package: CLI_CONTRACT,
      directory: CLI_CONTRACT_DIRECTORY,
      mainVersion: '0.4.0',
      committedVersion: '0.4.0',
      releasedDocuments: [{
        name: SPAN_TAXONOMY_DOCUMENT,
        document: spanTaxonomy(['stryker.mutants.count', 'stryker.checker.name']),
      }],
      committedDocuments: [{
        name: SPAN_TAXONOMY_DOCUMENT,
        document: spanTaxonomy(['stryker.mutants.count']),
      }],
      pendingIntents: [{ package: CLI_CONTRACT, bump: 'patch' }],
    },
    expected: [changeFailure(
      CLI_CONTRACT,
      CLI_CONTRACT_DIRECTORY,
      SPAN_TAXONOMY_DOCUMENT,
      '/0/attributes/stryker.checker.name',
      'span attribute removed: stryker.checker.name',
      'minor',
      '0.5.0',
      '0.4.1',
    )],
  },
  {
    name: 'an optional member added inside a nullable struct is not refused',
    input: {
      package: CLI_CONTRACT,
      directory: CLI_CONTRACT_DIRECTORY,
      mainVersion: '0.4.0',
      committedVersion: '0.4.0',
      releasedDocuments: [{
        name: STREAM_DOCUMENT,
        document: nullableStructDocument({ a: { type: 'number' } }, ['a']),
      }],
      committedDocuments: [{
        name: STREAM_DOCUMENT,
        document: nullableStructDocument({ a: { type: 'number' }, b: { type: 'number' } }, ['a']),
      }],
      pendingIntents: [{ package: CLI_CONTRACT, bump: 'patch' }],
    },
    expected: [],
  },
  {
    name: 'a required member added inside a nullable struct is refused inside the struct',
    input: {
      package: CLI_CONTRACT,
      directory: CLI_CONTRACT_DIRECTORY,
      mainVersion: '0.4.0',
      committedVersion: '0.4.0',
      releasedDocuments: [{
        name: STREAM_DOCUMENT,
        document: nullableStructDocument({ a: { type: 'number' } }, ['a']),
      }],
      committedDocuments: [{
        name: STREAM_DOCUMENT,
        document: nullableStructDocument({ a: { type: 'number' }, b: { type: 'number' } }, ['a', 'b']),
      }],
      pendingIntents: [{ package: CLI_CONTRACT, bump: 'patch' }],
    },
    expected: [changeFailure(
      CLI_CONTRACT,
      CLI_CONTRACT_DIRECTORY,
      STREAM_DOCUMENT,
      '/properties/durations/anyOf/0/required',
      'property made required: b',
      'minor',
      '0.5.0',
      '0.4.1',
    )],
  },
  {
    name: 'a constrained branch dropped from an untagged one-type union is a removed branch',
    input: {
      package: CLI_CONTRACT,
      directory: CLI_CONTRACT_DIRECTORY,
      mainVersion: '0.4.0',
      committedVersion: '0.4.0',
      releasedDocuments: [{
        name: STREAM_DOCUMENT,
        document: constrainedUnionDocument([
          { type: 'number', maximum: 10 },
          { type: 'number', minimum: 100 },
        ]),
      }],
      committedDocuments: [{
        name: STREAM_DOCUMENT,
        document: constrainedUnionDocument([{ type: 'number', minimum: 100 }]),
      }],
      pendingIntents: [{ package: CLI_CONTRACT, bump: 'patch' }],
    },
    expected: [changeFailure(
      CLI_CONTRACT,
      CLI_CONTRACT_DIRECTORY,
      STREAM_DOCUMENT,
      '/properties/level/anyOf/0',
      'union branch removed at index 0',
      'minor',
      '0.5.0',
      '0.4.1',
    )],
  },
  {
    name: 'a breaking stream change without a higher stream version major is refused',
    input: unchangedStream,
    expected: [{
      kind: 'stream-version',
      package: CLI_CONTRACT,
      document: `${CLI_CONTRACT_DIRECTORY}/contract/${STREAM_DOCUMENT}`,
      pointer: '/definitions/runStart/properties/schemaVersion',
      reason:
        'the released document declares stream version 6.0 and the committed document declares 6.0; a breaking stream change requires a higher stream version major',
      releasedStreamVersion: '6.0',
      declaredStreamVersion: '6.0',
    }],
  },
  {
    name: 'a breaking stream change with a higher stream version major passes',
    input: raisedStream,
    expected: [],
  },
  {
    name: 'a document that declares no identifying kind is reported rather than defaulted',
    input: unclassifiableDocument,
    expected: [changeFailure(
      PLUGIN_INTERFACE,
      PLUGIN_INTERFACE_DIRECTORY,
      REPORT_DOCUMENT,
      '',
      'the document declares no member that identifies its kind',
      'major',
      '16.0.0',
      '16.0.0',
    )],
  },
  {
    name: 'a narrowing after the version commit is refused at the next version',
    input: narrowingAfterVersionCommit,
    expected: [changeFailure(
      PLUGIN_INTERFACE,
      PLUGIN_INTERFACE_DIRECTORY,
      REPORT_DOCUMENT,
      '/properties/testFiles',
      'property removed: testFiles',
      'major',
      '17.0.0',
      '16.0.0',
    )],
  },
  {
    name: 'a version PR widening the CLI contract clears the release',
    input: {
      package: CLI_CONTRACT,
      directory: CLI_CONTRACT_DIRECTORY,
      mainVersion: '0.4.0',
      committedVersion: '0.5.0',
      releasedDocuments: [{
        name: REPORT_DOCUMENT,
        document: schemaDocument({ testFiles: false, wideLevel: false }),
      }],
      committedDocuments: [{
        name: REPORT_DOCUMENT,
        document: schemaDocument({ testFiles: true, wideLevel: true }),
      }],
      pendingIntents: [],
    },
    expected: [],
  },
  {
    name: 'a version PR narrowing the CLI contract under a minor bump clears the release',
    input: {
      package: CLI_CONTRACT,
      directory: CLI_CONTRACT_DIRECTORY,
      mainVersion: '0.4.0',
      committedVersion: '0.5.0',
      releasedDocuments: [{
        name: REPORT_DOCUMENT,
        document: schemaDocument({ testFiles: true, wideLevel: true }),
      }],
      committedDocuments: [{
        name: REPORT_DOCUMENT,
        document: schemaDocument({ testFiles: false, wideLevel: true }),
      }],
      pendingIntents: [],
    },
    expected: [],
  },
  {
    name: 'a version PR narrowing the plugin interface under a major bump clears the release',
    input: {
      package: PLUGIN_INTERFACE,
      directory: PLUGIN_INTERFACE_DIRECTORY,
      mainVersion: '15.0.0',
      committedVersion: '16.0.0',
      releasedDocuments: [{
        name: REPORT_DOCUMENT,
        document: schemaDocument({ testFiles: true, wideLevel: true }),
      }],
      committedDocuments: [{
        name: REPORT_DOCUMENT,
        document: schemaDocument({ testFiles: true, wideLevel: false }),
      }],
      pendingIntents: [],
    },
    expected: [],
  },
  {
    name: 'a version PR whose patch bump does not clear a narrowing is refused at the required version',
    input: {
      package: CLI_CONTRACT,
      directory: CLI_CONTRACT_DIRECTORY,
      mainVersion: '0.4.0',
      committedVersion: '0.4.1',
      releasedDocuments: [{
        name: REPORT_DOCUMENT,
        document: schemaDocument({ testFiles: true, wideLevel: true }),
      }],
      committedDocuments: [{
        name: REPORT_DOCUMENT,
        document: schemaDocument({ testFiles: false, wideLevel: true }),
      }],
      pendingIntents: [],
    },
    expected: [changeFailure(
      CLI_CONTRACT,
      CLI_CONTRACT_DIRECTORY,
      REPORT_DOCUMENT,
      '/properties/testFiles',
      'property removed: testFiles',
      'minor',
      '0.5.0',
      '0.4.1',
    )],
  },
  {
    name: 'a version PR whose minor bump does not clear a narrowing is refused at the required version',
    input: {
      package: PLUGIN_INTERFACE,
      directory: PLUGIN_INTERFACE_DIRECTORY,
      mainVersion: '15.0.0',
      committedVersion: '15.1.0',
      releasedDocuments: [{
        name: REPORT_DOCUMENT,
        document: schemaDocument({ testFiles: true, wideLevel: true }),
      }],
      committedDocuments: [{
        name: REPORT_DOCUMENT,
        document: schemaDocument({ testFiles: false, wideLevel: true }),
      }],
      pendingIntents: [],
    },
    expected: [changeFailure(
      PLUGIN_INTERFACE,
      PLUGIN_INTERFACE_DIRECTORY,
      REPORT_DOCUMENT,
      '/properties/testFiles',
      'property removed: testFiles',
      'major',
      '16.0.0',
      '15.1.0',
    )],
  },
]

const acceptedEvidenceRows: ReadonlyArray<{
  readonly name: string
  readonly evidence: VersionCommitEvidence
}> = [
  {
    name: 'a manifest moved to 0.5.0 from 0.4.0 is the released baseline',
    evidence: {
      package: CLI_CONTRACT,
      manifest: CLI_CONTRACT_MANIFEST,
      mainVersion: '0.5.0',
      candidate: { commit: VERSION_COMMIT, declares: '0.5.0', parent: { status: 'declares', version: '0.4.0' } },
    },
  },
  {
    name: 'a manifest moved to 16.0.0 from 15.0.0 is the released baseline',
    evidence: {
      package: CLI_CONTRACT,
      manifest: CLI_CONTRACT_MANIFEST,
      mainVersion: '16.0.0',
      candidate: { commit: VERSION_COMMIT, declares: '16.0.0', parent: { status: 'declares', version: '15.0.0' } },
    },
  },
  {
    name: 'a first manifest commit at 0.0.1 is the released baseline',
    evidence: {
      package: CLI_CONTRACT,
      manifest: CLI_CONTRACT_MANIFEST,
      mainVersion: '0.0.1',
      candidate: { commit: VERSION_COMMIT, declares: '0.0.1', parent: { status: 'no-manifest' } },
    },
  },
]

const refusedEvidenceRows: ReadonlyArray<{
  readonly name: string
  readonly evidence: VersionCommitEvidence
  readonly tag: ReleasedBaselineUnavailable['_tag']
  readonly code: ReleasedBaselineUnavailable['code']
  readonly version: string
  readonly next: string
  readonly reason: RegExp
}> = [
  {
    name: 'a missing version commit is refused as NoVersionCommit with the release action',
    evidence: {
      package: CLI_CONTRACT,
      manifest: CLI_CONTRACT_MANIFEST,
      mainVersion: '0.5.0',
      candidate: undefined,
    },
    tag: 'NoVersionCommit',
    code: 'no-version-commit',
    version: '0.5.0',
    next: RELEASE_NEXT,
    reason: /no commit on main's first-parent history sets/,
  },
  {
    name: 'a version commit whose parent is outside shallow history is refused as HistoryTruncated',
    evidence: {
      package: CLI_CONTRACT,
      manifest: CLI_CONTRACT_MANIFEST,
      mainVersion: '0.5.0',
      candidate: { commit: VERSION_COMMIT, declares: '0.5.0', parent: { status: 'outside-history' } },
    },
    tag: 'HistoryTruncated',
    code: 'history-truncated',
    version: '0.5.0',
    next: 'git fetch --unshallow origin main',
    reason: new RegExp(VERSION_COMMIT),
  },
  {
    name: 'a manifest edit repeating the parent version is refused as VersionUnchanged',
    evidence: {
      package: CLI_CONTRACT,
      manifest: CLI_CONTRACT_MANIFEST,
      mainVersion: '0.5.0',
      candidate: { commit: VERSION_COMMIT, declares: '0.5.0', parent: { status: 'declares', version: '0.5.0' } },
    },
    tag: 'VersionUnchanged',
    code: 'version-unchanged',
    version: '0.5.0',
    next: RELEASE_NEXT,
    reason: new RegExp(VERSION_COMMIT),
  },
  {
    name: 'a manifest rollback from the parent version is refused as VersionRollback',
    evidence: {
      package: CLI_CONTRACT,
      manifest: CLI_CONTRACT_MANIFEST,
      mainVersion: '0.4.0',
      candidate: { commit: VERSION_COMMIT, declares: '0.4.0', parent: { status: 'declares', version: '0.5.0' } },
    },
    tag: 'VersionRollback',
    code: 'version-rollback',
    version: '0.4.0',
    next: RELEASE_NEXT,
    reason: new RegExp(VERSION_COMMIT),
  },
  {
    name: 'a candidate declaring a version other than main version is refused as NoVersionCommit',
    evidence: {
      package: CLI_CONTRACT,
      manifest: CLI_CONTRACT_MANIFEST,
      mainVersion: '0.5.0',
      candidate: { commit: VERSION_COMMIT, declares: '0.0.1', parent: { status: 'no-manifest' } },
    },
    tag: 'NoVersionCommit',
    code: 'no-version-commit',
    version: '0.5.0',
    next: RELEASE_NEXT,
    reason: /no commit on main's first-parent history sets/,
  },
]

const shallowRows = [
  { name: 'a shallow depth-1 clone cannot see the version commit', depth: 1 },
  { name: 'a shallow depth-2 clone ends at the version commit', depth: 2 },
] as const

const roundTripRows = [
  {
    name: 'a treeless clone at 6 commits costs three round trips',
    filter: ['--filter=tree:0'] as const,
    commits: 6,
    roundTrips: 3,
    partial: true,
  },
  {
    name: 'a treeless clone at 24 commits still costs three round trips',
    filter: ['--filter=tree:0'] as const,
    commits: 24,
    roundTrips: 3,
    partial: true,
  },
  {
    name: 'a full clone at 24 commits costs no extra round trips and stays full',
    filter: [] as const,
    commits: 24,
    roundTrips: 0,
    partial: false,
  },
] as const

layer(platformLayer)('the released contract documents bound what the workspace may declare next', (it) => {
  it.each(lawRows)('$name', function*(row, { expect }) {
    yield* expect(evaluateContractLaw(lawInputOf(row.input))).toEqual(row.expected)
  })

  it.each(acceptedEvidenceRows)('$name', function*(row, { expect }) {
    yield* expect(
      Result.match(versionCommitOf(row.evidence), {
        onFailure: (failure) => failure._tag,
        onSuccess: (commit) => commit,
      }),
    ).toEqual(VERSION_COMMIT)
  })

  it.each(refusedEvidenceRows)('$name', function*(row, { expect }) {
    const failure = Result.match(versionCommitOf(row.evidence), {
      onFailure: (failed) => failed,
      onSuccess: () => undefined,
    })
    if (failure === undefined) {
      throw new Error(`expected ${row.tag} but the version commit was accepted`)
    }
    yield* expect({
      tag: failure._tag,
      code: failure.code,
      package: failure.package,
      version: failure.version,
      next: failure.next,
    }).toEqual({
      tag: row.tag,
      code: row.code,
      package: CLI_CONTRACT,
      version: row.version,
      next: row.next,
    })
    yield* expect(failure.reason).toMatch(row.reason)
  })

  it('the committed contract documents keep every ground the released ones hold', function*({ expect }) {
    const root = yield* repositoryRootOf()
    const workspace = yield* readWorkspace(root)
    const shipping = yield* readContractShippingPackages(root)
    const verdict = Result.match(workspace, {
      onFailure: (failures) => ({ weighed: [], failures: failures.map(renderFailure) }),
      onSuccess: (law) => ({
        weighed: law.packages.map((pkg) => pkg.name).sort(),
        failures: evaluateContractLaw(law).map(renderFailure),
      }),
    })
    yield* expect(verdict).toEqual({ weighed: shipping, failures: [] })
  })

  it.each(shallowRows)('$name', function*(row, { expect }) {
    const source = yield* releasedRepository(['1.2.0', '1.3.0'])
    const root = yield* shallowCloneOf(source, row.depth).pipe(Effect.ensuring(removeRepository(source)))
    const picked = yield* pickVersionCommit(root).pipe(Effect.ensuring(removeRepository(root)))
    yield* expect(Result.match(picked, {
      onFailure: (failure) => failure._tag,
      onSuccess: (commit) => commit,
    })).toEqual('HistoryTruncated')
  })

  it('the version main declares is read where HEAD forked from origin/main', function*({ expect }) {
    const root = yield* forkedRepository()
    const mainVersion = yield* Effect.gen(function*() {
      const mainBase = yield* readMainBase(root)
      if (Result.isFailure(mainBase)) return mainBase.failure
      return yield* readVersionAt(root, mainBase.success, SCRATCH_PACKAGE)
    }).pipe(Effect.ensuring(removeRepository(root)))
    yield* expect(mainVersion).toEqual('1.2.0')
  })

  it('a version commit that is the root of a full history is the released baseline', function*({ expect }) {
    const root = yield* releasedRepository(['1.2.0'])
    const picked = yield* Effect.gen(function*() {
      const picked = yield* pickVersionCommit(root)
      const rootCommit = (yield* gitOutput(root, ['rev-list', '--max-parents=0', 'HEAD'])).trim()
      return {
        rootCommit,
        baseline: Result.match(picked, {
          onFailure: (failure) => failure._tag,
          onSuccess: (commit) => commit,
        }),
      }
    }).pipe(Effect.ensuring(removeRepository(root)))
    yield* expect(picked.baseline).toEqual(picked.rootCommit)
    yield* expect(picked.rootCommit).toMatch(/^[0-9a-f]{40}$/)
  })

  it.each(roundTripRows)('$name', function*(row, { expect }) {
    const source = yield* releasedRepository(['1.1.0', '1.2.0'])
    const prepared = yield* commitsAfterTheRelease(source, '1.2.0', row.commits).pipe(
      Effect.as(source),
      Effect.onError(() => removeRepository(source)),
    )
    const counted = yield* countedCloneOf(prepared, row.filter).pipe(Effect.onError(() => removeRepository(prepared)))
    const outcome = yield* Effect.gen(function*() {
      const picked = yield* pickVersionCommit(counted.clone)
      const promisor = yield* runGit(counted.clone, ['config', '--get', 'remote.origin.promisor'])
      return {
        picked: {
          baseline: Result.match(picked, {
            onFailure: (failure) => failure._tag,
            onSuccess: (commit) => commit,
          }),
          roundTrips: yield* roundTripsOf(counted),
          partial: promisor.exitCode === 0 && promisor.stdout.trim() === 'true',
        },
        released: (yield* gitOutput(prepared, ['rev-list', '-1', '--grep=^1.2.0$', 'main'])).trim(),
      }
    }).pipe(Effect.ensuring(Effect.all([removeRepository(prepared), removeRepository(counted.root)])))
    yield* expect(outcome.picked).toEqual({
      baseline: outcome.released,
      roundTrips: row.roundTrips,
      partial: row.partial,
    })
  })

  it('a checkout without origin/main is refused with the fetch that restores it', function*({ expect }) {
    const root = yield* repositoryWithoutMain()
    const rendered = yield* Effect.map(readWorkspace(root), (workspace) =>
      Result.match(workspace, {
        onFailure: (failures) => failures.flatMap((failure) => renderFailure(failure).split('\n')),
        onSuccess: () => [],
      })).pipe(Effect.ensuring(removeRepository(root)))
    yield* expect(rendered.slice(0, 3)).toEqual([
      'error[CONTRACT-VERSION]: the version main declares is unavailable',
      '  code: main-baseline-unavailable',
      `  ref: ${MAIN_REF}`,
    ])
    yield* expect(rendered[3]).toMatch(
      /^ {2}reason: git merge-base origin\/main HEAD failed \(.+\), so the version main declares cannot be read$/,
    )
    yield* expect(rendered.slice(4)).toEqual(['  next: git fetch origin main'])
  })

  it('a changeset the ledger already lists is not a pending intent', function*({ expect }) {
    const inventory = {
      files: [
        { name: 'listed-intent.md', markdown: '---\n"@systemfsoftware/stryker-js": major\n---\n' },
        { name: 'fresh-intent.md', markdown: '---\n"@systemfsoftware/stryker-js": patch\n---\n' },
        { name: CHANGESET_README, markdown: '# Changesets\n' },
      ],
      ledgerYamlText:
        '"@systemfsoftware/stryker-js@1.0.0":\n  dir: packages/stryker-js\n  intents:\n    - listed-intent\n',
    }
    yield* expect(pendingIntentsOf(inventory).pipe(Result.getOrElse(() => []))).toEqual([
      { package: '@systemfsoftware/stryker-js', bump: 'patch' },
    ])
  })
})
