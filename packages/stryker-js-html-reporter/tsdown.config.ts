import { sourceExports, tsgoDts } from '@systemfsoftware/tsdown-config'
import { defineConfig } from 'tsdown'

export default defineConfig({
  entry: {
    index: './src/mod.ts',
  },
  format: 'esm',
  sourcemap: true,
  dts: tsgoDts,
  tsconfig: './tsconfig.build.json',
  exports: sourceExports({ dtsExt: '.d.mts' }),

  clean: true,
  define: { 'import.meta.vitest': 'undefined' },
})
