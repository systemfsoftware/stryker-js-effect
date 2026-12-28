#!/usr/bin/env -S deno run --config=scripts/deno.json --allow-read=.

import { workspaceRoots } from './workspace-config.ts'

console.log(workspaceRoots().join(' '))
