import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bundle } from '@remotion/bundler';
import { cacheDir, exists } from '@bee/server';

const here = path.dirname(fileURLToPath(import.meta.url));
export const repoRoot = path.resolve(here, '../../..');
const entryPoint = path.join(repoRoot, 'packages/compositions/src/entry.ts');
const publicDir = path.join(repoRoot, 'packages/compositions/public');

async function sourceHash(): Promise<string> {
  const h = createHash('sha256');
  for (const pkg of ['core', 'layout', 'compositions']) {
    const dir = path.join(repoRoot, 'packages', pkg, 'src');
    for (const f of (await fs.readdir(dir, { recursive: true })).sort()) {
      const full = path.join(dir, f);
      const st = await fs.stat(full);
      if (st.isFile()) h.update(f + st.size + st.mtimeMs);
    }
  }
  return h.digest('hex').slice(0, 16);
}

let current: { hash: string; serveUrl: string } | null = null;

/** Bundles the compositions once per source version (webpack, outside of Next.js). */
export async function getServeUrl(log: (s: string) => void = () => {}): Promise<string> {
  const hash = await sourceHash();
  if (current?.hash === hash) return current.serveUrl;
  const outDir = path.join(cacheDir(), 'remotion-bundle', hash);
  if (!(await exists(path.join(outDir, 'index.html')))) {
    log('Bundling Remotion compositions…');
    await fs.mkdir(path.dirname(outDir), { recursive: true });
    await bundle({ entryPoint, publicDir, outDir, onProgress: (p) => p % 25 === 0 && log(`bundle ${p}%`) });
  }
  current = { hash, serveUrl: outDir };
  return outDir;
}

/** Browser to use: env override, else Remotion's own headless shell (downloaded by `pnpm setup`). */
export function browserExecutable(): string | null {
  return process.env.BEE_BROWSER_EXECUTABLE ?? null;
}

/** VideoToolbox on macOS; on other platforms hardware encoding is only used when explicitly enabled. */
export function hardwareFor(wanted: 'disable' | 'if-possible' | 'required'): 'disable' | 'if-possible' | 'required' {
  if (wanted === 'disable') return 'disable';
  if (process.platform === 'darwin') return wanted;
  return process.env.BEE_ALLOW_NVENC === '1' ? wanted : 'disable';
}

/** Parallel frame rendering: leave headroom for the UI and analysis. */
export function defaultConcurrency(): number {
  return Math.max(1, Math.min(16, Math.floor(os.availableParallelism() * 0.75)));
}
