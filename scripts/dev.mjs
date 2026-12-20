#!/usr/bin/env node
// Development: Next.js dev server and the job worker (restarts on changes), bound to 127.0.0.1.
import { runTogether } from './lib.mjs';

console.log('Bee Tween Studio (dev): http://127.0.0.1:3210');
runTogether([
  { name: 'web', cmd: 'pnpm', args: ['--filter', '@bee/web', 'dev'] },
  { name: 'worker', cmd: 'pnpm', args: ['--filter', '@bee/worker', 'dev'] },
]);
