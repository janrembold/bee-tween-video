#!/usr/bin/env node
// Production mode: serves the built studio and runs the job worker. Builds first if needed.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { root, runStep, runTogether } from './lib.mjs';

if (!existsSync(join(root, 'apps/web/.next/BUILD_ID'))) runStep('Studio bauen', 'pnpm', ['--filter', '@bee/web', 'build']);
console.log('Bee Tween Studio: http://127.0.0.1:3210');
runTogether([
  { name: 'web', cmd: 'pnpm', args: ['--filter', '@bee/web', 'start'] },
  { name: 'worker', cmd: 'pnpm', args: ['--filter', '@bee/worker', 'start'] },
]);
