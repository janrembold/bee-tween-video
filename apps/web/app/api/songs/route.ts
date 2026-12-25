import { createSong, fileKind, HttpError, listSongs, trashSong } from '@bee/server';
import { route } from '@/lib/route';
import { syncIfNeeded } from '@/lib/state';
import { addFiles, readFiles } from '@/lib/uploads';

export const dynamic = 'force-dynamic';

export const GET = route(async () => ({ songs: await listSongs() }));

/** A new song from dropped files: audio, and optionally a picture and lyrics. */
export const POST = route(async (req) => {
  const files = await readFiles(req);
  const audio = files.find((f) => fileKind(f.name) === 'audio');
  if (!audio) throw new HttpError(400, 'Es fehlt die Audiodatei (WAV, FLAC, MP3, M4A, AAC oder AIFF).');
  const { slug } = await createSong(audio.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim());
  try {
    await addFiles(slug, files);
  } catch (e) {
    await trashSong(slug);
    throw e;
  }
  await syncIfNeeded(slug);
  return { slug };
});
