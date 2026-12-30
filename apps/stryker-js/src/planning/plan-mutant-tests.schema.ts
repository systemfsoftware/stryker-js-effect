import core from '@systemfsoftware/stryker-js-mutant-core'
import { TestRunner } from '@systemfsoftware/stryker-js-plugin-interface'

export type PlanMutantTestsRequest = Parameters<typeof core.plan_mutant_tests>[0]
export type PlanMutantTestsReply = ReturnType<typeof core.plan_mutant_tests>

export const planMutantTestsCore = (request: PlanMutantTestsRequest): PlanMutantTestsReply =>
  core.plan_mutant_tests(request)

export type TestId = TestRunner.TestId
export const testIdOf = (text: string): TestId => TestRunner.TestId.make(text)
