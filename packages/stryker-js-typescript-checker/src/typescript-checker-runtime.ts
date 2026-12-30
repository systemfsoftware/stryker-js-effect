import { Cell } from '@systemfsoftware/effect-cell-types'
import { SpanTaxonomy } from '@systemfsoftware/stryker-js-cli-contract'
import { ErrorText } from '@systemfsoftware/stryker-js-instrumenter'
import { Checker, Mutant, type Options, TypeQuery } from '@systemfsoftware/stryker-js-plugin-interface'
import * as Arr from 'effect/Array'
import * as Boolean from 'effect/Boolean'
import * as Context from 'effect/Context'
import * as Digest from 'effect/crypto/Digest'
import * as Effect from 'effect/Effect'
import * as FileSystem from 'effect/FileSystem'
import * as HashMap from 'effect/HashMap'
import * as Layer from 'effect/Layer'
import * as Match from 'effect/Match'
import * as Option from 'effect/Option'
import * as Path from 'effect/Path'
import * as ChildProcessSpawner from 'effect/process/ChildProcessSpawner'
import type { Diagnostic } from 'typescript/async'
import type { CheckMutantsAnswer } from './check-mutants.workflow.js'
import { checkCell } from './Checker.cell.js'
import { CheckMutantsCommand } from './Checker.schema.js'
import { CheckerRuntime } from './CheckerRuntime.service.js'
import { type CompilerError, DryRunCompileErrors } from './Compiler.schema.js'
import { make as makeCompilerBlueprint } from './ts-compiler.blueprint.js'
import { compilerOf, describeDiagnostics, groups, init, programDigest, type TSCompiler } from './ts-compiler.handle.js'
import { TypeScriptCompiler } from './ts-compiler.service.js'
import * as TypeQueryTsgo from './type-query.handle.js'

type CheckEvent = CheckMutantsAnswer[number]

const refuse = (
  options: {
    readonly mutantIds: readonly Mutant.MutantId[]
    readonly cause: CompilerError | DryRunCompileErrors
  },
): Checker.CheckerFailed =>
  Checker.CheckerFailed.make({
    checkerName: 'typescript',
    mutantIds: options.mutantIds,
    cause: Option.getOrElse(Option.map(ErrorText.errorTextOf(options.cause), (rendered) => rendered.text), () => ''),
  })

const toCheckResult = (event: CheckEvent): Checker.CheckResult =>
  Match.value(event).pipe(
    Match.tag('MutantPassed', () => ({ status: 'passed' as const })),
    Match.tag('MutantFailed', (failed) => ({ status: 'compileError' as const, reason: failed.reason })),
    Match.tag('MutantIgnored', (ignored) => ({ status: 'ignored' as const, reason: ignored.reason })),
    Match.exhaustive,
  )

const checkResultsOf = (events: ReadonlyArray<CheckEvent>): HashMap.HashMap<string, Checker.CheckResult> =>
  HashMap.fromIterable(Arr.map(events, (event) => [event.id, toCheckResult(event)] as const))

export const make: (
  compiler: TSCompiler,
) => Effect.Effect<Checker.Checker['Service'], Checker.CheckerFailed, Digest.Digest> = Effect
  .fn(SpanTaxonomy.Spans.typescriptCheckerRuntimeMakeChecker.name)(function*(
    compiler: TSCompiler,
  ): Effect.fn.Return<Checker.Checker['Service'], Checker.CheckerFailed, Digest.Digest> {
    const verify = Cell.provideContext(checkCell, Context.make(TypeScriptCompiler, compiler))
    const digestService = yield* Digest.Digest

    const createErrorText = (errors: readonly Diagnostic[]) =>
      Effect.map(
        describeDiagnostics(compiler, errors),
        (diagnostics) => diagnostics.map((entry) => entry.rendered).join('\n'),
      )

    const service: Checker.Checker['Service'] = {
      init: init(compiler).pipe(
        Effect.mapError((cause) => refuse({ mutantIds: [], cause })),
        Effect.flatMap((errors) =>
          Boolean.match(errors.length === 0, {
            onTrue: () => Effect.void,
            onFalse: () =>
              createErrorText(errors).pipe(
                Effect.map((text) =>
                  refuse({
                    mutantIds: [],
                    cause: DryRunCompileErrors.make({ text }),
                  })
                ),
                Effect.flatMap(Effect.fail),
              ),
          })
        ),
      ),

      check: (mutants) =>
        verify.run(CheckMutantsCommand.make({ mutants: [...mutants] })).pipe(
          Effect.map((events) => checkResultsOf(events)),
          Effect.withSpan(SpanTaxonomy.Spans.typescriptCheckerCheck.name, {
            attributes: { 'stryker.mutants.count': mutants.length },
          }),
        ),

      group: (mutants) => groups([...mutants]),

      digest: programDigest(compiler).pipe(
        Effect.provideService(Digest.Digest, digestService),
        Effect.mapError((cause) => refuse({ mutantIds: [], cause })),
      ),
    }

    yield* service.init
    return service
  })

export const layer = (
  options: Options.StrykerOptions,
): Layer.Layer<
  CheckerRuntime | TypeScriptCompiler,
  never,
  Digest.Digest | FileSystem.FileSystem | Path.Path | ChildProcessSpawner.ChildProcessSpawner
> =>
  Layer.effect(
    CheckerRuntime,
    Effect.gen(function*() {
      const compiler = yield* TypeScriptCompiler
      const digest = yield* Digest.Digest
      const checker = yield* make(compiler).pipe(
        Effect.provideService(Digest.Digest, digest),
        Effect.catchCause((cause) => Effect.fail(cause)),
        Effect.cached,
      )
      const scope = yield* Effect.scope
      const typeQuery = yield* Effect.cached(
        Layer.buildWithScope(TypeQueryTsgo.layerFor(compilerOf(compiler)), scope).pipe(
          Effect.map(Context.get(TypeQuery.TypeQuery)),
        ),
      )
      return CheckerRuntime.of({
        checker,
        capabilities: { typeQuery: TypeQuery.TypeQueryVersion.literals },
        typeQuery,
      })
    }),
  ).pipe(Layer.provideMerge(makeCompilerBlueprint(options).layer(TypeScriptCompiler)))
