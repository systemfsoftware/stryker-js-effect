import * as Arr from 'effect/Array'
import * as Boolean from 'effect/Boolean'
import * as Context from 'effect/Context'
import * as Digest from 'effect/crypto/Digest'
import * as Effect from 'effect/Effect'
import * as Layer from 'effect/Layer'
import * as Match from 'effect/Match'
import * as Option from 'effect/Option'
import * as Path from 'effect/Path'
import * as ChildProcess from 'effect/process/ChildProcess'
import * as ChildProcessSpawner from 'effect/process/ChildProcessSpawner'
import * as S from 'effect/Schema'
import type * as Scope from 'effect/Scope'
import * as Stream from 'effect/Stream'

import {
  DiffHunk,
  GitCommandFailed,
  type GitDiffError,
  type GitDiffResult,
  GitRefUnresolved,
} from './git-diff.schema.js'

export interface GitDiffInput {
  readonly cwd: string
  readonly ref: string
}

export interface GitDiffShape {
  readonly changedSince: (input: GitDiffInput) => Effect.Effect<GitDiffResult, GitDiffError>
  readonly head: (cwd: string) => Effect.Effect<string, GitCommandFailed>
  readonly toplevel: (cwd: string) => Effect.Effect<string, GitCommandFailed>
  readonly sourceDigest: (input: GitSourceDigestInput) => Effect.Effect<string, GitCommandFailed>
}

export interface GitSourceDigestInput {
  readonly cwd: string
  readonly paths: ReadonlyArray<string>
}

interface GitRun {
  readonly stdout: string
  readonly stderr: string
  readonly exitCode: number
}

type GitEnv = ChildProcessSpawner.ChildProcessSpawner | Digest.Digest | Path.Path | Scope.Scope

const encoder = new TextEncoder()

/**
 * Pins the output parseHunks reads, whatever the user's git config says: colour, an external
 * diff driver, `diff.relative`, `diff.noprefix` and `diff.mnemonicPrefix` each change it.
 */
const DIFF_FORMAT: ReadonlyArray<string> = [
  '--unified=0',
  '--no-color',
  '--no-ext-diff',
  '--no-textconv',
  '--no-relative',
  '--src-prefix=a/',
  '--dst-prefix=b/',
]

const HUNK_HEADER = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/
const NEW_FILE = /^\+\+\+ (?!\/dev\/null)(.+)$/
const OLD_FILE = /^--- (?!\/dev\/null)(.+)$/

const captureOf = (regex: RegExp, line: string): string =>
  Option.getOrElse(
    Option.flatMap(Option.fromNullOr(regex.exec(line)), (match) => Option.fromUndefinedOr(match[1])),
    () => '',
  )

const numberAt = (match: RegExpExecArray, index: number, fallback: number): number =>
  Option.getOrElse(
    Option.flatMap(Option.fromUndefinedOr(match[index]), (value) => Option.some(Number(value))),
    () => fallback,
  )

const stripPathPrefix = (value: string): string =>
  Boolean.match(value.startsWith('a/'), {
    onTrue: () => value.slice(2),
    onFalse: () => Boolean.match(value.startsWith('b/'), { onTrue: () => value.slice(2), onFalse: () => value }),
  })

const unquote = (value: string): string =>
  Boolean.match(value.startsWith('"'), {
    onTrue: () => Option.getOrElse(S.decodeOption(S.fromJsonString(S.String))(value), () => value),
    onFalse: () => value,
  })

const pathOf = (raw: string): string => stripPathPrefix(unquote(raw))

interface ParserState {
  readonly file: string | undefined
  readonly awaitingPath: boolean
  readonly hunks: ReadonlyArray<DiffHunk>
}

const withOldPath = (state: ParserState, line: string): ParserState =>
  Boolean.match(state.awaitingPath, {
    onTrue: () => ({ ...state, file: pathOf(captureOf(OLD_FILE, line)) }),
    onFalse: () => state,
  })

const withNewPath = (state: ParserState, line: string): ParserState =>
  Boolean.match(state.awaitingPath, {
    onTrue: () => ({ ...state, file: pathOf(captureOf(NEW_FILE, line)), awaitingPath: false }),
    onFalse: () => state,
  })

const withHunk = (state: ParserState, line: string): ParserState =>
  Option.match(Option.fromNullOr(HUNK_HEADER.exec(line)), {
    onNone: () => state,
    onSome: (match) => ({
      ...state,
      awaitingPath: false,
      hunks: Option.match(Option.fromUndefinedOr(state.file), {
        onNone: () => state.hunks,
        onSome: (file) => [
          ...state.hunks,
          { file, startLine: numberAt(match, 1, 0), lineCount: numberAt(match, 2, 1) },
        ],
      }),
    }),
  })

const step = (state: ParserState, line: string): ParserState =>
  Match.value(line).pipe(
    Match.when((candidate) => candidate.startsWith('diff --git '), () => ({ ...state, awaitingPath: true })),
    Match.when((candidate) => OLD_FILE.test(candidate), (candidate) => withOldPath(state, candidate)),
    Match.when((candidate) => NEW_FILE.test(candidate), (candidate) => withNewPath(state, candidate)),
    Match.when((candidate) => HUNK_HEADER.test(candidate), (candidate) => withHunk(state, candidate)),
    Match.orElse(() => state),
  )

const parseHunks = (output: string): ReadonlyArray<DiffHunk> =>
  output.split('\n').reduce(step, { file: undefined, awaitingPath: false, hunks: [] }).hunks

const runGit = (
  cwd: string,
  args: ReadonlyArray<string>,
  stdin?: string,
): Effect.Effect<GitRun, GitCommandFailed, GitEnv> =>
  Effect.gen(function*() {
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
    const handle = yield* ChildProcess.make('git', ['-c', 'core.quotepath=false', ...args], {
      cwd,
      stdin: Option.match(Option.fromUndefinedOr(stdin), {
        onNone: () => 'ignore' as const,
        onSome: (text) => Stream.encodeText(Stream.make(text)),
      }),
      stdout: 'pipe',
      stderr: 'pipe',
    }).pipe(Effect.provideService(ChildProcessSpawner.ChildProcessSpawner, spawner))
    const stdout = yield* handle.stdout.pipe(Stream.decodeText, Stream.mkString)
    const stderr = yield* handle.stderr.pipe(Stream.decodeText, Stream.mkString)
    const exitCode = Number(yield* handle.exitCode)
    return { stdout, stderr, exitCode }
  }).pipe(
    Effect.catchTag('PlatformError', (cause) =>
      Effect.fail(GitCommandFailed.make({ command: args.join(' '), detail: cause.message, cause }))),
  )

const resolveBase = (input: GitDiffInput): Effect.Effect<string, GitDiffError, GitEnv> =>
  Effect.gen(function*() {
    const ran = yield* runGit(input.cwd, ['merge-base', input.ref, 'HEAD'])
    return yield* Boolean.match(ran.exitCode !== 0, {
      onTrue: () => GitRefUnresolved.make({ ref: input.ref, detail: ran.stderr.trim() }),
      onFalse: () => Effect.succeed(ran.stdout.trim()),
    })
  })

const readOutput = (cwd: string, args: ReadonlyArray<string>): Effect.Effect<string, GitCommandFailed, GitEnv> =>
  Effect.gen(function*() {
    const ran = yield* runGit(cwd, args)
    return yield* Boolean.match(ran.exitCode !== 0, {
      onTrue: () => GitCommandFailed.make({ command: args.join(' '), detail: ran.stderr.trim() }),
      onFalse: () => Effect.succeed(ran.stdout),
    })
  })

const readHead = (cwd: string): Effect.Effect<string, GitCommandFailed, GitEnv> =>
  Effect.map(readOutput(cwd, ['rev-parse', 'HEAD']), (stdout) => stdout.trim())

interface CheckoutPosition {
  readonly cwdFromRoot: string
  readonly head: string
}

const lineAt = (lines: ReadonlyArray<string>, at: number): string =>
  Option.getOrElse(Arr.get(lines, at), () => '').trim()

const readPosition = (cwd: string): Effect.Effect<CheckoutPosition, GitCommandFailed, GitEnv> =>
  Effect.map(readOutput(cwd, ['rev-parse', '--show-prefix', 'HEAD']), (stdout) => {
    const lines = stdout.split('\n')
    return { cwdFromRoot: lineAt(lines, 0), head: lineAt(lines, 1) }
  })

const readHunks = (
  cwd: string,
  base: string,
  cwdFromRoot: string,
): Effect.Effect<ReadonlyArray<DiffHunk>, GitDiffError, GitEnv> =>
  Effect.gen(function*() {
    const path = yield* Path.Path
    const hunks = parseHunks(yield* readOutput(cwd, ['diff', ...DIFF_FORMAT, base]))
    return hunks.map((hunk) => ({ ...hunk, file: path.relative(cwdFromRoot, hunk.file) }))
  })

const readUntracked = (cwd: string): Effect.Effect<ReadonlyArray<string>, GitDiffError, GitEnv> =>
  Effect.map(
    readOutput(cwd, ['ls-files', '--others', '--exclude-standard']),
    (stdout) => stdout.split('\n').map((line) => line.trim()).filter((line) => line.length > 0),
  )

const digestInputOf = (entries: ReadonlyArray<readonly [string, string]>): string =>
  entries.map(([path, digest]) => `${path}\u0000${digest}`).sort().join('\n')

const toplevelOf = (cwd: string): Effect.Effect<string, GitCommandFailed, GitEnv> =>
  Effect.map(readOutput(cwd, ['rev-parse', '--show-toplevel']), (stdout) => stdout.trim())

const hashPathOf = (root: string, path: string): Effect.Effect<string, GitCommandFailed, GitEnv> =>
  Effect.map(
    runGit(root, ['hash-object', '--no-filters', '--', path]),
    (ran) => Boolean.match(ran.exitCode === 0, { onTrue: () => ran.stdout.trim(), onFalse: () => '' }),
  )

const hashPathsOf = (
  root: string,
  paths: ReadonlyArray<string>,
): Effect.Effect<ReadonlyArray<string>, GitCommandFailed, GitEnv> =>
  Effect.gen(function*() {
    if (paths.length === 0) return []
    const ran = yield* runGit(root, ['hash-object', '--no-filters', '--stdin-paths'], `${paths.join('\n')}\n`)
    const lines = ran.stdout.split('\n').map((line) => line.trim()).filter((line) => line.length > 0)
    const fallback = (): Effect.Effect<ReadonlyArray<string>, GitCommandFailed, GitEnv> =>
      Effect.forEach(paths, (path) => hashPathOf(root, path))
    return yield* Boolean.match(ran.exitCode === 0, {
      onTrue: () =>
        Boolean.match(lines.length === paths.length, { onTrue: () => Effect.succeed(lines), onFalse: fallback }),
      onFalse: fallback,
    })
  })

const sourceDigestOf = (input: GitSourceDigestInput): Effect.Effect<string, GitCommandFailed, GitEnv> =>
  Effect.gen(function*() {
    const root = yield* toplevelOf(input.cwd)
    const ordered = [...input.paths].sort()
    const digests = yield* hashPathsOf(root, ordered)
    const digest = yield* Digest.Digest
    return yield* digest.digestHex(
      Digest.sha256,
      encoder.encode(digestInputOf(Arr.zip(ordered, digests).map(([path, digest]) => [path, digest] as const))),
    )
  })

const changedSince = (input: GitDiffInput): Effect.Effect<GitDiffResult, GitDiffError, GitEnv> =>
  Effect.gen(function*() {
    const base = yield* resolveBase(input)
    const position = yield* readPosition(input.cwd)
    const hunks = yield* readHunks(input.cwd, base, position.cwdFromRoot)
    const untrackedFiles = yield* readUntracked(input.cwd)
    return { ref: input.ref, base, head: position.head, hunks, untrackedFiles }
  })

export class GitDiff extends Context.Service<GitDiff, GitDiffShape>()(
  '@systemfsoftware/stryker-js/git-diff.service/GitDiff',
) {
  static readonly layer: Layer.Layer<
    GitDiff,
    never,
    ChildProcessSpawner.ChildProcessSpawner | Digest.Digest | Path.Path
  > = Layer
    .effect(
      GitDiff,
      Effect.gen(function*() {
        const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
        const digestService = yield* Digest.Digest
        const path = yield* Path.Path
        const spawning = <A, E>(effect: Effect.Effect<A, E, GitEnv>): Effect.Effect<A, E> =>
          Effect.scoped(
            effect.pipe(
              Effect.provideService(ChildProcessSpawner.ChildProcessSpawner, spawner),
              Effect.provideService(Digest.Digest, digestService),
              Effect.provideService(Path.Path, path),
            ),
          )
        return {
          changedSince: (input: GitDiffInput) => spawning(changedSince(input)),
          head: (cwd: string) => spawning(readHead(cwd)),
          toplevel: (cwd: string) => spawning(toplevelOf(cwd)),
          sourceDigest: (input: GitSourceDigestInput) => spawning(sourceDigestOf(input)),
        }
      }),
    )
}
