import { isTimed } from '@bee/core';
import { enqueueJob, listJobs, loadSong, previewAudio } from '@bee/server';
import type { SongState } from './client';

export async function songState(slug: string): Promise<SongState> {
  const [song, jobs] = await Promise.all([loadSong(slug), listJobs(slug)]);
  const latest = (type: string) => jobs.find((j) => j.type === type) ?? null;
  return { song, audio: await previewAudio(song), sync: latest('sync'), render: latest('render') };
}

/** Starts the synchronisation as soon as a song has audio and lyrics that still need times. */
export async function syncIfNeeded(slug: string) {
  const song = await loadSong(slug);
  if (song.audio && song.lines.some((l) => !isTimed(l))) await enqueueJob('sync', slug);
}
