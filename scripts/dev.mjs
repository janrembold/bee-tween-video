#!/usr/bin/env node
// Development: app and worker, both restart on changes.
import { runStep, runTogether } from './lib.mjs';

runStep('Pakete prüfen', 'pnpm', ['install', '--prefer-offline']);
console.log('\nBee Tween (Entwicklung): http://127.0.0.1:3210');
runTogether([
  { name: 'web', cmd: 'pnpm', args: ['--filter', '@bee/web', 'dev'] },
  { name: 'worker', cmd: 'pnpm', args: ['--filter', '@bee/worker', 'dev'] },
]);
