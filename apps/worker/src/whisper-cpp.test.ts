import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ensureWhisperCpp, withWhisperLock } from './whisper-cpp';

let tmp: string;
let bin: string;
const script = (file: string, body: string) => fs.writeFile(file, `#!/bin/sh\n${body}\n`, { mode: 0o755 });

beforeEach(async () => {
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'bee-whisper-'));
  bin = path.join(tmp, 'bin');
  await fs.mkdir(bin);
  for (const c of ['git', 'cc', 'make']) await script(path.join(bin, c), 'exit 0');
  vi.stubEnv('PATH', bin);
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await fs.rm(tmp, { recursive: true, force: true });
});

describe('ensureWhisperCpp', () => {
  it('names the missing tool when the folder exists without a binary', async () => {
    const dir = path.join(tmp, 'whisper.cpp');
    await fs.mkdir(path.join(dir, '.git'), { recursive: true });
    await expect(ensureWhisperCpp({ dir, log: () => {} })).rejects.toThrow(/es fehlt: cmake\./);
  });

  it('builds in an existing folder left by a failed build and keeps the model', async () => {
    const dir = path.join(tmp, 'whisper.cpp');
    await fs.mkdir(path.join(dir, '.git'), { recursive: true });
    await fs.writeFile(path.join(dir, 'ggml-base.bin'), 'model');
    await script(
      path.join(bin, 'cmake'),
      `[ "$1" = --build ] || exit 0\n/bin/mkdir -p build/bin\nprintf '#!/bin/sh\\nexit 0\\n' > build/bin/whisper-cli\n/bin/chmod +x build/bin/whisper-cli`,
    );
    await ensureWhisperCpp({ dir, log: () => {} });
    await fs.access(path.join(dir, 'build/bin/whisper-cli'));
    expect(await fs.readFile(path.join(dir, 'ggml-base.bin'), 'utf8')).toBe('model');
  });
});

it('withWhisperLock runs jobs one after another, also after a failure', async () => {
  const order: string[] = [];
  const a = withWhisperLock(async () => {
    await new Promise((r) => setTimeout(r, 20));
    order.push('a');
    throw new Error('x');
  });
  const b = withWhisperLock(async () => order.push('b'));
  await expect(a).rejects.toThrow('x');
  await b;
  expect(order).toEqual(['a', 'b']);
});
