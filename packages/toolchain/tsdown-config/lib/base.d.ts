export declare const SOURCE_CONDITION: '@systemfsoftware/source'
export declare const tsgoDts: {
  readonly generator: 'tsgo'
  readonly tsgo: { readonly path: string }
}
export declare const typesPathFor: (dtsExt: string, mjsPath: string) => string
export type ExportEntry = string | { [key: string]: string | undefined; default: string }
export declare const withSourceFirst: (entry: ExportEntry, dtsExt: string) => ExportEntry
export declare const sourceExports: (options?: { dtsExt?: string; documents?: readonly string[] }) => {
  devExports: string
  customExports: (exports: Record<string, any>) => Record<string, any>
}
