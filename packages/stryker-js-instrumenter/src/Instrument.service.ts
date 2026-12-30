import { Mutant } from '@systemfsoftware/stryker-js-plugin-interface'
import type * as Digest from 'effect/crypto/Digest'
import * as Effect from 'effect/Effect'
import { dual } from 'effect/Function'
import * as Option from 'effect/Option'
import * as Path from 'effect/Path'
import * as Predicate from 'effect/Predicate'
import * as Result from 'effect/Result'
import * as S from 'effect/Schema'
import { disableTypeChecksCell } from './disable-type-checks.cell.js'
import { coreFormatRegistry } from './Format.js'
import type { FormatRegistry } from './Format.schema.js'
import { instrumentFilesCell } from './instrument-files.cell.js'
import {
  type FileDescription,
  FileSchema,
  type InstrumenterOptions,
  InstrumentError,
  type InstrumentFileSkip,
  InstrumentResult as InstrumentResultSchema,
} from './Instrument.schema.js'

export interface File extends FileDescription {
  name: string
  content: string
}
export interface InstrumentResult {
  files: readonly File[]
  mutants: readonly Mutant.Mutant[]
  skipped: readonly InstrumentFileSkip[]
}

export type { InstrumenterOptions }
export type { InstrumentFileSkip } from './Instrument.schema.js'

type SchemaFile = S.Schema.Type<typeof FileSchema>

const HOST_PATH_SEPARATOR: '/' | '\\' = globalThis.process.platform === 'win32' ? '\\' : '/'

const separatorOf: Effect.Effect<'/' | '\\'> = Effect.map(
  Effect.serviceOption(Path.Path),
  (path) =>
    Option.match(path, {
      onNone: () => HOST_PATH_SEPARATOR,
      onSome: (present): '/' | '\\' => present.sep === '\\' ? '\\' : '/',
    }),
)

const toSchemaFile = (file: File, separator: '/' | '\\'): Result.Result<SchemaFile, InstrumentError> =>
  Result.mapError(
    Mutant.canonicalFileNameOf(file.name, separator),
    (cause) => InstrumentError.make({ message: `Cannot instrument file "${file.name}": ${cause.message}`, cause }),
  ).pipe(Result.map((name): SchemaFile => ({ name, content: file.content, mutate: file.mutate })))

const toSchemaFiles = (
  files: readonly File[],
  separator: '/' | '\\',
): Result.Result<readonly SchemaFile[], InstrumentError> =>
  Result.all(files.map((file) => toSchemaFile(file, separator)))

const instrumentDataFirst = (
  files: readonly File[],
  options: InstrumenterOptions,
  registry: FormatRegistry = coreFormatRegistry,
): Effect.Effect<InstrumentResultSchema, InstrumentError, Digest.Digest> =>
  Effect.flatMap(
    separatorOf,
    (separator) =>
      Effect.flatMap(Effect.fromResult(toSchemaFiles(files, separator)), (schemaFiles) =>
        instrumentFilesCell.run({ files: schemaFiles, options, registry })),
  )

export const instrument: {
  (
    files: readonly File[],
    options: InstrumenterOptions,
    registry?: FormatRegistry,
  ): Effect.Effect<InstrumentResultSchema, InstrumentError, Digest.Digest>
  (
    options: InstrumenterOptions,
    registry?: FormatRegistry,
  ): (files: readonly File[]) => Effect.Effect<InstrumentResultSchema, InstrumentError, Digest.Digest>
} = dual((args: IArguments): boolean => Array.isArray(args[0]), instrumentDataFirst)

const disableTypeChecksDataFirst = (
  file: File,
  registry: FormatRegistry = coreFormatRegistry,
): Effect.Effect<File, InstrumentError> =>
  Effect.flatMap(
    separatorOf,
    (separator) =>
      Effect.flatMap(Effect.fromResult(toSchemaFile(file, separator)), (schemaFile) =>
        disableTypeChecksCell.run({ file: schemaFile, registry }).pipe(
          Effect.map((disabled: S.Schema.Type<typeof FileSchema>): File => ({ ...file, content: disabled.content })),
        )),
  )

export const disableTypeChecks: {
  (file: File, registry?: FormatRegistry): Effect.Effect<File, InstrumentError>
  (registry?: FormatRegistry): (file: File) => Effect.Effect<File, InstrumentError>
} = dual((args: IArguments): boolean => Predicate.hasProperty(args[0], 'content'), disableTypeChecksDataFirst)
