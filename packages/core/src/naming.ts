import type { Song } from './song';

/** "Bee Tween - Ten Days To Live (Official Lyric Video).mp4", without characters that file systems reject. */
export function videoFileName(song: Pick<Song, 'artist' | 'title'>): string {
  const name = [song.artist, song.title].filter(Boolean).join(' - ');
  // eslint-disable-next-line no-control-regex -- control characters are exactly what must be removed
  const safe = name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 150);
  return `${safe || 'Bee Tween'} (Official Lyric Video).mp4`;
}
