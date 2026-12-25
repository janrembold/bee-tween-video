import fs from 'node:fs/promises';
import path from 'node:path';
import { DEFAULT_ARTIST, SCHEMA_VERSION, SongSchema, isTimed, parseLyrics, readSong, slugify, type Song } from '@bee/core';
import { exists, readJson, writeFileAtomic, writeJsonAtomic } from './fs-utils';
import { convertAudio, fileKind, probeAudio } from './media';
import { assertSlug, HttpError, projectsDir, songDir } from './paths';

const songFile = (slug: string) => path.join(songDir(slug), 'project.json');

export async function loadSong(slug: string): Promise<Song> {
  const file = songFile(slug);
  if (!(await exists(file))) throw new HttpError(404, `Song nicht gefunden: ${slug}`);
  const { song, migrated } = readSong(await readJson(file));
  if (migrated) {
    await fs.copyFile(file, `${file}.v1.bak`);
    await writeJsonAtomic(file, song);
  }
  return song;
}

/** Loads the current state, applies a change and saves it, so parallel edits of other fields survive. */
export async function updateSong(slug: string, change: (song: Song) => Partial<Song>): Promise<Song> {
  const song = await loadSong(slug);
  const next = SongSchema.parse({ ...song, ...change(song), slug, updatedAt: new Date().toISOString() });
  await writeJsonAtomic(songFile(slug), next);
  return next;
}

export async function listSongs(): Promise<Song[]> {
  await fs.mkdir(projectsDir(), { recursive: true });
  const slugs = (await fs.readdir(projectsDir(), { withFileTypes: true })).filter((e) => e.isDirectory() && !e.name.startsWith('.')).map((e) => e.name);
  const songs = await Promise.all(
    slugs.map((slug) =>
      loadSong(slug).catch((e: Error) => {
        console.error(`Song ${slug} ist nicht lesbar: ${e.message}`);
        return null;
      }),
    ),
  );
  return songs.filter((s): s is Song => !!s).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function createSong(title: string): Promise<Song> {
  const base = slugify(title);
  let slug = base;
  for (let n = 2; await exists(songDir(slug)); n++) slug = `${base}-${n}`;
  const now = new Date().toISOString();
  const song: Song = { schemaVersion: SCHEMA_VERSION, slug, title, artist: DEFAULT_ARTIST, durationMs: 0, audio: null, image: null, lyricsText: '', lines: [], createdAt: now, updatedAt: now };
  await writeJsonAtomic(songFile(slug), song);
  return song;
}

/** Moves the song into projects/.trash, nothing is deleted. */
export async function trashSong(slug: string): Promise<void> {
  const trash = path.join(projectsDir(), '.trash');
  await fs.mkdir(trash, { recursive: true });
  await fs.rename(songDir(slug), path.join(trash, `${assertSlug(slug)}-${Date.now()}`));
}

/** Copies an uploaded file unchanged into the song folder, under a name that is not taken yet. */
async function store(slug: string, folder: string, name: string, data: Uint8Array): Promise<string> {
  const ext = path.extname(name).toLowerCase();
  const stem = slugify(path.basename(name, path.extname(name)));
  let rel = `assets/${folder}/${stem}${ext}`;
  for (let n = 2; await exists(path.join(songDir(slug), rel)); n++) rel = `assets/${folder}/${stem}-${n}${ext}`;
  await writeFileAtomic(path.join(songDir(slug), rel), data);
  return rel;
}

/** Adds the song file, the background picture or a lyrics file. */
export async function addFile(slug: string, name: string, data: Uint8Array): Promise<Song> {
  const kind = fileKind(name);
  if (kind === 'lyrics') return setLyrics(slug, new TextDecoder().decode(data));
  if (kind === 'image') {
    const image = await store(slug, 'images', name, data);
    return updateSong(slug, () => ({ image }));
  }
  const rel = await store(slug, 'audio', name, data);
  const info = await probeAudio(path.join(songDir(slug), rel));
  const cover = info.cover ? await store(slug, 'images', `cover.${info.cover.format.includes('png') ? 'png' : 'jpg'}`, info.cover.data) : null;
  const song = await updateSong(slug, (s) => ({
    audio: { path: rel, sha256: info.sha256, codec: info.codec },
    durationMs: info.durationMs,
    title: info.title || s.title,
    image: s.image ?? cover,
  }));
  await previewAudio(song);
  return song;
}

/** New lyrics replace the lines. Text with time stamps (LRC, SRT, VTT) is ready, plain text needs a synchronisation. */
export async function setLyrics(slug: string, lyricsText: string): Promise<Song> {
  const lines = parseLyrics(lyricsText);
  // Lines set by hand stay in the song until the synchronisation has picked them up.
  return updateSong(slug, (s) => ({ lyricsText, lines: lines.some(isTimed) ? lines : mergeTimes(lines, s.lines) }));
}

function mergeTimes(lines: Song['lines'], old: Song['lines']): Song['lines'] {
  const rest = [...old];
  return lines.map((l) => {
    const i = rest.findIndex((o) => o.text === l.text);
    if (i < 0) return l;
    const [match] = rest.splice(0, i + 1).slice(-1);
    return { ...match!, id: l.id };
  });
}

/**
 * Uncompressed copy for the preview and the frequency band. Browsers seek imprecisely in MP3 files
 * with a variable bit rate, which shifts the sound against the lyrics.
 */
export async function previewAudio(song: Song): Promise<string | null> {
  if (!song.audio) return null;
  const rel = `cache/preview-${song.audio.sha256.slice(0, 12)}.wav`;
  await convertAudio(path.join(songDir(song.slug), song.audio.path), path.join(songDir(song.slug), rel), ['-ac', '2', '-ar', '44100']);
  return rel;
}
