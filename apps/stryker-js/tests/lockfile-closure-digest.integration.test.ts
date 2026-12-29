import { NodeFileSystem, NodePath } from '@effect/platform-node'
import { Gherkin, Given, it, makeFeature, Then, When } from '@systemfsoftware/effect-gherkin-spec'
import * as Effect from 'effect/Effect'
import * as Layer from 'effect/Layer'

import {
  fixtureTextOf,
  FROZEN_LOCKFILE_PROJECTS,
  liveLockfileText,
  lockfileFirstRuns,
  lockfileRepositoryWorkspace,
  lockfileSecondRunOutcomes,
  lockfileSecondRunOutcomesBaked,
  lockfileSingleProjectWorkspace,
  mutatedProjects,
  ORACLE_PROJECTS,
  oracleWorkspaceOf,
  PACKAGE_LOCK_BEFORE,
  PNPM_IMPORTER_MISSING_BEFORE,
  PNPM_UNPARSEABLE_BEFORE,
  pnpmTwoDocumentAfter,
  pnpmTwoDocumentBefore,
  type ProjectOutcome,
  reserializedInReverseOf,
  type SecondRun,
  type Workspace,
} from './__fixtures__/lockfile-closure.fixture.js'

const Feature = makeFeature({ it })

const filePorts = Layer.mergeAll(NodeFileSystem.layer, NodePath.layer)

const outcomeOf = (second: SecondRun, fallbacks: ReadonlyArray<string> = []): ProjectOutcome => ({
  completed: true,
  second,
  fallbacks,
})

const everyProject = <A>(projects: ReadonlyArray<string>, outcome: A): Readonly<Record<string, A>> =>
  Object.fromEntries(projects.map((project) => [project, outcome]))

const withFileEdited = (workspace: Workspace, file: string, edit: (text: string) => string): Workspace => ({
  ...workspace,
  [file]: edit(workspace[file] ?? ''),
})

const repositoryWorkspaceOf = (lockfile: string, projects: ReadonlyArray<string>) =>
  lockfileRepositoryWorkspace({ lockfile, projects })

const singleProjectWorkspaceOf = (lockfileName: string, lockfile: string) =>
  lockfileSingleProjectWorkspace({ lockfileName, lockfile })

const secondRunOutcomesOf = (before: Workspace, after: Workspace, projects: ReadonlyArray<string>) =>
  lockfileSecondRunOutcomes({ before, after, projects })

const secondRunOutcomesOfBaked = (
  group: Parameters<typeof lockfileSecondRunOutcomesBaked>[0]['group'],
  after: Workspace,
  projects: ReadonlyArray<string>,
) => lockfileSecondRunOutcomesBaked({ group, after, projects })

const firstRunsOf = (
  workspace: Workspace,
  projects: ReadonlyArray<string>,
): ReturnType<typeof lockfileFirstRuns> => lockfileFirstRuns({ workspace, projects })

Feature('Keeping saved verdicts across lockfile edits outside a project dependencies')
  .withLayer(filePorts)
  .live('the scenarios drive the real engine over staged workspaces on the host filesystem')
  .body(({ scenario }) => {
    scenario(
      'A lockfile edit that adds a package no mutated project depends on keeps every mutated project verdicts',
      Gherkin.Do.pipe(
        Given(
          'the repository lockfile before and after a new test package was added, and the projects the frozen lockfiles record',
        )(
          'locks',
          () =>
            Effect.all({
              before: fixtureTextOf('real/pnpm-lock.56426ca94.yaml'),
              after: fixtureTextOf('real/pnpm-lock.ec9dcf63c.yaml'),
              projects: Effect.succeed(FROZEN_LOCKFILE_PROJECTS),
            }),
        ),
        When('each mutated project runs once on the older lockfile and again on the newer one')(
          'outcomes',
          (s) =>
            secondRunOutcomesOf(
              repositoryWorkspaceOf(s.locks.before, s.locks.projects),
              repositoryWorkspaceOf(s.locks.after, s.locks.projects),
              s.locks.projects,
            ),
        ),
        Then('every mutated project reuses its saved verdicts and no run falls back to the whole lockfile')((
          s,
          expect,
        ) => expect(s.outcomes).toEqual(everyProject(s.locks.projects, outcomeOf('keptVerdicts')))),
      ),
    )

    scenario(
      'A dependency upgrade in one project re-tests that project and keeps the other project verdicts',
      Gherkin.Do.pipe(
        Given('a workspace lockfile and its successor where only project a upgrades a dependency')(
          'workspaces',
          () => Effect.all({ before: oracleWorkspaceOf('base'), after: oracleWorkspaceOf('x-bumped') }),
        ),
        When('projects a and b run once on each lockfile')(
          'outcomes',
          (s) => secondRunOutcomesOfBaked('base-ab', s.workspaces.after, ORACLE_PROJECTS),
        ),
        Then('project a re-tests its mutants and project b reuses its verdicts')((s, expect) =>
          expect(s.outcomes).toEqual({ a: outcomeOf('refusedForRunInputs'), b: outcomeOf('keptVerdicts') })
        ),
      ),
    )

    scenario(
      'A re-packed local tarball re-tests only the project that depends on it',
      Gherkin.Do.pipe(
        Given('a workspace lockfile and its successor where the tarball b installs was re-packed')(
          'workspaces',
          () => Effect.all({ before: oracleWorkspaceOf('base'), after: oracleWorkspaceOf('tgz-repacked') }),
        ),
        When('projects a and b run once on each lockfile')(
          'outcomes',
          (s) => secondRunOutcomesOfBaked('base-ab', s.workspaces.after, ORACLE_PROJECTS),
        ),
        Then('project b re-tests its mutants and project a reuses its verdicts')((s, expect) =>
          expect(s.outcomes).toEqual({ a: outcomeOf('keptVerdicts'), b: outcomeOf('refusedForRunInputs') })
        ),
      ),
    )

    scenario(
      'A root development dependency upgrade re-tests every project',
      Gherkin.Do.pipe(
        Given('a workspace lockfile and its successor where the root importer upgrades a dev dependency')(
          'workspaces',
          () => Effect.all({ before: oracleWorkspaceOf('base'), after: oracleWorkspaceOf('root-dev-bumped') }),
        ),
        When('projects a and b run once on each lockfile')(
          'outcomes',
          (s) => secondRunOutcomesOfBaked('base-ab', s.workspaces.after, ORACLE_PROJECTS),
        ),
        Then('both projects re-test their mutants')((s, expect) =>
          expect(s.outcomes).toEqual(everyProject(ORACLE_PROJECTS, outcomeOf('refusedForRunInputs')))
        ),
      ),
    )

    scenario(
      'Every lockfile key form pnpm writes resolves without falling back to the whole lockfile',
      Gherkin.Do.pipe(
        Given('the oracle workspace with aliased, peer-suffixed, patched, tarball and linked dependencies')(
          'workspace',
          () => oracleWorkspaceOf('base'),
        ),
        When('every oracle project runs twice on the same lockfile')(
          'outcomes',
          (s) => secondRunOutcomesOfBaked('base-abc', s.workspace, ['a', 'b', 'c']),
        ),
        Then('every project reuses its verdicts and no run falls back to the whole lockfile')((s, expect) =>
          expect(s.outcomes).toEqual(everyProject(['a', 'b', 'c'], outcomeOf('keptVerdicts')))
        ),
      ),
    )

    scenario(
      'Re-serializing the lockfile in another key order keeps every project verdicts',
      Gherkin.Do.pipe(
        Given('the oracle lockfile and the same lockfile written with every key order reversed')(
          'workspaces',
          () =>
            Effect.gen(function*() {
              const base = yield* oracleWorkspaceOf('base')
              const reversed = yield* reserializedInReverseOf(base['pnpm-lock.yaml'] ?? '')
              return { before: base, after: { ...base, 'pnpm-lock.yaml': reversed } }
            }),
        ),
        When('projects a and b run once on each lockfile')(
          'outcomes',
          (s) => secondRunOutcomesOfBaked('base-ab', s.workspaces.after, ORACLE_PROJECTS),
        ),
        Then('both projects reuse their verdicts')((s, expect) =>
          expect(s.outcomes).toEqual(everyProject(ORACLE_PROJECTS, outcomeOf('keptVerdicts')))
        ),
      ),
    )

    scenario(
      'Any edit to a package-lock.json re-tests its project without a fallback warning',
      Gherkin.Do.pipe(
        Given('an npm project whose package-lock.json gains an unrelated package')('workspaces', () =>
          Effect.succeed({
            before: singleProjectWorkspaceOf('package-lock.json', PACKAGE_LOCK_BEFORE),
            after: singleProjectWorkspaceOf(
              'package-lock.json',
              '{ "name": "root", "lockfileVersion": 3, "requires": true, "packages": { "node_modules/x": { "version": "1.0.0" } } }\n',
            ),
          })),
        When('the project runs once on each lockfile')(
          'outcomes',
          (s) => secondRunOutcomesOfBaked('package-lock', s.workspaces.after, ['a']),
        ),
        Then('the project re-tests its mutants and nothing warns')((s, expect) =>
          expect(s.outcomes).toEqual({ a: outcomeOf('refusedForRunInputs') })
        ),
      ),
    )

    scenario(
      'An unparseable pnpm lockfile is digested whole and every run names the reason',
      Gherkin.Do.pipe(
        Given('a pnpm-lock.yaml that cannot be parsed, edited into different unparseable text')(
          'workspaces',
          () =>
            Effect.succeed({
              before: singleProjectWorkspaceOf('pnpm-lock.yaml', PNPM_UNPARSEABLE_BEFORE),
              after: singleProjectWorkspaceOf('pnpm-lock.yaml', 'importers: [[\n'),
            }),
        ),
        When('the project runs once on each lockfile')(
          'outcomes',
          (s) => secondRunOutcomesOfBaked('pnpm-unparseable', s.workspaces.after, ['a']),
        ),
        Then('the project re-tests its mutants and the only fallback reason is LockfileUnparseable')((s, expect) =>
          expect(s.outcomes).toEqual({ a: outcomeOf('refusedForRunInputs', ['LockfileUnparseable']) })
        ),
      ),
    )

    scenario(
      'A pnpm lockfile ending in the pnpm environment document is still digested by its project document',
      Gherkin.Do.pipe(
        Given('a two-document pnpm-lock.yaml with the environment document last, edited only in that document')(
          'workspaces',
          () =>
            Effect.succeed({
              before: singleProjectWorkspaceOf('pnpm-lock.yaml', pnpmTwoDocumentBefore),
              after: singleProjectWorkspaceOf('pnpm-lock.yaml', pnpmTwoDocumentAfter),
            }),
        ),
        When('the project runs once on each lockfile')(
          'outcomes',
          (s) => secondRunOutcomesOfBaked('pnpm-two-doc', s.workspaces.after, ['a']),
        ),
        Then('the project reuses its saved verdicts and nothing warns')((s, expect) =>
          expect(s.outcomes).toEqual({ a: outcomeOf('keptVerdicts') })
        ),
      ),
    )

    scenario(
      'A pnpm lockfile with no importer for the project is digested whole and every run names the reason',
      Gherkin.Do.pipe(
        Given('a valid pnpm-lock.yaml that records only the root importer, edited elsewhere')(
          'workspaces',
          () =>
            Effect.succeed({
              before: singleProjectWorkspaceOf('pnpm-lock.yaml', PNPM_IMPORTER_MISSING_BEFORE),
              after: singleProjectWorkspaceOf(
                'pnpm-lock.yaml',
                "lockfileVersion: '9.0'\nsettings:\n  autoInstallPeers: true\nimporters:\n  .: {}\n",
              ),
            }),
        ),
        When('the project runs once on each lockfile')(
          'outcomes',
          (s) => secondRunOutcomesOfBaked('importer-missing', s.workspaces.after, ['a']),
        ),
        Then('the project re-tests its mutants and the only fallback reason is ImporterMissing')((s, expect) =>
          expect(s.outcomes).toEqual({ a: outcomeOf('refusedForRunInputs', ['ImporterMissing']) })
        ),
      ),
    )

    scenario(
      'Changing a hoisting setting in pnpm-workspace.yaml re-tests every project',
      Gherkin.Do.pipe(
        Given('the oracle workspace and the same workspace switched to the hoisted node linker')(
          'workspaces',
          () =>
            Effect.map(oracleWorkspaceOf('base'), (base) => ({
              before: base,
              after: withFileEdited(base, 'pnpm-workspace.yaml', (text) => `${text}nodeLinker: hoisted\n`),
            })),
        ),
        When('projects a and b run once on each workspace')(
          'outcomes',
          (s) => secondRunOutcomesOfBaked('base-ab', s.workspaces.after, ORACLE_PROJECTS),
        ),
        Then('both projects re-test their mutants')((s, expect) =>
          expect(s.outcomes).toEqual(everyProject(ORACLE_PROJECTS, outcomeOf('refusedForRunInputs')))
        ),
      ),
    )

    scenario(
      'An unparseable pnpm-workspace.yaml is digested whole and names the reason',
      Gherkin.Do.pipe(
        Given('the oracle workspace and the same workspace with an unparseable pnpm-workspace.yaml')(
          'workspaces',
          () =>
            Effect.map(oracleWorkspaceOf('base'), (base) => ({
              before: base,
              after: { ...base, 'pnpm-workspace.yaml': 'packages: [\n' },
            })),
        ),
        When('projects a and b run once on each workspace')(
          'outcomes',
          (s) => secondRunOutcomesOfBaked('base-ab', s.workspaces.after, ORACLE_PROJECTS),
        ),
        Then('both projects re-test their mutants and the only fallback reason is InstallSettingsUnparseable')((
          s,
          expect,
        ) =>
          expect(s.outcomes).toEqual(
            everyProject(ORACLE_PROJECTS, outcomeOf('refusedForRunInputs', ['InstallSettingsUnparseable'])),
          )
        ),
      ),
    )

    scenario(
      'The repository lockfile is digested by closure for every mutated project',
      Gherkin.Do.pipe(
        Given('the repository lockfile and the projects the mutation workflow grades, as they stand in this checkout')(
          'repository',
          () => Effect.all({ lockfile: liveLockfileText, projects: mutatedProjects }),
        ),
        When('each mutated project runs once against it')(
          'runs',
          (s) =>
            firstRunsOf(repositoryWorkspaceOf(s.repository.lockfile, s.repository.projects), s.repository.projects),
        ),
        Then(
          'every run completes and no project falls back to the whole lockfile; a listed reason code means pnpm wrote a ref form the grammar misses: regenerate the oracle with `pnpm --filter @systemfsoftware/stryker-js fixtures:lockfile-oracle`, then fix the grammar its pins expose',
        )((s, expect) =>
          expect(s.runs).toEqual(everyProject(s.repository.projects, { completed: true, fallbacks: [] }))
        ),
      ),
    )
  })
