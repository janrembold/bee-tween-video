import type { ExportProfile, LyricProject } from './schema';

/** Characters that are not allowed in macOS/Windows file names. */
// eslint-disable-next-line no-control-regex -- control characters are exactly what must be removed
const UNSAFE = /[\\/:*?"<>|\u0000-\u001f]/g;

export function safeFileName(name: string): string {
  return name.replace(UNSAFE, '').replace(/\s+/g, ' ').trim().slice(0, 180) || 'export';
}

/**
 * "Bee Tween - Ten Days To Live (Official Lyric Video).mp4"
 * Non-default formats get a suffix: " [4K]", " [Vertical]", " [Square]".
 */
export function exportFileName(project: Pick<LyricProject, 'artist' | 'title'>, profile: ExportProfile, range?: { startMs: number; endMs: number }): string {
  const base = `${project.artist || 'Bee Tween'} - ${project.title || 'Untitled'} (Official Lyric Video)`;
  let suffix = '';
  if (profile.height > profile.width) suffix = ' [Vertical]';
  else if (profile.height === profile.width) suffix = ' [Square]';
  else if (profile.width >= 3840) suffix = ' [4K]';
  if (profile.codec === 'prores') suffix += ' [ProRes]';
  if (range) suffix += ` [${Math.round(range.startMs / 1000)}s-${Math.round(range.endMs / 1000)}s]`;
  const ext = profile.codec === 'prores' ? 'mov' : 'mp4';
  return `${safeFileName(base + suffix)}.${ext}`;
}

/** Appends " (2)", " (3)" … until `exists` returns false. */
export function uniqueName(name: string, exists: (n: string) => boolean): string {
  if (!exists(name)) return name;
  const dot = name.lastIndexOf('.');
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : '';
  for (let i = 2; i < 1000; i++) {
    const n = `${stem} (${i})${ext}`;
    if (!exists(n)) return n;
  }
  throw new Error('No free file name');
}
