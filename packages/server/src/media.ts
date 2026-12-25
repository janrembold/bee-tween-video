import fs from 'node:fs/promises';
import path from 'node:path';
import { parseFile } from 'music-metadata';
import { exists, sha256File } from './fs-utils';
import { HttpError } from './paths';
import { ffmpegPath, ffprobePath, run } from './proc';

export type FileKind = 'audio' | 'image' | 'lyrics';

const EXTENSIONS: Record<FileKind, RegExp> = {
  audio: /\.(wav|flac|mp3|m4a|aac|aiff?)$/i,
  image: /\.(jpe?g|png|webp)$/i,
  lyrics: /\.(txt|lrc|srt|vtt)$/i,
};

export function fileKind(name: string): FileKind {
  const kind = (Object.keys(EXTENSIONS) as FileKind[]).find((k) => EXTENSIONS[k].test(name));
  if (!kind) throw new HttpError(400, `Dateityp nicht unterstützt: ${name}`);
  return kind;
}

/** Technical info, title tag and embedded cover. Only reads the file. */
export async function probeAudio(file: string) {
  const { stdout } = await run(ffprobePath(), ['-v', 'error', '-of', 'json', '-show_format', '-show_streams', '-select_streams', 'a:0', file]);
  const info = JSON.parse(stdout) as { streams?: { codec_name?: string; duration?: string }[]; format?: { duration?: string } };
  const stream = info.streams?.[0];
  const seconds = Number(stream?.duration ?? info.format?.duration);
  if (!stream || !(seconds > 0)) throw new HttpError(400, 'Die Datei enthält keine lesbare Audiospur.');
  const tags = await parseFile(file).then((m) => m.common, () => null); // tags are optional
  const cover = tags?.picture?.[0];
  return { durationMs: Math.round(seconds * 1000), codec: stream.codec_name, sha256: await sha256File(file), title: tags?.title, cover };
}

/** Converts audio once and keeps the result. The original is never changed. */
export async function convertAudio(source: string, target: string, args: string[], signal?: AbortSignal): Promise<string> {
  if (await exists(target)) return target;
  await fs.mkdir(path.dirname(target), { recursive: true });
  const tmp = `${target}.${process.pid}-${Date.now()}.wav`;
  await run(ffmpegPath(), ['-v', 'error', '-y', '-i', source, '-map', '0:a:0', ...args, '-c:a', 'pcm_s16le', tmp], { signal });
  await fs.rename(tmp, target);
  return target;
}
