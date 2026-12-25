import { setLineStart } from '@bee/core';
import { setLyrics, trashSong, updateSong } from '@bee/server';
import { readBody, route, type SlugCtx } from '@/lib/route';
import { songState, syncIfNeeded } from '@/lib/state';
import { addFiles, readFiles } from '@/lib/uploads';

export const dynamic = 'force-dynamic';

export const GET = route(async (_req, { params }: SlugCtx) => songState((await params).slug));

/** Replaces the picture, the audio or the lyrics. */
export const POST = route(async (req, { params }: SlugCtx) => {
  const { slug } = await params;
  await addFiles(slug, await readFiles(req));
  await syncIfNeeded(slug);
  return songState(slug);
});

type Patch = { title?: string; artist?: string; lyricsText?: string; line?: { id: string; startMs: number } };

export const PATCH = route(async (req, { params }: SlugCtx) => {
  const { slug } = await params;
  const { title, artist, lyricsText, line } = await readBody<Patch>(req);
  if (lyricsText !== undefined) {
    await setLyrics(slug, lyricsText);
    await syncIfNeeded(slug);
  }
  await updateSong(slug, (s) => ({
    ...(title !== undefined ? { title } : {}),
    ...(artist !== undefined ? { artist } : {}),
    ...(line ? { lines: setLineStart(s.lines, line.id, line.startMs) } : {}),
  }));
  return songState(slug);
});

export const DELETE = route(async (_req, { params }: SlugCtx) => {
  await trashSong((await params).slug);
  return { ok: true };
});
