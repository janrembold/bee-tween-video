import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { videoFileName, videoProps } from '@bee/core';
import { cacheDir, exists, ffmpegPath, loadSong, previewAudio, run, songDir } from '@bee/server';
import { bundle } from '@remotion/bundler';
import { makeCancelSignal, renderMedia, selectComposition } from '@remotion/renderer';
import type { JobContext } from './context';
import { startFileServer } from './file-server';

export const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

async function sourceHash(): Promise<string> {
  const hash = createHash('sha256');
  for (const dir of ['packages/core', 'packages/compositions']) {
    const files = (await fs.readdir(path.join(repoRoot, dir, 'src'))).sort().map((f) => `src/${f}`);
    for (const f of ['package.json', ...files]) hash.update(f).update(await fs.readFile(path.join(repoRoot, dir, f)));
  }
  return hash.digest('hex').slice(0, 16);
}

let bundling: Promise<string> | null = null;

/** Bundles the composition once per source version, fonts included. */
export function getServeUrl(): Promise<string> {
  bundling ??= (async () => {
    const outDir = path.join(cacheDir(), 'remotion-bundle', await sourceHash());
    if (await exists(path.join(outDir, 'index.html'))) return outDir;
    const tmp = `${outDir}.${process.pid}`;
    await fs.mkdir(path.dirname(outDir), { recursive: true });
    await bundle({ entryPoint: path.join(repoRoot, 'packages/compositions/src/entry.tsx'), outDir: tmp });
    await fs.rename(tmp, outDir);
    return outDir;
  })().catch((e) => {
    bundling = null;
    throw e;
  });
  return bundling;
}

/** Renders the video without sound and then adds the original audio, so it is converted at most once. */
export async function runRender(ctx: JobContext): Promise<void> {
  const song = await loadSong(ctx.job.slug);
  if (!song.audio) throw new Error('Es fehlt noch die Audiodatei.');
  const dir = songDir(song.slug);
  ctx.progress(0, 'Video wird vorbereitet');
  const preview = await previewAudio(song);
  const serveUrl = await getServeUrl();
  const files = await startFileServer(dir);
  const silent = path.join(dir, 'cache', `${ctx.job.id}.mp4`);
  try {
    const url = (rel: string | null) => rel && `${files.url}/${rel.split('/').map(encodeURIComponent).join('/')}`;
    const inputProps = videoProps(song, { audioUrl: url(preview), imageUrl: url(song.image) });
    const browserExecutable = process.env.BEE_BROWSER_EXECUTABLE ?? null;
    const composition = await selectComposition({ serveUrl, id: 'LyricVideo', inputProps, browserExecutable });
    const { cancelSignal, cancel } = makeCancelSignal();
    ctx.signal.addEventListener('abort', cancel, { once: true });
    await renderMedia({
      serveUrl,
      composition,
      inputProps,
      browserExecutable,
      codec: 'h264',
      videoBitrate: '12M',
      hardwareAcceleration: process.platform === 'darwin' ? 'if-possible' : 'disable',
      concurrency: Math.max(1, Math.min(12, Math.floor(os.availableParallelism() * 0.75))),
      muted: true,
      outputLocation: silent,
      cancelSignal,
      onProgress: ({ progress }) => ctx.progress(progress * 0.97, 'Video wird erstellt'),
    });

    await fs.mkdir(path.join(dir, 'exports'), { recursive: true });
    const file = `exports/${videoFileName(song)}`;
    const tmp = path.join(dir, 'cache', `${ctx.job.id}-final.mp4`);
    const audio = song.audio.codec === 'aac' ? ['-c:a', 'copy'] : ['-c:a', 'aac', '-b:a', '320k', '-ar', '48000'];
    await run(ffmpegPath(), ['-v', 'error', '-y', '-i', silent, '-i', path.join(dir, song.audio.path), '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy', ...audio, '-movflags', '+faststart', tmp], { signal: ctx.signal });
    await fs.rename(tmp, path.join(dir, file));
    ctx.job.file = file;
  } finally {
    await fs.rm(silent, { force: true });
    await files.close();
  }
}
