import { sourceExports, tsgoDts } from '@systemfsoftware/tsdown-config'
import { defineConfig } from 'tsdown'

const internalArtifacts = ['instrument-worker']
const exports = { ...sourceExports({ dtsExt: '.d.mts' }), exclude: internalArtifacts }

export default defineConfig({
  entry: {
    index: './src/mod.ts',
    preload: './src/preload.ts',
    'instrument-worker': './src/instrument-worker.ts',
  },
  format: 'esm',
  dts: tsgoDts,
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
