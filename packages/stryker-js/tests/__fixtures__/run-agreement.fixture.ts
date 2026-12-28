import * as Arr from 'effect/Array'
import * as Effect from 'effect/Effect'
import { dual } from 'effect/Function'
import * as Option from 'effect/Option'
import * as S from 'effect/Schema'

import { INCREMENTAL_FILE, type ProjectFiles, REPORT_FILE } from './cli-project.fixture.js'

export interface AgreementHold {
  readonly log: string
  readonly checkpoint: string
  readonly release: string
}

const configOf = (): string =>
  `export default {
  testRunner: 'vm',
  plugins: [],
  reporters: ['json'],
  jsonReporter: { fileName: '${REPORT_FILE}' },
  checkers: [],
  mutate: ['src/**/*.js'],
  coverageAnalysis: 'perTest',
  concurrency: 1,
  cleanTempDir: 'always',
  thresholds: { high: 80, low: 60, break: null },
  incremental: true,
  incrementalFile: '${INCREMENTAL_FILE}',
}
`

const HOLD_HELPER = [
  "import { existsSync, readFileSync } from 'node:fs'",
  '',
  'export const holdWhenCheckpointSettled = (checkpoint, release) => {',
  '  if (existsSync(release)) {',
  '    return',
  '  }',
  '  let settled = false',
  '  try {',
  "    const report = JSON.parse(readFileSync(checkpoint, 'utf8'))",
  '    settled = Object.values(report.files ?? {}).some((file) =>',
  '      (file.mutants ?? []).some((mutant) =>',
  "        mutant.status !== 'Pending' && (mutant.subsumption === undefined || mutant.subsumption === null)",
  '      )',
  '    )',
  '  } catch {',
  '    settled = false',
  '  }',
  '  if (!settled) {',
  '    return',
  '  }',
  '  while (!existsSync(release)) {',
  '    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20)',
  '  }',
  '}',
  '',
].join('\n')

const MATH_TEST = ({ log, checkpoint, release }: AgreementHold): string =>
  [
    "import { appendFileSync } from 'node:fs'",
    "import { expect, test } from 'vitest'",
    "import math from '../src/math.js'",
    "import { holdWhenCheckpointSettled } from './hold.mjs'",
    '',
    `const LOG = ${JSON.stringify(log)}`,
    `const CHECKPOINT = ${JSON.stringify(checkpoint)}`,
    `const RELEASE = ${JSON.stringify(release)}`,
    '',
    "test('adds two numbers', () => {",
    "  appendFileSync(LOG, 'adds two numbers\\n')",
    '  holdWhenCheckpointSettled(CHECKPOINT, RELEASE)',
    '  expect(math.add(1, 2)).toBe(3)',
    '})',
    '',
  ].join('\n')

const SIGN_TEST = ({ checkpoint, release }: AgreementHold): string =>
  [
    "import { expect, test } from 'vitest'",
    "import signModule from '../src/sign.js'",
    "import { holdWhenCheckpointSettled } from './hold.mjs'",
    '',
    `const CHECKPOINT = ${JSON.stringify(checkpoint)}`,
    `const RELEASE = ${JSON.stringify(release)}`,
    '',
    "test('names positive values', () => {",
    '  holdWhenCheckpointSettled(CHECKPOINT, RELEASE)',
    "  expect(signModule.sign(1)).toBe('positive')",
    '})',
    '',
  ].join('\n')

export const agreementProjectFiles = (hold: AgreementHold): ProjectFiles => [
  ['package.json', '{ "type": "commonjs" }\n'],
  ['stryker.config.mjs', configOf()],
  [
    'src/math.js',
    ['function add(left, right) {', '  return left + right;', '}', '', 'module.exports = { add };', '']
      .join('\n'),
  ],
  [
    'src/sign.js',
    [
      'function sign(value) {',
      '  if (value > 0) {',
      "    return 'positive';",
      '  }',
      "  return 'negative';",
      '}',
      '',
      'module.exports = { sign };',
      '',
    ].join('\n'),
  ],
  [
    'src/label.js',
    ['function label() {', "  return 'left' + 'right';", '}', '', 'module.exports = { label };', '']
      .join('\n'),
  ],
  ['test/hold.mjs', HOLD_HELPER],
  ['test/math.test.mjs', MATH_TEST(hold)],
  ['test/sign.test.mjs', SIGN_TEST(hold)],
]

const VerdictReportProbe = S.Struct({
  files: S.Record(
    S.String,
    S.Struct({
      mutants: S.Array(S.Struct({ id: S.String, status: S.String })),
    }),
  ),
})

const EditableMutant = S.StructWithRest(
  S.Struct({ id: S.String, status: S.String }),
  [S.Record(S.String, S.Json)],
)

const EditableFile = S.StructWithRest(
  S.Struct({ mutants: S.Array(EditableMutant) }),
  [S.Record(S.String, S.Json)],
)

const EditableReport = S.StructWithRest(
  S.Struct({ files: S.Record(S.String, EditableFile) }),
  [S.Record(S.String, S.Json)],
)

export interface MutantVerdict {
  readonly file: string
  readonly id: string
  readonly status: string
}

export interface ParsedVerdictReport {
  readonly verdicts: readonly MutantVerdict[]
  readonly duplicateIds: readonly string[]
}

export const parseVerdictReport = (text: string): ParsedVerdictReport => {
  const decoded = Option.getOrThrowWith(
    S.decodeOption(S.fromJsonString(VerdictReportProbe))(text),
    () => new Error('the report is not a decodable mutation report'),
  )
  const verdicts = Object.entries(decoded.files).flatMap(([file, result]) =>
    result.mutants.map((mutant): MutantVerdict => ({ file, id: mutant.id, status: mutant.status }))
  )
  const counts = new Map<string, number>()
  for (const verdict of verdicts) {
    counts.set(verdict.id, (counts.get(verdict.id) ?? 0) + 1)
  }
  const duplicateIds = [...counts.entries()]
    .filter(([, count]) => count > 1)
    .map(([id]) => id)
    .sort()
  return { verdicts, duplicateIds }
}

export type DisagreementKind = 'duplicate' | 'missing' | 'extra' | 'changed'

export interface VerdictDisagreement {
  readonly kind: DisagreementKind
  readonly id: string
  readonly message: string
  readonly referenceStatus?: string | undefined
  readonly candidateStatus?: string | undefined
}

const compareVerdictReportsIn = (
  referenceText: string,
  candidateText: string,
): readonly VerdictDisagreement[] => {
  const reference = parseVerdictReport(referenceText)
  const candidate = parseVerdictReport(candidateText)
  const disagreements: VerdictDisagreement[] = []
  for (const id of reference.duplicateIds) {
    const count = reference.verdicts.filter((verdict) => verdict.id === id).length
    disagreements.push({
      kind: 'duplicate',
      id,
      message: `mutant ${id} is listed ${count} times in the reference report`,
    })
  }
  for (const id of candidate.duplicateIds) {
    const count = candidate.verdicts.filter((verdict) => verdict.id === id).length
    disagreements.push({
      kind: 'duplicate',
      id,
      message: `mutant ${id} is listed ${count} times in the candidate report`,
    })
  }
  const referenceById = new Map(reference.verdicts.map((verdict) => [verdict.id, verdict]))
  const candidateById = new Map(candidate.verdicts.map((verdict) => [verdict.id, verdict]))
  for (const id of [...referenceById.keys()].sort()) {
    const expected = referenceById.get(id)
    if (expected === undefined) {
      continue
    }
    const actual = candidateById.get(id)
    if (actual === undefined) {
      disagreements.push({
        kind: 'missing',
        id,
        message: `mutant ${id} is missing from the candidate report (reference status ${expected.status})`,
        referenceStatus: expected.status,
      })
      continue
    }
    if (actual.status !== expected.status) {
      disagreements.push({
        kind: 'changed',
        id,
        message: `mutant ${id} status changed from ${expected.status} to ${actual.status}`,
        referenceStatus: expected.status,
        candidateStatus: actual.status,
      })
    }
  }
  for (const id of [...candidateById.keys()].sort()) {
    if (!referenceById.has(id)) {
      const actual = candidateById.get(id)
      disagreements.push({
        kind: 'extra',
        id,
        message: `mutant ${id} is extra in the candidate report (candidate status ${actual?.status ?? 'absent'})`,
        candidateStatus: actual?.status,
      })
    }
  }
  return disagreements
}

export const compareVerdictReports: {
  (referenceText: string, candidateText: string): readonly VerdictDisagreement[]
  (candidateText: string): (referenceText: string) => readonly VerdictDisagreement[]
} = dual(2, compareVerdictReportsIn)

export type PlantKind = 'changed' | 'missing' | 'extra' | 'duplicate'

export interface PlantedDisagreement {
  readonly kind: PlantKind
  readonly id: string
  readonly text: string
}

const EXTRA_MUTANT_ID = '0000000000000000'

export const plantReportDisagreement = ({
  reportText,
  kind,
  targetId,
}: {
  readonly reportText: string
  readonly kind: PlantKind
  readonly targetId?: string
}): Effect.Effect<PlantedDisagreement, never> =>
  Effect.gen(function*() {
    const report = Option.getOrThrowWith(
      S.decodeOption(S.fromJsonString(EditableReport))(reportText),
      () => new Error('the report to plant a disagreement in did not decode'),
    )
    const target = Option.getOrThrowWith(
      Arr.head(
        Object.entries(report.files).flatMap(([file, result]) => result.mutants.map((mutant) => ({ file, mutant }))),
      ),
      () => new Error('the report holds no mutant to plant a disagreement against'),
    )
    const id = targetId ?? target.mutant.id
    const extraId = Object.values(report.files)
        .flatMap((result) => result.mutants.map((mutant) => mutant.id))
        .includes(EXTRA_MUTANT_ID)
      ? `${EXTRA_MUTANT_ID.slice(0, 15)}1`
      : EXTRA_MUTANT_ID
    const files = Object.fromEntries(
      Object.entries(report.files).map(([file, result]) => {
        if (file !== target.file) {
          return [file, result]
        }
        if (kind === 'changed') {
          return [
            file,
            {
              ...result,
              mutants: result.mutants.map((mutant) =>
                mutant.id === id
                  ? { ...mutant, status: mutant.status === 'Killed' ? 'Survived' : 'Killed' }
                  : mutant
              ),
            },
          ]
        }
        if (kind === 'missing') {
          return [file, { ...result, mutants: result.mutants.filter((mutant) => mutant.id !== id) }]
        }
        if (kind === 'duplicate') {
          const planted = result.mutants.find((mutant) => mutant.id === id)
          return [
            file,
            { ...result, mutants: [...result.mutants, planted === undefined ? target.mutant : planted] },
          ]
        }
        return [file, { ...result, mutants: [...result.mutants, { id: extraId, status: 'Killed' }] }]
      }),
    )
    const text = yield* S.encodeEffect(S.fromJsonString(EditableReport, { space: 2 }))({ ...report, files })
    return { kind, id: kind === 'extra' ? extraId : id, text }
  }).pipe(Effect.orDie)
