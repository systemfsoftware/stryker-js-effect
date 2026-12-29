import { sourceExports } from '@systemfsoftware/tsdown-config'
import { defineConfig } from 'tsdown'

const internalArtifacts = ['instrument-worker']
const exports = { ...sourceExports({ dtsExt: '.d.mts' }), exclude: internalArtifacts }

export default defineConfig({
  entry: {
    index: './src/mod.ts',
    preload: './src/preload.ts',
    'instrument-worker': './src/instrument-worker.ts',
    'global-setup': './src/global-setup.ts',
    setup: './src/setup.ts',
  },
  format: 'esm',
  dts: true,
  tsconfig: './tsconfig.build.json',
  exports,
  clean: true,
  platform: 'node',
  outExtensions: () => ({ js: '.mjs' }),
  define: { 'import.meta.vitest': 'undefined' },
  deps: {
    neverBundle: [/^vitest$/, /^@systemfsoftware\/vitest$/],
    alwaysBundle: [/./],
    onlyImport: [/^node:/, 'vitest', '@systemfsoftware/vitest'],
    onlyBundle: false,
  },
})
