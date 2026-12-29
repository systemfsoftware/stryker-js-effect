#!/usr/bin/env -S deno run --config=scripts/deno.json --allow-read=. --allow-env --allow-run=pnpm

import { workspaceRoots } from './workspace-config.ts'

console.log(workspaceRoots().join(' '))
