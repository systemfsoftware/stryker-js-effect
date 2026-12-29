import { sourceExports } from '@systemfsoftware/tsdown-config'
import { defineConfig } from 'tsdown'

export default defineConfig({
  entry: {
    index: './src/mod.ts',
    preload: './src/preload.ts',
    loader: './src/loader.ts',
    'global-setup': './src/global-setup.ts',
    setup: './src/setup.ts',
  },
  format: 'esm',
  dts: true,
  tsconfig: './tsconfig.build.json',
  exports: sourceExports({ dtsExt: '.d.mts' }),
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
