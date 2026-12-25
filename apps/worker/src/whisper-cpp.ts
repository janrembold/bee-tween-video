import fs from 'node:fs/promises';
import path from 'node:path';
import { exists, run } from '@bee/server';

export const WHISPER_CPP_VERSION = '1.7.6';
const REPO = 'https://github.com/ggerganov/whisper.cpp.git';

type Opts = { dir: string; signal?: AbortSignal; log: (line: string) => void };

const works = (cmd: string, args: string[], signal?: AbortSignal) =>
  run(cmd, args, { signal, allowFail: true }).then(
    (r) => r.code === 0,
    () => false,
  );

function missingToolsMessage(missing: string[]): string {
  const mac = process.platform === 'darwin';
  const lines = [`Spracherkennung kann nicht eingerichtet werden, es fehlt: ${missing.join(', ')}.`];
  if (mac && process.arch === 'arm64') lines.push('Empfohlen auf diesem Mac (schneller): „brew install uv“, dann „pnpm setup:python“.');
  if (mac) {
    const steps = [
      ...(missing.includes('cmake') ? ['„brew install cmake“'] : []),
      ...(missing.some((m) => m !== 'cmake') ? ['„xcode-select --install“'] : []),
    ];
    lines.push(`Für whisper.cpp: ${steps.join(' und ')}.`);
  } else lines.push('Bitte über die Paketverwaltung installieren.');
  lines.push('Danach die Synchronisation erneut starten.');
  return lines.join(' ');
}

/** Fresh checkout next to the target, so an interrupted clone never looks like an installation. Models are kept. */
async function clone({ dir, signal }: Opts) {
  const tmp = `${dir}.new`;
  await fs.rm(tmp, { recursive: true, force: true });
  await fs.mkdir(path.dirname(dir), { recursive: true });
  await run('git', ['clone', '--depth', '1', '--branch', `v${WHISPER_CPP_VERSION}`, REPO, tmp], { signal });
  for (const f of await fs.readdir(dir).catch(() => [] as string[])) {
    if (/^ggml-.*\.bin$/.test(f)) await fs.rename(path.join(dir, f), path.join(tmp, f));
  }
  await fs.rm(dir, { recursive: true, force: true });
  await fs.rename(tmp, dir);
}

/**
 * Makes sure a working whisper-cli exists. Unlike installWhisperCpp() from Remotion this repairs a folder left behind
 * by a failed build; Remotion only checks that the folder exists and then crashes the process on spawn.
 */
export async function ensureWhisperCpp(opts: Opts): Promise<void> {
  const { dir, signal, log } = opts;
  const exe = path.join(dir, 'build', 'bin', process.platform === 'win32' ? 'whisper-cli.exe' : 'whisper-cli');
  if ((await exists(exe)) && (await works(exe, ['--help'], signal))) return;
  signal?.throwIfAborted();

  const missing: string[] = [];
  for (const [cmd, name] of [['git', 'git'], ['cmake', 'cmake'], ['cc', 'C-Compiler'], ['make', 'make']] as const) {
    if (!(await works(cmd, ['--version'], signal))) missing.push(name);
  }
  signal?.throwIfAborted();
  if (missing.length) throw new Error(missingToolsMessage(missing));

  const usable =
    (await exists(path.join(dir, '.git'))) && (await works('git', ['-C', dir, 'checkout', '-f', `v${WHISPER_CPP_VERSION}`], signal));
  signal?.throwIfAborted();
  if (!usable) {
    log('whisper.cpp wird geladen');
    await clone(opts);
  }
  log('whisper.cpp wird kompiliert (nur beim ersten Mal)');
  await fs.rm(path.join(dir, 'build'), { recursive: true, force: true });
  await run('cmake', ['-B', 'build', '-DCMAKE_BUILD_TYPE=Release'], { cwd: dir, signal });
  await run('cmake', ['--build', 'build', '--config', 'Release', '--target', 'whisper-cli', '-j', '4'], { cwd: dir, signal });
  if (!(await works(exe, ['--help'], signal))) throw new Error(`whisper.cpp wurde kompiliert, startet aber nicht: ${exe}`);
}

let queue: Promise<unknown> = Promise.resolve();

/** One whisper.cpp job at a time: installation and Remotion's transcribe() both use fixed paths. */
export function withWhisperLock<T>(fn: () => Promise<T>): Promise<T> {
  const next = queue.then(fn);
  queue = next.catch(() => undefined);
  return next;
}
