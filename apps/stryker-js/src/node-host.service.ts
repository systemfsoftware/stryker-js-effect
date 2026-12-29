import * as Context from 'effect/Context'

export interface NodeHostShape {
  readonly nodeMajor: string
  readonly argv1: string
  readonly execPath: string
  readonly builtinModules: readonly string[]
  readonly cwd: () => string
  readonly chdir: (directory: string) => void
  readonly packageManifestPath: (specifier: string, anchor: string) => string | undefined
  readonly resolveSpecifier: (specifier: string, anchor: string) => string
}

export class NodeHost extends Context.Service<NodeHost, NodeHostShape>()(
  '@systemfsoftware/stryker-js/node-host.service/NodeHost',
) {}
