/**
 * The whole way on synthetic media: song from files, synchronisation (with a prepared transcript),
 * export. Rendering needs Remotion's browser (pnpm setup) or BEE_BROWSER_EXECUTABLE.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bee-int-'));
process.env.BEE_DATA_DIR = path.join(tmp, 'data');

const server = await import('@bee/server');
const { createContext } = await import('../../apps/worker/src/context');
const { runSync } = await import('../../apps/worker/src/sync');
const { runRender } = await import('../../apps/worker/src/render');

const ffmpeg = (...args: string[]) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args]);
const probe = (file: string) => JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-of', 'json', '-show_streams', '-show_format', file]).toString());
const upload = (slug: string, name: string) => server.addFile(slug, name, fs.readFileSync(path.join(tmp, name)));

async function runJob(type: 'sync' | 'render', slug: string, fn: typeof runSync) {
  const ctx = createContext(await server.enqueueJob(type, slug));
  try {
    await fn(ctx);
    return ctx.job;
  } finally {
    await ctx.dispose();
  }
}

let slug = '';

beforeAll(() => {
  ffmpeg('-f', 'lavfi', '-i', 'sine=frequency=220:duration=4', '-ac', '2', '-metadata', 'title=Placeholder Song', path.join(tmp, 'song.mp3'));
  ffmpeg('-f', 'lavfi', '-i', 'color=c=0x3b6a8e:s=900x900', '-frames:v', '1', path.join(tmp, 'bg.png'));
  fs.writeFileSync(path.join(tmp, 'lyrics.txt'), '[Verse]\nYou are here\nStay now\n');
});
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

it('creates a song from files', async () => {
  slug = (await server.createSong('song')).slug;
  await upload(slug, 'song.mp3');
  await upload(slug, 'bg.png');
  const song = await upload(slug, 'lyrics.txt');
  expect(song).toMatchObject({ title: 'Placeholder Song', artist: 'Bee Tween', image: 'assets/images/bg.png' });
  expect(song.lines.map((l) => l.text)).toEqual(['You are here', 'Stay now']);
  expect(probe(path.join(server.songDir(slug), (await server.previewAudio(song))!)).streams[0].codec_name).toBe('pcm_s16le');
});

it('synchronises the lyrics and keeps times when only other lines change', async () => {
  const { audio } = await server.loadSong(slug);
  const words = [['You', 0, 1500], ['are', 1500, 1700], ['here', 1700, 2000], ['Stay', 2000, 3000], ['now', 3000, 3400]].map(([text, startMs, endMs]) => ({ text, startMs, endMs }));
  await server.writeJsonAtomic(path.join(server.cacheDir(), 'transcripts', `${audio!.sha256.slice(0, 16)}-mlx-whisper-large-v3-turbo-mix-en.json`), { words });
  await runJob('sync', slug, runSync);
  expect((await server.loadSong(slug)).lines).toMatchObject([{ startMs: 1120, endMs: 2000 }, { startMs: 2560, endMs: 3400 }]);
  const edited = await server.setLyrics(slug, 'You are here\nStay now please');
  expect(edited.lines.map((l) => l.startMs)).toEqual([1120, 0]);
});

it('exports the video with the original sound', { timeout: 300_000 }, async () => {
  const job = await runJob('render', slug, runRender);
  expect(job.file).toBe('exports/Bee Tween - Placeholder Song (Official Lyric Video).mp4');
  const file = path.join(server.songDir(slug), job.file!);
  const info = probe(file);
  expect(info.streams.map((s: { codec_name: string }) => s.codec_name)).toEqual(['h264', 'aac']);
  expect([info.streams[0].width, info.streams[0].height]).toEqual([1920, 1080]);
  expect(Math.abs(Number(info.format.duration) - 4)).toBeLessThan(0.2);
  // The square picture covers the whole frame: its blue is visible at both edges, half way up.
  for (const x of [2, 1916]) {
    const [r, , b] = execFileSync('ffmpeg', ['-v', 'error', '-ss', '3.8', '-i', file, '-frames:v', '1', '-vf', `crop=2:2:${x}:500,scale=1:1`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']);
    expect(b! - r!).toBeGreaterThan(30);
  }
});

it('refuses paths outside a song', () => {
  expect(() => server.resolveInside('/a/b', '../c')).toThrow();
  expect(() => server.songDir('../etc')).toThrow();
});
