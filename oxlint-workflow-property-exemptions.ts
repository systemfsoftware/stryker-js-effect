// Only workflow-property-subject and workflow-property-draws-command are off, and only for these existing test files.
// This list only gets shorter. Converting a file deletes its line.
export const workflowPropertyRuleExemptions = [
  'packages/stryker-js-instrumenter/src/__tests__/arid-code.workflow.property.test.ts',
  'packages/stryker-js-instrumenter/src/__tests__/directive-decode.workflow.property.test.ts',
  'packages/stryker-js-instrumenter/src/__tests__/fold-rule.workflow.property.test.ts',
  'packages/stryker-js-instrumenter/src/__tests__/plan-mutants.workflow.property.test.ts',
  'packages/stryker-js-instrumenter/src/__tests__/resolve-format.workflow.property.test.ts',
  'packages/stryker-js-typescript-checker/src/__tests__/admit-importer-shortcut.workflow.property.test.ts',
  'packages/stryker-js-typescript-checker/src/__tests__/answer-type-query.workflow.property.test.ts',
  'packages/stryker-js-typescript-checker/src/__tests__/capture-alias-specifier.workflow.property.test.ts',
  'packages/stryker-js-typescript-checker/src/__tests__/classify-candidate.workflow.property.test.ts',
  'packages/stryker-js-typescript-checker/src/__tests__/classify-context-link.workflow.property.test.ts',
  'packages/stryker-js-typescript-checker/src/__tests__/classify-tce.workflow.property.test.ts',
  'packages/stryker-js-typescript-checker/src/__tests__/conclude-shared-round.workflow.property.test.ts',
  'packages/stryker-js-typescript-checker/src/__tests__/group-mutants.workflow.property.test.ts',
  'packages/stryker-js-typescript-checker/src/__tests__/identify-program.workflow.property.test.ts',
  'packages/stryker-js-typescript-checker/src/__tests__/parse-tsconfig-text.workflow.property.test.ts',
  'packages/stryker-js-typescript-checker/src/__tests__/plan-check-rounds.workflow.property.test.ts',
  'packages/stryker-js-typescript-checker/src/__tests__/plan-diagnostic-batches.workflow.property.test.ts',
  'packages/stryker-js-typescript-checker/src/__tests__/plan-resolution-candidates.workflow.property.test.ts',
  'packages/stryker-js-typescript-checker/src/__tests__/request-affected-files.workflow.property.test.ts',
  'packages/stryker-js-typescript-checker/src/__tests__/resolve-package-exports.workflow.property.test.ts',
  'packages/stryker-js-typescript-checker/src/__tests__/trace-affected-files.workflow.property.test.ts',
] as const

export const workflowPropertyRuleExemptionsFor = (packageRoot: string): ReadonlyArray<string> =>
  workflowPropertyRuleExemptions
    .filter((path) => path.startsWith(`${packageRoot}/`))
    .map((path) => path.slice(packageRoot.length + 1))
