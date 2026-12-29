import { sourceExports } from '@systemfsoftware/tsdown-config'
import { defineConfig } from 'tsdown'

export default defineConfig({
  entry: {
    index: './src/mod.ts',
    'global-setup': './src/fixtures/global-setup.ts',
  },
  format: 'esm',
  dts: true,
  tsconfig: './tsconfig.build.json',
  exports: sourceExports({ dtsExt: '.d.mts' }),
  clean: true,
  platform: 'node',
  outExtensions: () => ({ js: '.mjs' }),
  define: { 'import.meta.vitest': 'undefined' },
})
