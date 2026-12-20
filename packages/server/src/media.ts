import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { parseFile } from 'music-metadata';
import { z } from 'zod';
import type { AudioAsset } from '@bee/core';
import { writeFileAtomic, writeJsonAtomic, sha256File } from './fs-utils';
import { HttpError } from './paths';
import { ffmpegPath, ffprobePath, run } from './proc';

export const AUDIO_EXTENSIONS = ['wav', 'flac', 'mp3', 'm4a', 'aac', 'aif', 'aiff'] as const;
export const IMAGE_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp'] as const;
export const VIDEO_EXTENSIONS = ['mp4', 'mov', 'webm'] as const;
export const FONT_EXTENSIONS = ['ttf', 'otf', 'woff', 'woff2'] as const;

export const extOf = (name: string) => path.extname(name).slice(1).toLowerCase();

export function classifyUpload(name: string): 'audio' | 'image' | 'video' | 'font' | 'lyrics' | null {
  const e = extOf(name);
  if ((AUDIO_EXTENSIONS as readonly string[]).includes(e)) return 'audio';
  if ((IMAGE_EXTENSIONS as readonly string[]).includes(e)) return 'image';
  if ((VIDEO_EXTENSIONS as readonly string[]).includes(e)) return 'video';
  if ((FONT_EXTENSIONS as readonly string[]).includes(e)) return 'font';
  if (['txt', 'srt', 'lrc', 'vtt', 'json'].includes(e)) return 'lyrics';
  return null;
}

const ProbeSchema = z.object({
  streams: z.array(
    z.object({
      codec_type: z.string().optional(),
      codec_name: z.string().optional(),
      sample_rate: z.string().optional(),
      channels: z.number().optional(),
      bit_rate: z.string().optional(),
      width: z.number().optional(),
      height: z.number().optional(),
      duration: z.string().optional(),
    }),
  ),
  format: z.object({ duration: z.string().optional(), bit_rate: z.string().optional(), format_name: z.string().optional() }),
});
export type Probe = z.infer<typeof ProbeSchema>;

export async function ffprobe(file: string): Promise<Probe> {
  const { stdout } = await run(ffprobePath(), ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file]);
  return ProbeSchema.parse(JSON.parse(stdout));
}

/** Reads technical info and tags. Never modifies the file. */
export async function analyzeAudioFile(file: string): Promise<Omit<AudioAsset, 'path' | 'originalName' | 'coverPath'> & { cover?: { data: Uint8Array; format: string } }> {
  const probe = await ffprobe(file);
  const stream = probe.streams.find((s) => s.codec_type === 'audio');
  if (!stream) throw new HttpError(400, 'Die Datei enthält keine Audiospur.');
  const durationSec = Number(stream.duration ?? probe.format.duration ?? 0);
  if (!Number.isFinite(durationSec) || durationSec <= 0) throw new HttpError(400, 'Dauer der Audiodatei nicht lesbar.');
  let tags: AudioAsset['tags'] = {};
  let cover: { data: Uint8Array; format: string } | undefined;
  try {
    const meta = await parseFile(file, { duration: false, skipCovers: false });
    const c = meta.common;
    tags = {
      ...(c.artist ? { artist: c.artist } : {}),
      ...(c.title ? { title: c.title } : {}),
      ...(c.album ? { album: c.album } : {}),
      ...(c.year ? { year: c.year } : {}),
      ...(c.trackNumber ? { track: c.trackNumber } : {}),
    };
    const pic = c.picture?.[0];
    if (pic) cover = { data: pic.data, format: pic.format };
  } catch {
    // Tags are optional.
  }
  const bitrate = Number(stream.bit_rate ?? probe.format.bit_rate ?? NaN);
  return {
    sha256: await sha256File(file),
    format: extOf(file),
    codec: stream.codec_name,
    durationMs: Math.round(durationSec * 1000),
    sampleRate: Number(stream.sample_rate ?? 44100),
    channels: stream.channels ?? 2,
    ...(Number.isFinite(bitrate) ? { bitrate: Math.round(bitrate) } : {}),
    tags,
    ...(cover ? { cover } : {}),
  };
}

export async function probeImage(file: string): Promise<{ width: number; height: number }> {
  const probe = await ffprobe(file);
  const s = probe.streams.find((x) => x.width && x.height);
  if (!s?.width || !s.height) throw new HttpError(400, 'Bildgröße nicht lesbar.');
  return { width: s.width, height: s.height };
}

/** Decodes audio to mono float32 at `rate` Hz (temporary in-memory copy; the original stays untouched). */
export function decodeMono(file: string, rate: number, signal?: AbortSignal): Promise<Float32Array> {
  return new Promise((resolve, reject) => {
    const child = spawn(ffmpegPath(), ['-v', 'error', '-i', file, '-ac', '1', '-ar', String(rate), '-f', 'f32le', '-'], { stdio: ['ignore', 'pipe', 'pipe'] });
    const chunks: Buffer[] = [];
    let err = '';
    signal?.addEventListener('abort', () => child.kill('SIGTERM'), { once: true });
    child.stdout.on('data', (d: Buffer) => chunks.push(d));
    child.stderr.on('data', (d: Buffer) => (err += d.toString()));
    child.on('error', reject);
    child.on('close', (code) => {
      if (code !== 0) return reject(new Error(`ffmpeg decode failed: ${err.slice(-1000)}`));
      const buf = Buffer.concat(chunks);
      const aligned = new Float32Array(buf.byteLength / 4);
      new Uint8Array(aligned.buffer).set(buf.subarray(0, aligned.length * 4));
      resolve(aligned);
    });
  });
}

export type Waveform = {
  version: 1;
  sampleRate: number;
  /** Peaks per second. */
  resolution: number;
  durationMs: number;
  /** Interleaved [min, max] per bucket, scaled to -127..127. */
  peaks: number[];
  /** RMS loudness in dBFS per 100 ms. */
  loudness: number[];
};

export function computeWaveform(samples: Float32Array, sampleRate: number, resolution = 100): Waveform {
  const bucket = Math.max(1, Math.round(sampleRate / resolution));
  const n = Math.ceil(samples.length / bucket);
  const peaks: number[] = new Array(n * 2);
  let globalMax = 1e-6;
  for (let i = 0; i < samples.length; i++) globalMax = Math.max(globalMax, Math.abs(samples[i]!));
  for (let b = 0; b < n; b++) {
    let min = 0;
    let max = 0;
    const end = Math.min(samples.length, (b + 1) * bucket);
    for (let i = b * bucket; i < end; i++) {
      const v = samples[i]!;
      if (v < min) min = v;
      if (v > max) max = v;
    }
    peaks[b * 2] = Math.round((min / globalMax) * 127);
    peaks[b * 2 + 1] = Math.round((max / globalMax) * 127);
  }
  const win = Math.round(sampleRate / 10);
  const loudness: number[] = [];
  for (let s = 0; s < samples.length; s += win) {
    let sum = 0;
    const end = Math.min(samples.length, s + win);
    for (let i = s; i < end; i++) sum += samples[i]! * samples[i]!;
    const rms = Math.sqrt(sum / Math.max(1, end - s));
    loudness.push(Math.round(20 * Math.log10(Math.max(rms, 1e-6)) * 10) / 10);
  }
  return { version: 1, sampleRate, resolution, durationMs: Math.round((samples.length / sampleRate) * 1000), peaks, loudness };
}

/**
 * Finds regions above a loudness threshold relative to the track's loud parts.
 * On a separated vocal stem this approximates "singing"; on a full mix it only finds silence.
 */
export function detectActivity(loudnessDb: number[], opts: { stepMs?: number; relativeDb?: number; minGapMs?: number; minRegionMs?: number } = {}) {
  const step = opts.stepMs ?? 100;
  const sorted = [...loudnessDb].sort((a, b) => a - b);
  const p90 = sorted[Math.floor(sorted.length * 0.9)] ?? -20;
  const threshold = p90 - (opts.relativeDb ?? 24);
  const regions: { startMs: number; endMs: number }[] = [];
  let start = -1;
  loudnessDb.forEach((db, i) => {
    if (db >= threshold && start < 0) start = i;
    if ((db < threshold || i === loudnessDb.length - 1) && start >= 0) {
      regions.push({ startMs: start * step, endMs: (db < threshold ? i : i + 1) * step });
      start = -1;
    }
  });
  const merged: typeof regions = [];
  for (const r of regions) {
    const last = merged[merged.length - 1];
    if (last && r.startMs - last.endMs < (opts.minGapMs ?? 700)) last.endMs = r.endMs;
    else merged.push({ ...r });
  }
  return merged.filter((r) => r.endMs - r.startMs >= (opts.minRegionMs ?? 300));
}

export async function writeWaveform(audioFile: string, outFile: string, signal?: AbortSignal): Promise<Waveform> {
  const rate = 8000;
  const samples = await decodeMono(audioFile, rate, signal);
  const wf = computeWaveform(samples, rate);
  await writeJsonAtomic(outFile, wf);
  return wf;
}

/** Saves an embedded cover picture next to the audio. */
export async function saveCover(cover: { data: Uint8Array; format: string }, dir: string): Promise<string> {
  const ext = cover.format.includes('png') ? 'png' : cover.format.includes('webp') ? 'webp' : 'jpg';
  const file = path.join(dir, `embedded-cover.${ext}`);
  await writeFileAtomic(file, cover.data);
  return file;
}

/** 16 kHz mono WAV working copy for transcription (cached by hash). */
export async function makeAnalysisWav(source: string, target: string, signal?: AbortSignal): Promise<string> {
  try {
    await fs.access(target);
    return target;
  } catch {
    await fs.mkdir(path.dirname(target), { recursive: true });
    const tmp = `${target}.tmp.wav`;
    await run(ffmpegPath(), ['-v', 'error', '-y', '-i', source, '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', tmp], { signal });
    await fs.rename(tmp, target);
    return target;
  }
}

export type LoudnessResult = { integratedLufs: number; truePeakDbtp?: number; rangeLu?: number };

/** Parses the summary that FFmpeg's ebur128 filter prints at the end. */
export function parseEbur128Summary(stderr: string): LoudnessResult | null {
  const idx = stderr.lastIndexOf('Summary:');
  const text = idx >= 0 ? stderr.slice(idx) : stderr;
  const num = (re: RegExp) => {
    const m = text.match(re);
    return m ? Number(m[1]) : undefined;
  };
  const integratedLufs = num(/I:\s*(-?[\d.]+|-inf)\s*LUFS/);
  if (integratedLufs === undefined || !Number.isFinite(integratedLufs)) return null;
  const truePeakDbtp = num(/True peak:[\s\S]*?Peak:\s*(-?[\d.]+)\s*dBFS/);
  const rangeLu = num(/LRA:\s*(-?[\d.]+)\s*LU\b/);
  return { integratedLufs, ...(truePeakDbtp !== undefined && Number.isFinite(truePeakDbtp) ? { truePeakDbtp } : {}), ...(rangeLu !== undefined ? { rangeLu } : {}) };
}

/** Measures integrated loudness (EBU R128) and true peak. Reads the file only. */
export async function measureLoudness(audioFile: string, signal?: AbortSignal): Promise<LoudnessResult | null> {
  const r = await run(ffmpegPath(), ['-hide_banner', '-nostats', '-i', audioFile, '-map', '0:a:0', '-af', 'ebur128=peak=true', '-f', 'null', '-'], { ...(signal ? { signal } : {}) });
  return parseEbur128Summary(r.stderr);
}
