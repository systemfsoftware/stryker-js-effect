import { NodeCrypto, NodeFileSystem, NodePath } from '@effect/platform-node'
import * as NodeChildProcessSpawner from '@effect/platform-node-shared/NodeChildProcessSpawner'
import { Gherkin, it, makeFeature, Then, When } from '@systemfsoftware/effect-gherkin-spec'
import { Checker, Options, TypeQuery } from '@systemfsoftware/stryker-js-plugin-interface'
import { CheckerRuntime, TypeScriptCheckerRuntime } from '@systemfsoftware/stryker-js-typescript-checker/runtime'
import * as TypeQueryTsgo from '@systemfsoftware/stryker-js-typescript-checker/type-query'
import type * as Digest from 'effect/crypto/Digest'
import * as Effect from 'effect/Effect'
import * as FileSystem from 'effect/FileSystem'
import * as HashMap from 'effect/HashMap'
import * as HashSet from 'effect/HashSet'
import * as Layer from 'effect/Layer'
import * as Match from 'effect/Match'
import * as Option from 'effect/Option'
import * as Path from 'effect/Path'
import type * as ChildProcessSpawner from 'effect/process/ChildProcessSpawner'
import * as S from 'effect/Schema'

const Feature = makeFeature({ it })

const FILE_AND_PATH = Layer.mergeAll(NodeFileSystem.layer, NodePath.layer)

const FILE_PORTS = Layer.mergeAll(
  FILE_AND_PATH,
  NodeCrypto.layerDigest,
  NodeChildProcessSpawner.layer.pipe(Layer.provide(FILE_AND_PATH)),
)

type HostPorts = FileSystem.FileSystem | Path.Path | ChildProcessSpawner.ChildProcessSpawner

interface SiteSpec {
  readonly siteId: string
  readonly line: number
  readonly text: string
  readonly candidates: ReadonlyArray<string>
}

interface Fixture {
  readonly directory: string
  readonly tsconfigFile: string
  readonly file: (name: string) => string
}

const fixtureOf = (name: string): Effect.Effect<Fixture, never, Path.Path> =>
  Effect.gen(function*() {
    const path = yield* Path.Path
    const here = yield* Effect.orDie(path.fromFileUrl(new URL(import.meta.url)))
    const directory = path.join(path.dirname(here), '__fixtures__', name)
    return {
      directory,
      tsconfigFile: path.join(directory, 'tsconfig.json'),
      file: (file) => path.join(directory, file),
    }
  })

const locationOf = (content: string, line: number, text: string): TypeQuery.TypeQuerySite['location'] => {
  const column = (content.split('\n')[line - 1] ?? '').lastIndexOf(text) + 1
  return { start: { line, column }, end: { line, column: column + text.length } }
}

const queryFileOf = (fileName: string, content: string, sites: ReadonlyArray<SiteSpec>): TypeQuery.TypeQueryFile => ({
  fileName,
  content,
  sites: sites.map((site) => ({
    siteId: site.siteId,
    kind: 'expression',
    location: locationOf(content, site.line, site.text),
    candidates: site.candidates.map((text) => ({ candidateId: text, text })),
  })),
})

const readQueryFile = (
  fixture: Fixture,
  name: string,
  sites: ReadonlyArray<SiteSpec>,
): Effect.Effect<TypeQuery.TypeQueryFile, never, FileSystem.FileSystem> =>
  Effect.map(
    Effect.orDie(Effect.flatMap(FileSystem.FileSystem, (fs) => fs.readFileString(fixture.file(name)))),
    (content) => queryFileOf(fixture.file(name), content, sites),
  )

const answerText = (answer: TypeQuery.TypeAnswer): string =>
  Match.valueTags(answer, {
    Assignable: (assignable) => `Assignable ${assignable.candidateType}`,
    NotAssignable: (notAssignable) => `NotAssignable ${notAssignable.candidateType} to ${notAssignable.contextualType}`,
    Unknown: (unknown) => `Unknown ${unknown.reason}`,
  })

const siteAnswersOf = (site: TypeQuery.SiteAnswer): ReadonlyArray<readonly [string, string]> =>
  site.candidates.map((candidate) => [`${site.siteId} ${candidate.candidateId}`, answerText(candidate.answer)])

const outcomeText = (outcome: TypeQuery.FileOutcome): Readonly<Record<string, string>> =>
  Match.valueTags(outcome, {
    FileRefused: (refused) => ({ [refused.fileName]: `FileRefused ${refused.reason}` }),
    FileAnswered: (answered) => Object.fromEntries(answered.sites.flatMap(siteAnswersOf)),
  })

const contextualTypesOf = (outcome: TypeQuery.FileOutcome): Readonly<Record<string, string>> =>
  Match.valueTags(outcome, {
    FileRefused: () => ({}),
    FileAnswered: (answered) =>
      Object.fromEntries(
        answered.sites.map((site) => [site.siteId, Option.getOrElse(site.contextualType, () => 'none')] as const),
      ),
  })

const query = (
  request: TypeQuery.TypeQueryRequest,
): Effect.Effect<TypeQuery.TypeQueryResponse, TypeQuery.TypeQueryRefused> =>
  Effect.gen(function*() {
    const typeQuery = yield* TypeQuery.TypeQuery
    return yield* typeQuery.query(request)
  }).pipe(Effect.provide(TypeQueryTsgo.layer), Effect.scoped)

const requestOf = (fixture: Fixture, files: TypeQuery.TypeQueryRequest['files']): TypeQuery.TypeQueryRequest => ({
  version: 1,
  tsconfigFile: fixture.tsconfigFile,
  files,
})

const SITES: ReadonlyArray<SiteSpec> = [
  { siteId: 'union', line: 1, text: `'a'`, candidates: ['""', '"b"'] },
  { siteId: 'tuple', line: 3, text: `['x']`, candidates: ['[]'] },
  { siteId: 'generic', line: 5, text: `'x'`, candidates: ['""'] },
  { siteId: 'codes', line: 9, text: `'b'`, candidates: ['""'] },
  { siteId: 'asserted', line: 10, text: '"a"', candidates: ['{}'] },
  { siteId: 'lazy', line: 11, text: `'x'`, candidates: ['""'] },
  { siteId: 'letters', line: 12, text: `'a'`, candidates: ['""'] },
  { siteId: 'pair', line: 13, text: 'true', candidates: ['0'] },
]

const answeredSites = Effect.gen(function*() {
  const fixture = yield* fixtureOf('type-query')
  const file = yield* readQueryFile(fixture, 'sites.ts', SITES)
  const response = yield* Effect.orDie(query(requestOf(fixture, [file])))
  return response.files.map(outcomeText)
})

const PROBED_SITES: ReadonlyArray<SiteSpec> = [
  { siteId: 'union', line: 1, text: `'a'`, candidates: [] },
  { siteId: 'number', line: 6, text: '1', candidates: [] },
  { siteId: 'boolean', line: 7, text: 'true', candidates: [] },
]

const PROBE_CANDIDATES = ['""', '0', 'true', 'null', '{}', '() => undefined']

const contextualTypesWithAndWithoutProbe = Effect.gen(function*() {
  const fixture = yield* fixtureOf('type-query')
  const bare = yield* readQueryFile(fixture, 'sites.ts', PROBED_SITES)
  const probed = yield* readQueryFile(
    fixture,
    'sites.ts',
    PROBED_SITES.map((site) => ({ ...site, candidates: PROBE_CANDIDATES })),
  )
  const [bareResponse, probedResponse] = yield* Effect.orDie(
    Effect.all([query(requestOf(fixture, [bare])), query(requestOf(fixture, [probed]))]),
  )
  return {
    bare: bareResponse.files.map(contextualTypesOf),
    probed: probedResponse.files.map(contextualTypesOf),
  }
})

const answeredTrailingComment = Effect.gen(function*() {
  const fixture = yield* fixtureOf('type-query')
  const file = yield* readQueryFile(fixture, 'comment.ts', [
    { siteId: 'number', line: 1, text: '1', candidates: ['""'] },
  ])
  const response = yield* Effect.orDie(query(requestOf(fixture, [file])))
  return response.files.map(outcomeText)
})

const PLAIN_BROKEN_ID = '00000000000000a1'
const PLAIN_PASSED_ID = '00000000000000a2'

const checkPlain = (fixture: Fixture, content: string) =>
  Effect.gen(function*() {
    const options = yield* S.decodeEffect(Options.StrykerOptionsSchema)({ tsconfigFile: fixture.tsconfigFile })
    const wires = yield* S.decodeEffect(S.Array(Checker.CheckerMutantWire))([
      {
        id: PLAIN_BROKEN_ID,
        fileName: fixture.file('plain.ts'),
        mutatorName: 'StringLiteral',
        replacement: '""',
        location: locationOf(content, 1, `'a'`),
      },
      {
        id: PLAIN_PASSED_ID,
        fileName: fixture.file('plain.ts'),
        mutatorName: 'BooleanLiteral',
        replacement: 'false',
        location: locationOf(content, 2, 'true'),
      },
    ])
    return yield* Effect.gen(function*() {
      const runtime = yield* CheckerRuntime
      const checker = yield* Effect.orDie(runtime.checker)
      const results = yield* checker.check([...wires])
      return Object.fromEntries(
        [PLAIN_BROKEN_ID, PLAIN_PASSED_ID].map((id) => [
          id,
          Option.match(HashMap.get(results, id), { onNone: () => 'missing', onSome: (result) => result.status }),
        ]),
      )
    }).pipe(Effect.provide(TypeScriptCheckerRuntime.layer(options)))
  }).pipe(Effect.orDie)

const serverDiesBetweenQueries: Effect.Effect<
  { readonly answers: ReadonlyArray<Readonly<Record<string, string>>>; readonly statuses: Record<string, string> },
  never,
  Digest.Digest | HostPorts
> = Effect.gen(function*() {
  const fixture = yield* fixtureOf('type-query-server-dies')
  const first = yield* readQueryFile(fixture, 'first.ts', [
    { siteId: 'empty-tuple', line: 2, text: '[]', candidates: ['""'] },
  ])
  const plain = yield* readQueryFile(fixture, 'plain.ts', [
    { siteId: 'union', line: 1, text: `'a'`, candidates: ['""'] },
  ])
  return yield* Effect.gen(function*() {
    const typeQuery = yield* TypeQuery.TypeQuery
    const warm = yield* readQueryFile(fixture, 'plain.ts', [])
    const baseline = HashSet.fromIterable(yield* tsgoServerPids)
    yield* Effect.orDie(typeQuery.query(requestOf(fixture, [warm])))
    const fresh = (yield* tsgoServerPids).filter((pid) => !HashSet.has(baseline, pid))
    if (fresh.length === 0) {
      return yield* Effect.die(new Error('no warmed tsgo server was spawned to kill between queries'))
    }
    yield* Effect.forEach(fresh, (pid) => signalPid(pid, 'SIGKILL'), { discard: true })
    yield* waitForKilledServersGone(fresh)
    const [response, statuses] = yield* Effect.all([
      Effect.orDie(typeQuery.query(requestOf(fixture, [first, plain]))),
      checkPlain(fixture, plain.content),
    ], { concurrency: 'unbounded' })
    return { answers: response.files.map(outcomeText), statuses }
  }).pipe(Effect.provide(TypeQueryTsgo.layer), Effect.scoped)
})

const ownPidOf: Effect.Effect<number, never, FileSystem.FileSystem> = Effect.gen(function*() {
  const fs = yield* FileSystem.FileSystem
  const target = yield* fs.readLink('/proc/self')
  const parts = target.split('/')
  return Number(parts[parts.length - 1])
}).pipe(Effect.orDie)

const parentPidOf = (pid: number): Effect.Effect<number | undefined, never, FileSystem.FileSystem> =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const stat = yield* fs.readFileString(`/proc/${pid}/stat`).pipe(Effect.orElseSucceed(() => ''))
    const closing = stat.lastIndexOf(')')
    return closing === -1 ? undefined : Number(stat.slice(closing + 2).split(' ')[1])
  }).pipe(Effect.orDie)

const descendantPidsOf = (root: number): Effect.Effect<ReadonlyArray<number>, never, FileSystem.FileSystem> =>
  Effect.gen(function*() {
    const fs = yield* FileSystem.FileSystem
    const names = yield* fs.readDirectory('/proc')
    const pairs = yield* Effect.forEach(
      names.filter((name) => /^\d+$/u.test(name)),
      (name) => Effect.map(parentPidOf(Number(name)), (parent) => ({ pid: Number(name), parent })),
      { concurrency: 'unbounded' },
    )
    const collected: Array<number> = []
    const frontier: Array<number> = [root]
    for (const parent of frontier) {
      for (const pair of pairs) {
        if (pair.parent === parent && !collected.includes(pair.pid)) {
          collected.push(pair.pid)
          frontier.push(pair.pid)
        }
      }
    }
    return collected
  }).pipe(Effect.orDie)

const tsgoServerPids: Effect.Effect<ReadonlyArray<number>, never, FileSystem.FileSystem> = Effect.gen(function*() {
  const fs = yield* FileSystem.FileSystem
  const servers: Array<number> = []
  for (const pid of yield* descendantPidsOf(yield* ownPidOf)) {
    const cmdline = yield* fs.readFileString(`/proc/${pid}/cmdline`).pipe(Effect.orElseSucceed(() => ''))
    if (cmdline.includes('--api')) servers.push(pid)
  }
  return servers
}).pipe(Effect.orDie)

const signalPid = (pid: number, signal: 'SIGSTOP' | 'SIGKILL'): Effect.Effect<void> =>
  Effect.sync(() => {
    globalThis.process.kill(pid, signal)
  })

const freezeNewServers = (
  baseline: HashSet.HashSet<number>,
  attemptsLeft = 2000,
): Effect.Effect<ReadonlyArray<number>, never, HostPorts> =>
  Effect.gen(function*() {
    const fresh = (yield* tsgoServerPids).filter((pid) => !HashSet.has(baseline, pid))
    if (fresh.length > 0) {
      yield* Effect.forEach(fresh, (pid) => signalPid(pid, 'SIGSTOP'), { discard: true })
      return fresh
    }
    if (attemptsLeft <= 0) return yield* Effect.die(new Error('no tsgo server was spawned to freeze'))
    yield* Effect.sleep('5 millis')
    return yield* freezeNewServers(baseline, attemptsLeft - 1)
  })

const killNewServers = (baseline: HashSet.HashSet<number>): Effect.Effect<void, never, HostPorts> =>
  Effect.gen(function*() {
    const fresh = (yield* tsgoServerPids).filter((pid) => !HashSet.has(baseline, pid))
    yield* Effect.forEach(fresh, (pid) => signalPid(pid, 'SIGKILL'), { discard: true })
  })

const waitForKilledServersGone = (
  killed: ReadonlyArray<number>,
  attemptsLeft = 2000,
): Effect.Effect<void, never, HostPorts> =>
  Effect.gen(function*() {
    const remaining = (yield* tsgoServerPids).filter((pid) => killed.includes(pid))
    if (remaining.length === 0) return
    if (attemptsLeft <= 0) {
      return yield* Effect.die(
        new Error(`killed tsgo server pids remained in tsgoServerPids: ${remaining.join(', ')}`),
      )
    }
    yield* Effect.sleep('5 millis')
    return yield* waitForKilledServersGone(killed, attemptsLeft - 1)
  })

const frozenServer: Effect.Effect<
  {
    readonly answers: ReadonlyArray<Readonly<Record<string, string>>>
    readonly refusals: ReadonlyArray<{ readonly reason: string; readonly namesTheTimeout: boolean }>
  },
  never,
  HostPorts
> = Effect.gen(function*() {
  const fixture = yield* fixtureOf('type-query-reasons')
  const typeQuery = yield* TypeQuery.TypeQuery
  const warmed = yield* readQueryFile(fixture, 'second.ts', [])
  yield* Effect.orDie(typeQuery.query(requestOf(fixture, [warmed])))
  const frozen = yield* tsgoServerPids
  yield* Effect.forEach(frozen, (pid) => signalPid(pid, 'SIGSTOP'), { discard: true })
  const response = yield* Effect.ensuring(
    Effect.gen(function*() {
      const victim = yield* readQueryFile(fixture, 'second.ts', [
        { siteId: 'letter', line: 1, text: `'a'`, candidates: ['""'] },
      ])
      const next = yield* readQueryFile(fixture, 'reasons.ts', [
        { siteId: 'unannotated', line: 1, text: '1', candidates: ['""'] },
      ])
      return yield* Effect.orDie(typeQuery.query(requestOf(fixture, [victim, next])))
    }),
    Effect.forEach(frozen, (pid) => signalPid(pid, 'SIGKILL'), { discard: true }),
  )
  return {
    answers: response.files.map((outcome) =>
      Match.valueTags(outcome, {
        FileAnswered: (answered) => Object.fromEntries(answered.sites.flatMap(siteAnswersOf)),
        FileRefused: () => ({}),
      })
    ),
    refusals: response.files.flatMap((outcome) =>
      Match.valueTags(
        outcome,
        {
          FileAnswered: (): ReadonlyArray<{ readonly reason: string; readonly namesTheTimeout: boolean }> => [],
          FileRefused: (refused) => [{
            reason: refused.reason,
            namesTheTimeout: refused.nextAction.includes('timed out'),
          }],
        },
      )
    ),
  }
}).pipe(Effect.provide(TypeQueryTsgo.layer), Effect.scoped)

const wedgedOpen: Effect.Effect<
  {
    readonly warm: ReadonlyArray<Readonly<Record<string, string>>>
    readonly opened: { readonly reason: string; readonly version: number }
  },
  never,
  HostPorts
> = Effect.gen(function*() {
  const warmFixture = yield* fixtureOf('type-query')
  const coldFixture = yield* fixtureOf('type-query-reasons')
  const typeQuery = yield* TypeQuery.TypeQuery
  const warmFile = yield* readQueryFile(warmFixture, 'sites.ts', [
    { siteId: 'union', line: 1, text: `'a'`, candidates: ['""'] },
  ])
  yield* Effect.orDie(typeQuery.query(requestOf(warmFixture, [warmFile])))
  const baseline = HashSet.fromIterable(yield* tsgoServerPids)
  const coldFile = yield* readQueryFile(coldFixture, 'second.ts', [
    { siteId: 'letter', line: 1, text: `'a'`, candidates: ['""'] },
  ])
  return yield* Effect.ensuring(
    Effect.map(
      Effect.all([
        Effect.flatMap(
          freezeNewServers(baseline),
          () => Effect.orDie(typeQuery.query(requestOf(warmFixture, [warmFile]))),
        ),
        typeQuery.query(requestOf(coldFixture, [coldFile])).pipe(Effect.flip, Effect.orDie),
      ], { concurrency: 'unbounded' }),
      ([warm, opened]) => ({
        warm: warm.files.map(outcomeText),
        opened: { reason: opened.reason, version: opened.version },
      }),
    ),
    killNewServers(baseline),
  )
}).pipe(Effect.provide(TypeQueryTsgo.layer), Effect.scoped)

const refusals = Effect.gen(function*() {
  const fixture = yield* fixtureOf('type-query')
  const file = yield* readQueryFile(fixture, 'sites.ts', SITES)
  const bodyFile: TypeQuery.TypeQueryFile = {
    ...file,
    sites: file.sites.map((site, index) => (index === 0 ? { ...site, kind: 'function-body' } : site)),
  }
  const unsupported = yield* Effect.flip(
    query({ ...requestOf(fixture, [bodyFile]), version: 1 }),
  )
  const unknownVersion = yield* Effect.flip(query({ ...requestOf(fixture, [file]), version: 3 }))
  const outside = yield* Effect.orDie(
    query(requestOf(fixture, [{ ...file, fileName: fixture.file('../per-mutant-check/dep.ts') }])),
  )
  return {
    functionBodyRefusal: { reason: unsupported.reason, version: unsupported.version },
    unknownVersionRefusal: {
      reason: unknownVersion.reason,
      nextAction: unknownVersion.nextAction,
      version: unknownVersion.version,
    },
    outside: outside.files.flatMap((outcome) => Object.values(outcomeText(outcome))),
  }
})

const REASON_SITES: ReadonlyArray<SiteSpec> = [
  { siteId: 'unannotated', line: 1, text: '1', candidates: ['""'] },
  { siteId: 'annotation', line: 2, text: 'number', candidates: ['""'] },
  { siteId: 'unresolved', line: 4, text: '1', candidates: ['""'] },
  { siteId: 'generic', line: 6, text: 'value', candidates: ['""'] },
]

const OFF_THE_END: TypeQuery.TypeQuerySite = {
  siteId: 'off-the-end',
  kind: 'expression',
  location: { start: { line: 40, column: 1 }, end: { line: 40, column: 2 } },
  candidates: [{ candidateId: '""', text: '""' }],
}

const reasonsAndSecondFile = Effect.gen(function*() {
  const fixture = yield* fixtureOf('type-query-reasons')
  const reasons = yield* readQueryFile(fixture, 'reasons.ts', REASON_SITES)
  const second = yield* readQueryFile(fixture, 'second.ts', [
    { siteId: 'letter', line: 1, text: `'a'`, candidates: ['""'] },
  ])
  const response = yield* Effect.orDie(
    query(requestOf(fixture, [{ ...reasons, sites: [...reasons.sites, OFF_THE_END] }, second])),
  )
  return response.files.map(outcomeText)
})

const unopenable = Effect.gen(function*() {
  const fixture = yield* fixtureOf('type-query-reasons')
  const second = yield* readQueryFile(fixture, 'second.ts', [])
  const refused = yield* Effect.flip(
    query({ ...requestOf(fixture, [second]), tsconfigFile: fixture.file('no-such-tsconfig.json') }),
  )
  return { reason: refused.reason, version: refused.version }
})

Feature('Answering type queries on a tsgo server of their own', { timeout: 120_000 })
  .withLayer(FILE_PORTS)
  .live('real tsgo API servers and a real checker runtime over fixture projects on disk')
  .body(({ scenario }) => {
    scenario(
      'A literal is NotAssignable only where a declared type constrains it: never outside the grammar, under a generic call or an assertion',
      Gherkin.Do.pipe(
        When(
          'union-typed, generic, const-asserted and annotated-array sites are queried, directly and through literals and arrow bodies',
        )(
          'answers',
          () => answeredSites,
        ),
        Then('only the out-of-union literals under a declared type are NotAssignable, with their literal type')((
          s,
          expect,
        ) =>
          expect(s.answers).toEqual([
            {
              'union ""': 'NotAssignable "" to "a" | "b"',
              'union "b"': 'Assignable "b"',
              'tuple []': 'Unknown candidate-not-context-free',
              'generic ""': 'Unknown overloaded-or-generic-call',
              'codes ""': 'Unknown overloaded-or-generic-call',
              'asserted {}': 'Unknown context-not-enforced',
              'lazy ""': 'Unknown overloaded-or-generic-call',
              'letters ""': 'NotAssignable "" to "a" | "b"',
              'pair 0': 'NotAssignable 0 to boolean',
            },
          ])
        ),
      ),
    )

    scenario(
      'Appending probe statements leaves every site contextual type unchanged',
      Gherkin.Do.pipe(
        When('the same sites are queried with no candidates and with six context-free candidates')(
          'types',
          () => contextualTypesWithAndWithoutProbe,
        ),
        Then('both queries read the same contextual types')((s, expect) =>
          expect(s.types).toEqual({
            bare: [{ union: '"a" | "b"', number: 'number', boolean: 'boolean' }],
            probed: [{ union: '"a" | "b"', number: 'number', boolean: 'boolean' }],
          })
        ),
      ),
    )

    scenario(
      'A file ending in a line comment with no newline still has its candidates answered',
      Gherkin.Do.pipe(
        When('a site of that file is queried')('answers', () => answeredTrailingComment),
        Then('the probe statement lands after the comment and the candidate is answered')((s, expect) =>
          expect(s.answers).toEqual([{ 'number ""': 'NotAssignable "" to number' }])
        ),
      ),
    )

    scenario(
      'The tsgo server dies between two queries: the first file is refused server-crashed, the next is answered on a fresh server, and a concurrent check is untouched',
      Gherkin.Do.pipe(
        When(
          'a warmed server is killed before the first and ordinary files are queried while the checker checks the ordinary file',
        )(
          'seen',
          () => serverDiesBetweenQueries,
        ),
        Then(
          'the first file is refused server-crashed, the ordinary file is answered on a fresh server, and verdicts are usual',
        )((
          s,
          expect,
        ) =>
          expect({ ...s.seen, answers: s.seen.answers.map((outcome) => Object.values(outcome)) }).toEqual({
            answers: [['FileRefused server-crashed'], ['NotAssignable "" to "a" | "b"']],
            statuses: { [PLAIN_BROKEN_ID]: 'compileError', [PLAIN_PASSED_ID]: 'passed' },
          })
        ),
      ),
    )

    scenario(
      'A file on a wedged tsgo server is refused on the query grace and the next file is answered on a fresh server',
      Gherkin.Do.pipe(
        When('a file is answered, its server wedges mid-query, and that file and the next are queried')(
          'seen',
          () => frozenServer,
        ),
        Then('the wedged file is refused naming the timeout and the next file is answered')((s, expect) =>
          expect(s.seen).toEqual({
            answers: [{}, { 'unannotated ""': 'Unknown no-contextual-type' }],
            refusals: [{ reason: 'query-timed-out', namesTheTimeout: true }],
          })
        ),
      ),
    )

    scenario(
      'A project whose TypeScript server stalls as it loads is refused within the query grace, and another project is answered after it',
      Gherkin.Do.pipe(
        When(
          "one project is answered, a second project's server is stopped as it opens, and both projects are queried",
        )('seen', () => wedgedOpen),
        Then('the stalled project is refused and the first project is still answered')((s, expect) =>
          expect(s.seen).toEqual({
            warm: [{ 'union ""': 'NotAssignable "" to "a" | "b"' }],
            opened: { reason: 'project-open-failed', version: 1 },
          })
        ),
      ),
    )

    scenario(
      'A version 1 request carrying a function-body site and a version 3 request are refused, and a file outside the project is refused on its own',
      Gherkin.Do.pipe(
        When(
          'a version 1 request with a function-body site, a version 3 request, and a request for another project file are made',
        )(
          'seen',
          () => refusals,
        ),
        Then(
          'both are refused carrying the version they refused, and the file outside the project is refused on its own',
        )((
          s,
          expect,
        ) =>
          expect(s.seen).toEqual({
            functionBodyRefusal: { reason: 'unsupported-version', version: 1 },
            unknownVersionRefusal: {
              reason: 'unsupported-version',
              nextAction: 'Send a TypeQuery.TypeQueryRequest with version 1 or 2; this server received version 3.',
              version: 3,
            },
            outside: ['FileRefused not-in-project'],
          })
        ),
      ),
    )

    scenario(
      'Each site the handler cannot answer names why, and two files of one project share a server',
      Gherkin.Do.pipe(
        When(
          'an unannotated, a type-node, an unresolved-type, a generic-typed and an off-the-end site are queried with a second file',
        )(
          'answers',
          () => reasonsAndSecondFile,
        ),
        Then('each site carries its own reason and the second file is answered')((s, expect) =>
          expect(s.answers).toEqual([
            {
              'unannotated ""': 'Unknown no-contextual-type',
              'annotation ""': 'Unknown site-not-expression',
              'unresolved ""': 'Unknown error-type',
              'generic ""': 'Unknown instantiable-target',
              'off-the-end ""': 'Unknown site-not-found',
            },
            { 'letter ""': 'NotAssignable "" to "a" | "b"' },
          ])
        ),
      ),
    )

    scenario(
      'A project tsgo cannot open refuses the request',
      Gherkin.Do.pipe(
        When('a request names a project file that does not exist')('refusal', () => unopenable),
        Then('the request is refused with the version it asked for')((s, expect) =>
          expect(s.refusal).toEqual({ reason: 'project-open-failed', version: 1 })
        ),
      ),
    )
  })
