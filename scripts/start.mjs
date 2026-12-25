#!/usr/bin/env node
// Normal use: brings packages and build up to date (after a git pull, for example), then runs app and worker.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { root, runStep, runTogether } from './lib.mjs';

runStep('Pakete prüfen', 'pnpm', ['install', '--prefer-offline']);

const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard', 'apps/web', 'packages', 'pnpm-lock.yaml'], { cwd: root, encoding: 'utf8' })
  .split('\n')
  .filter((f) => f && !f.endsWith('next-env.d.ts') && existsSync(join(root, f)));
const hash = createHash('sha256');
for (const f of files.sort()) hash.update(f).update(readFileSync(join(root, f)));
const version = hash.digest('hex');
const stamp = join(root, 'apps/web/.next/bee-version');
if (!existsSync(stamp) || readFileSync(stamp, 'utf8') !== version) {
  runStep('App bauen', 'pnpm', ['--filter', '@bee/web', 'build']);
  writeFileSync(stamp, version);
}

console.log('\nBee Tween: http://127.0.0.1:3210');
runTogether([
  { name: 'web', cmd: 'pnpm', args: ['--filter', '@bee/web', 'start'] },
  { name: 'worker', cmd: 'pnpm', args: ['--filter', '@bee/worker', 'start'] },
]);
