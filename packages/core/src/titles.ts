import type { Cue } from './cues';
import type { LyricProject, TitleCard } from './schema';

export type TitleWindow = { startMs: number; endMs: number; lines: string[] };

const MIN_TITLE_MS = 1500;
const GAP_MS = 250;

export function fillTokens(text: string, p: Pick<LyricProject, 'title' | 'artist' | 'album'> & { year?: number }): string {
  return text
    .replace(/\{title\}/g, p.title)
    .replace(/\{artist\}/g, p.artist)
    .replace(/\{album\}/g, p.album ?? '')
    .replace(/\{year\}/g, p.year ? String(p.year) : '')
    .trim();
}

/**
 * Intro and outro live inside the song duration and never move the music.
 * The intro is shortened to end before the first lyric appears; the outro starts after the last one.
 * Too little room -> the card is skipped (null).
 */
export function titleWindows(project: LyricProject, cues: Cue[]): { intro: TitleWindow | null; outro: TitleWindow | null } {
  const meta = { title: project.title, artist: project.artist, album: project.album, year: project.audio?.tags.year };
  const lines = (c: TitleCard) => c.lines.map((l) => fillTokens(l, meta)).filter(Boolean);
  let intro: TitleWindow | null = null;
  let outro: TitleWindow | null = null;
  const firstShow = cues[0]?.showMs ?? project.durationMs;
  const lastHide = cues[cues.length - 1]?.hideMs ?? 0;
  if (project.template.intro.enabled) {
    const end = Math.min(project.template.intro.durationMs, firstShow - GAP_MS, project.durationMs);
    if (end >= MIN_TITLE_MS) intro = { startMs: 0, endMs: end, lines: lines(project.template.intro) };
  }
  if (project.template.outro.enabled && project.durationMs > 0) {
    const start = Math.max(project.durationMs - project.template.outro.durationMs, lastHide + GAP_MS, intro?.endMs ?? 0);
    if (project.durationMs - start >= MIN_TITLE_MS) outro = { startMs: start, endMs: project.durationMs, lines: lines(project.template.outro) };
  }
  return { intro, outro };
}
