/**
 * End-to-end workflow on synthetic media: create project -> import audio (tags) -> analysis ->
 * lyrics + tap sync -> preflight -> render a range to MP4 with the original audio -> thumbnail.
 * Rendering needs a browser: Remotion's headless shell (pnpm setup) or BEE_BROWSER_EXECUTABLE.
 * Set BEE_TEST_RENDER=0 to skip the render steps.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bee-int-'));
process.env.BEE_DATA_DIR = path.join(tmp, 'data');

const server = await import('@bee/server');
const core = await import('@bee/core');
const { createContext } = await import('../../apps/worker/src/context');
const { runAnalyzeAudio } = await import('../../apps/worker/src/handlers/analyze');
const { runRender, runThumbnail } = await import('../../apps/worker/src/handlers/render');

const media = path.join(tmp, 'media');
const renderEnabled = process.env.BEE_TEST_RENDER !== '0';

function ffmpeg(args: string[]) {
  execFileSync('ffmpeg', ['-v', 'error', '-y', ...args]);
}

async function runJob(type: 'analyze-audio' | 'render' | 'thumbnail', slug: string, params: Record<string, unknown>, fn: (c: ReturnType<typeof createContext>) => Promise<Record<string, unknown>>) {
  const job = await server.enqueueJob({ type, projectSlug: slug, label: type, params });
  const ctx = createContext(job);
  try {
    return await fn(ctx);
  } finally {
    await ctx.dispose();
  }
}

beforeAll(() => {
  fs.mkdirSync(media, { recursive: true });
  // Near-silent test audio with tags (AAC in M4A) and a WAV variant.
  ffmpeg(['-f', 'lavfi', '-i', 'sine=frequency=220:duration=12', '-af', 'volume=0.05', '-ar', '44100', '-ac', '2', '-metadata', 'title=Placeholder Song', '-metadata', 'artist=Bee Tween', '-metadata', 'album=Test Album', '-c:a', 'aac', '-b:a', '128k', path.join(media, 'song.m4a')]);
  ffmpeg(['-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-t', '5', path.join(media, 'silence.wav')]);
  ffmpeg(['-f', 'lavfi', '-i', 'color=c=0x3b2a1e:s=1600x900:d=1', '-frames:v', '1', path.join(media, 'bg.jpg')]);
  fs.writeFileSync(path.join(media, 'lyrics.txt'), '[Verse]\nLorem ipsum dolor sit\nAmet consectetur, adipiscing\n[Chorus]\nTen quiet days to live\n');
});

afterAll(() => {
  if (!process.env.BEE_KEEP_TMP) fs.rmSync(tmp, { recursive: true, force: true });
});

describe('full workflow', () => {
  let slug = '';

  it('creates a project and imports audio with metadata', async () => {
    const p = await server.createProject({ title: 'Untitled' });
    slug = p.slug;
    const r = await server.importIntoProject(slug, path.join(media, 'song.m4a'), 'song.m4a');
    expect(r.kind).toBe('audio');
    expect(r.project.title).toBe('Placeholder Song');
    expect(r.project.album).toBe('Test Album');
    expect(r.project.audio?.codec).toBe('aac');
    expect(r.project.durationMs).toBeGreaterThan(11_900);
    expect(r.project.durationMs).toBeLessThan(12_200);
    // Original file copied unchanged
    const original = fs.readFileSync(path.join(media, 'song.m4a'));
    const copied = fs.readFileSync(path.join(server.projectDir(slug), r.project.audio!.path));
    expect(Buffer.compare(original, copied)).toBe(0);
    const jobs = await server.listJobs({ projectSlug: slug });
    expect(jobs.some((j) => j.type === 'analyze-audio' && j.status === 'queued')).toBe(true);
  });

  it('analyses the audio (waveform, activity)', async () => {
    const result = await runJob('analyze-audio', slug, {}, runAnalyzeAudio);
    expect(result.peaks).toBeGreaterThan(1000);
    const wf = JSON.parse(fs.readFileSync(path.join(server.projectDir(slug), 'analysis/waveform.json'), 'utf8'));
    expect(wf.resolution).toBe(100);
  });

  it('imports lyrics, applies tap sync and passes preflight', async () => {
    await server.importIntoProject(slug, path.join(media, 'bg.jpg'), 'bg.jpg');
    const r = await server.importIntoProject(slug, path.join(media, 'lyrics.txt'), 'lyrics.txt');
    expect(r.project.lyrics.map((l) => l.text)).toEqual(['Lorem ipsum dolor sit', 'Amet consectetur, adipiscing', 'Ten quiet days to live']);
    expect(r.project.sections.map((s) => s.kind)).toEqual(['verse', 'chorus']);
    const p = r.project;
    p.lyrics = core.applyTaps(p.lyrics, p.lyrics.map((l, i) => ({ lineId: l.id, atMs: 1500 + i * 3000 })), { durationMs: p.durationMs });
    const saved = await server.saveProject(slug, p, { snapshot: true });
    expect(fs.readFileSync(path.join(server.projectDir(slug), 'lyrics/lyrics.srt'), 'utf8')).toContain('00:00:01,500 --> ');
    const issues = core.runPreflight(saved, { existingFiles: await server.projectFiles(slug), availableFonts: new Set(['Cormorant Garamond']) }, [core.EXPORT_PRESETS[0]!]);
    expect(core.hasBlockingIssues(issues)).toBe(false);
    expect((await server.listHistory(slug)).length).toBeGreaterThan(0);
  });

  it.runIf(renderEnabled)('renders a time range to MP4 with the original audio', { timeout: 300_000 }, async () => {
    const result = await runJob('render', slug, { profileId: 'youtube-1080p', range: { startMs: 1000, endMs: 4000 } }, runRender);
    const out = path.join(server.projectDir(slug), String(result.file));
    expect(fs.existsSync(out)).toBe(true);
    expect(path.basename(out)).toMatch(/^Bee Tween - Placeholder Song \(Official Lyric Video\) \[1s-4s\]\.mp4$/);
    const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_streams', '-show_format', out]).toString());
    const v = probe.streams.find((s: { codec_type: string }) => s.codec_type === 'video');
    const a = probe.streams.find((s: { codec_type: string }) => s.codec_type === 'audio');
    expect([v.width, v.height, v.codec_name]).toEqual([1920, 1080, 'h264']);
    expect(a.codec_name).toBe('aac');
    expect(Number(a.sample_rate)).toBe(48000);
    expect(Math.abs(Number(probe.format.duration) - 3)).toBeLessThan(0.15);
  });

  it.runIf(renderEnabled)('renders a thumbnail', { timeout: 120_000 }, async () => {
    const result = await runJob('thumbnail', slug, { atMs: 2000 }, runThumbnail);
    expect(fs.existsSync(path.join(server.projectDir(slug), String(result.file)))).toBe(true);
  });

  it.runIf(renderEnabled)('renders a 1280x720 YouTube thumbnail with the title', { timeout: 120_000 }, async () => {
    const result = await runJob('thumbnail', slug, { atMs: 6000, mode: 'youtube' }, runThumbnail);
    const file = path.join(server.projectDir(slug), String(result.file));
    expect(file).toMatch(/YouTube Thumbnail\.jpg$/);
    if (process.env.BEE_KEEP_THUMB) fs.copyFileSync(file, process.env.BEE_KEEP_THUMB);
    const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_streams', file]).toString());
    expect([probe.streams[0].width, probe.streams[0].height]).toEqual([1280, 720]);
  });

  it('measures loudness during analysis without touching the audio', async () => {
    const { project } = await server.loadProject(slug);
    expect(project.analysis?.loudness?.integratedLufs).toBeLessThan(-20);
  });

  it('duplicates, renames and archives the project', async () => {
    const copy = await server.duplicateProject(slug, 'Placeholder Copy');
    expect(copy.slug).toBe('placeholder-copy');
    const renamed = await server.renameProject(copy.slug, 'Renamed Song');
    expect(renamed.slug).toBe('renamed-song');
    const archive = await server.exportArchive(renamed.slug);
    expect(fs.statSync(archive).size).toBeGreaterThan(1000);
    const list = await server.listProjects();
    expect(list.map((p) => p.slug).sort()).toEqual([slug, 'renamed-song'].sort());
  });

  it('rejects path traversal', () => {
    expect(() => server.resolveInside('/a/b', '../c')).toThrow();
    expect(() => server.projectDir('../etc')).toThrow();
  });
});
