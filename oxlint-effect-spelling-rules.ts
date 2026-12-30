import { defineConfig } from 'oxlint'

// TypeScript 7.1 spelling suggestions: off until the recommended preset drops them.
export const effectSpellingRulesOff = defineConfig({
  overrides: [{
    files: ['**/*'],
    rules: {
      'effecttsgo/missed-pipeable-opportunity': 'off',
      'effecttsgo/option-match-boolean-to-predicate': 'off',
      'effecttsgo/option-match-to-combinator': 'off',
    },
  }],
})
