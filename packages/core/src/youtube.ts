import { toSrt } from './formats';
import { fillTokens } from './titles';
import { isTimed, withOffset } from './timing';
import type { LyricProject } from './schema';

/**
 * YouTube helpers: chapters for the description and subtitles that match the rendered video.
 * YouTube only shows chapters if the first starts at 0:00, there are at least three and each is
 * at least 10 seconds long.
 */
export const YT_MIN_CHAPTERS = 3;
export const YT_MIN_CHAPTER_MS = 10_000;

export type Chapter = { startMs: number; title: string };

const formatChapterTime = (ms: number) => {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
};

export function youtubeChapters(project: LyricProject): { chapters: Chapter[]; text: string; valid: boolean; reason?: string } {
  const offset = project.timing.globalOffsetMs;
  const byId = new Map(project.sections.map((s) => [s.id, s]));
  const raw: Chapter[] = [];
  let last: string | undefined;
  for (const l of project.lyrics) {
    if (l.hidden || !isTimed(l) || !l.sectionId) continue;
    if (l.sectionId === last) continue;
    last = l.sectionId;
    const section = byId.get(l.sectionId);
    if (!section) continue;
    // Chapters start a moment before the first sung line so the jump lands before the vocal.
    raw.push({ startMs: Math.max(0, l.startMs + offset - 1000), title: section.label });
  }
  // First chapter at 0:00: either an "Intro" before the first section, or the first section moved to 0.
  const chapters: Chapter[] = [];
  if (raw.length && raw[0]!.startMs >= YT_MIN_CHAPTER_MS) chapters.push({ startMs: 0, title: 'Intro' });
  for (const c of raw) {
    const prev = chapters[chapters.length - 1];
    if (!prev) chapters.push({ ...c, startMs: 0 });
    else if (c.startMs - prev.startMs < YT_MIN_CHAPTER_MS) continue; // too short: merged into the previous one
    else chapters.push(c);
  }
  // The last chapter must also last 10 s until the end.
  const end = project.durationMs;
  while (chapters.length > 1 && end - chapters[chapters.length - 1]!.startMs < YT_MIN_CHAPTER_MS) chapters.pop();
  const text = chapters.map((c) => `${formatChapterTime(c.startMs)} ${c.title}`).join('\n');
  if (!project.sections.length) return { chapters: [], text: '', valid: false, reason: 'Keine Abschnitte: [Verse], [Chorus] … im Lyrics-Text markieren.' };
  if (chapters.length < YT_MIN_CHAPTERS)
    return { chapters, text, valid: false, reason: `YouTube braucht mindestens ${YT_MIN_CHAPTERS} Kapitel mit je 10 Sekunden.` };
  return { chapters, text, valid: true };
}

/** SRT exactly as the lyrics appear in the video (global offset applied, hidden lines left out). */
export function youtubeSubtitles(project: LyricProject): string {
  return toSrt(withOffset(project.lyrics.filter((l) => !l.hidden && isTimed(l)), project.timing.globalOffsetMs));
}

/** Suggested description: title line, chapters, credit line. Nothing is uploaded automatically. */
export function youtubeDescription(project: LyricProject): string {
  const { text, valid } = youtubeChapters(project);
  const parts = [`${project.artist} – ${project.title} (Official Lyric Video)`];
  if (project.album) parts.push(`Aus dem Album „${project.album}“.`);
  if (valid) parts.push('', text);
  const tagline = project.template.outro.lines.map((l) => fillTokens(l, project).trim()).filter(Boolean).pop();
  if (tagline) parts.push('', tagline);
  return parts.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}
