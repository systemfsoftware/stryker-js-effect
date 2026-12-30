import type { Checker } from '@systemfsoftware/stryker-js-plugin-interface'
import * as Arr from 'effect/Array'
import * as Boolean from 'effect/Boolean'
import * as Duration from 'effect/Duration'
import * as Effect from 'effect/Effect'
import * as Fiber from 'effect/Fiber'
import * as FileSystem from 'effect/FileSystem'
import * as HashMap from 'effect/HashMap'
import * as Option from 'effect/Option'
import * as Order from 'effect/Order'
import type * as Path from 'effect/Path'
import * as Ref from 'effect/Ref'

export const COMPILERS = ['typescript', 'tsrs'] as const
export type CompilerChoice = typeof COMPILERS[number]

export interface Verdict {
  readonly status: string
  readonly diagnostic: string
}

export type Verdicts = Readonly<Record<string, Verdict>>

export const verdictsOf = (input: {
  readonly ids: ReadonlyArray<string>
  readonly results: HashMap.HashMap<string, Checker.CheckResult>
}): Verdicts =>
  Object.fromEntries(
    Arr.map(input.ids, (id) => [
      id,
      Option.match(HashMap.get(input.results, id), {
        onNone: (): Verdict => ({ status: 'missing', diagnostic: '' }),
        onSome: (result): Verdict => ({
          status: result.status,
          diagnostic: result.status === 'passed' ? '' : result.reason,
        }),
      }),
    ]),
  )

export const assertSameVerdicts = (input: {
  readonly left: { readonly compiler: string; readonly verdicts: Verdicts }
  readonly right: { readonly compiler: string; readonly verdicts: Verdicts }
}): Effect.Effect<void> => {
  const { left, right } = input
  const ids = Arr.sort(
    Arr.dedupe([...Object.keys(left.verdicts), ...Object.keys(right.verdicts)]),
    Order.String,
  )
  const differences = Arr.filter(
    Arr.map(ids, (id) => {
      const leftVerdict = left.verdicts[id] ?? { status: 'missing', diagnostic: '' }
      const rightVerdict = right.verdicts[id] ?? { status: 'missing', diagnostic: '' }
      return [id, leftVerdict, rightVerdict] as const
    }),
    ([, leftVerdict, rightVerdict]) => leftVerdict.status !== rightVerdict.status,
  )
  return Arr.match(differences, {
    onEmpty: () => Effect.void,
    onNonEmpty: (mismatches) =>
      Effect.die(
        `compiler verdicts differ:\n${
          Arr.map(mismatches, ([id, leftVerdict, rightVerdict]) => {
            const leftDiagnostic = leftVerdict.diagnostic === '' ? '' : ` (diagnostic: ${leftVerdict.diagnostic})`
            const rightDiagnostic = rightVerdict.diagnostic === '' ? '' : ` (diagnostic: ${rightVerdict.diagnostic})`
            return `mutant ${id}: ${left.compiler}=${leftVerdict.status}${leftDiagnostic} vs ${right.compiler}=${rightVerdict.status}${rightDiagnostic}`
          }).join('\n')
        }`,
      ),
  })
}

interface ProcEntry {
  readonly pid: number
  readonly ppid: number
  readonly rssBytes: number
}

const numericPidOf = (name: string): Option.Option<number> => {
  const parsed = Number(name)
  return /^\d+$/u.test(name) && Number.isFinite(parsed) ? Option.some(parsed) : Option.none()
}

const statusFieldOf = (text: string, name: string): Option.Option<string> => {
  const prefix = `${name}:`
  return Arr.findFirst(
    text.split('\n'),
    (line) => line.startsWith(prefix),
  ).pipe(Option.map((line) => line.slice(prefix.length).trim()))
}

const bytesOfKb = (value: Option.Option<string>): number =>
  Option.match(value, {
    onNone: () => 0,
    onSome: (text) => {
      const parsed = Number.parseInt(text, 10)
      return Number.isFinite(parsed) ? parsed * 1024 : 0
    },
  })

const descendantsOf = (entries: ReadonlyArray<ProcEntry>, rootPid: number): ReadonlyArray<ProcEntry> => {
  const byParent = new Map<number, ReadonlyArray<ProcEntry>>()
  for (const entry of entries) {
    const current = byParent.get(entry.ppid) ?? []
    byParent.set(entry.ppid, [...current, entry])
  }
  const found: Array<ProcEntry> = []
  let frontier = [rootPid]
  while (frontier.length > 0) {
    const children = Arr.flatten(Arr.map(frontier, (pid) => byParent.get(pid) ?? []))
    found.push(...children)
    frontier = Arr.map(children, (entry) => entry.pid)
  }
  return found
}

const readDescendantRssBytes: Effect.Effect<number, never, FileSystem.FileSystem | Path.Path> = Effect.gen(function*() {
  const fs = yield* FileSystem.FileSystem
  const names = yield* fs.readDirectory('/proc').pipe(Effect.orElseSucceed(() => []))
  const pids = Arr.getSomes(Arr.map(names, numericPidOf))
  const entries = yield* Effect.forEach(
    pids,
    (pid) =>
      Effect.map(Effect.option(fs.readFileString(`/proc/${pid}/status`)), (text) =>
        Option.map(text, (status) => ({
          pid,
          ppid: Option.match(statusFieldOf(status, 'PPid'), {
            onNone: () => 0,
            onSome: (value) => {
              const parsed = Number.parseInt(value, 10)
              return Number.isFinite(parsed) ? parsed : 0
            },
          }),
          rssBytes: bytesOfKb(statusFieldOf(status, 'VmRSS')),
        }))),
  )
  return Arr.reduce(
    descendantsOf(Arr.getSomes(entries), globalThis.process.pid),
    0,
    (total, entry) => total + entry.rssBytes,
  )
}).pipe(Effect.orElseSucceed(() => 0))

export const withCompilerMetrics = <A, E, R>(input: {
  readonly compiler: CompilerChoice
  readonly label: string
  readonly effect: Effect.Effect<A, E, R>
}): Effect.Effect<A, E, R | FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function*() {
    const peakBytes = yield* Ref.make(0)
    const sampler = yield* Effect.forkScoped(
      Effect.forever(
        readDescendantRssBytes.pipe(
          Effect.tap((bytes) => Ref.update(peakBytes, (best) => Math.max(best, bytes))),
          Effect.andThen(Effect.sleep('25 millis')),
        ),
      ),
    )
    const [elapsed, value] = yield* Effect.timed(input.effect)
    yield* Fiber.interrupt(sampler)
    const peak = yield* Ref.get(peakBytes)
    const wallMs = Math.round(Duration.toMillis(elapsed))
    const memory = Boolean.match(peak === 0, {
      onTrue: () => 'unavailable',
      onFalse: () => `${(peak / (1024 * 1024)).toFixed(1)}MiB`,
    })
    yield* Effect.sync(() =>
      globalThis.process.stdout.write(
        `typescript-checker compiler metrics compiler=${input.compiler} ${input.label} wallMs=${wallMs} peakMemory=${memory}\n`,
      )
    )
    return value
  }).pipe(Effect.scoped)
