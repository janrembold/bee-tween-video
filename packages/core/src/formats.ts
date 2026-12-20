import { z } from 'zod';
import type { IdFactory } from './ids';
import { randomIds } from './ids';
import { makeLine, parsePlainLyrics, parseSectionMarker, sectionKindFromLabel } from './lyrics-text';
import type { LyricLine, Section } from './schema';
import { LyricLineSchema, SectionSchema } from './schema';
import { formatLrcTime, formatSrtTime, formatVttTime, parseTimestamp } from './time';
import { distributeWords, isTimed, lineBoundsFromWords } from './timing';

export type LyricsFormat = 'json' | 'srt' | 'vtt' | 'lrc' | 'elrc' | 'txt';

export type ImportedLyrics = { sections: Section[]; lines: LyricLine[]; meta: Record<string, string>; warnings: string[] };

/**
 * What each format keeps. Documented here and in the README.
 * - json: everything (word timing, confidence, source, review status, sections, styles)
 * - srt/vtt: line text + line start/end. Word timing, confidence, review status, sections are lost.
 * - lrc: line text + line start only (end = next line). Everything else is lost.
 * - elrc: like lrc plus word start times. Word end, confidence and status are lost.
 * - txt: text and section markers only, no timing.
 */
export const FORMAT_LOSSES: Record<LyricsFormat, string> = {
  json: 'Verlustfrei.',
  srt: 'Verliert Wortzeiten, Konfidenz, Herkunft, Prüfstatus und Abschnitte.',
  vtt: 'Verliert Wortzeiten, Konfidenz, Herkunft, Prüfstatus und Abschnitte.',
  lrc: 'Nur Zeilenstart; Zeilenende, Wortzeiten, Konfidenz, Status und Abschnitte gehen verloren.',
  elrc: 'Zeilen- und Wortstart; Wortende, Konfidenz, Status und Abschnitte gehen verloren.',
  txt: 'Nur Text und Abschnittsmarker, keine Zeiten.',
};

export function detectFormat(filename: string, content: string): LyricsFormat {
  const ext = filename.toLowerCase().split('.').pop() ?? '';
  if (ext === 'json') return 'json';
  if (ext === 'srt') return 'srt';
  if (ext === 'vtt') return 'vtt';
  if (ext === 'lrc') return /<\d+:\d+(\.\d+)?>/.test(content) ? 'elrc' : 'lrc';
  if (/^WEBVTT/.test(content.trimStart())) return 'vtt';
  if (/^\d+\s*\n\s*\d+:\d+:\d+[,.]\d+\s*-->/m.test(content)) return 'srt';
  if (/^\[\d+:\d+(\.\d+)?\]/m.test(content)) return /<\d+:\d+(\.\d+)?>/.test(content) ? 'elrc' : 'lrc';
  return 'txt';
}

// ---------- SRT / VTT ----------

const CUE_TIME_RE = /^\s*([\d:.,]+)\s*-->\s*([\d:.,]+)/;

function parseCueBlocks(content: string, isVtt: boolean, ids: IdFactory): ImportedLyrics {
  const warnings: string[] = [];
  const lines: LyricLine[] = [];
  const blocks = content.replace(/\r\n?/g, '\n').split(/\n{2,}/);
  for (const block of blocks) {
    const rows = block.split('\n').filter((r) => r.trim() !== '');
    if (!rows.length) continue;
    if (isVtt && /^(WEBVTT|NOTE|STYLE|REGION)/.test(rows[0]!)) continue;
    const timeIdx = rows.findIndex((r) => CUE_TIME_RE.test(r));
    if (timeIdx < 0) {
      warnings.push(`Block ohne Zeitangabe übersprungen: "${rows[0]}"`);
      continue;
    }
    const m = CUE_TIME_RE.exec(rows[timeIdx]!)!;
    const start = parseTimestamp(m[1]!);
    const end = parseTimestamp(m[2]!);
    if (start === null || end === null || end <= start) {
      warnings.push(`Ungültige Zeitangabe: "${rows[timeIdx]}"`);
      continue;
    }
    // Strip simple markup (<i>, <b>, VTT voice tags), keep the words.
    const text = rows
      .slice(timeIdx + 1)
      .join(' ')
      .replace(/<[^>]+>/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!text) continue;
    const line = makeLine(text, ids);
    lines.push(distributeWords({ ...line, startMs: start, endMs: end, source: 'import' }, 'import'));
  }
  return { sections: [], lines, meta: {}, warnings };
}

export const parseSrt = (content: string, ids: IdFactory = randomIds) => parseCueBlocks(content, false, ids);
export const parseVtt = (content: string, ids: IdFactory = randomIds) => parseCueBlocks(content, true, ids);

const timedOnly = (lines: LyricLine[]) => lines.filter(isTimed).sort((a, b) => a.startMs - b.startMs);

export function toSrt(lines: LyricLine[]): string {
  return (
    timedOnly(lines)
      .map((l, i) => `${i + 1}\n${formatSrtTime(l.startMs)} --> ${formatSrtTime(l.endMs)}\n${l.text}`)
      .join('\n\n') + '\n'
  );
}

export function toVtt(lines: LyricLine[]): string {
  return (
    'WEBVTT\n\n' +
    timedOnly(lines)
      .map((l) => `${formatVttTime(l.startMs)} --> ${formatVttTime(l.endMs)}\n${l.text}`)
      .join('\n\n') +
    '\n'
  );
}

// ---------- LRC / Enhanced LRC ----------

const LRC_TAG_RE = /^\[(ar|ti|al|by|offset|length|re|ve|au):(.*)\]$/i;
const LRC_TIME_RE = /\[(\d+:\d+(?:\.\d+)?)\]/g;
const ELRC_WORD_RE = /<(\d+:\d+(?:\.\d+)?)>\s*([^<]*)/g;

export function parseLrc(content: string, ids: IdFactory = randomIds, durationMs?: number): ImportedLyrics {
  const meta: Record<string, string> = {};
  const warnings: string[] = [];
  const sections: Section[] = [];
  type Row = { start: number; text: string; wordStarts?: { start: number; text: string }[]; sectionId?: string };
  const rows: Row[] = [];
  let currentSection: Section | undefined;
  for (const raw of content.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const tag = LRC_TAG_RE.exec(line);
    if (tag) {
      meta[tag[1]!.toLowerCase()] = tag[2]!.trim();
      continue;
    }
    const times: number[] = [];
    let rest = line;
    LRC_TIME_RE.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = LRC_TIME_RE.exec(line))) {
      const t = parseTimestamp(m[1]!);
      if (t !== null) times.push(t);
    }
    rest = line.replace(LRC_TIME_RE, '').trim();
    if (!times.length) {
      const marker = parseSectionMarker(line);
      if (marker) {
        currentSection = { id: ids('s'), label: marker, kind: sectionKindFromLabel(marker) };
        sections.push(currentSection);
      } else warnings.push(`Zeile ohne Zeitstempel übersprungen: "${line}"`);
      continue;
    }
    let wordStarts: Row['wordStarts'];
    if (/<\d+:\d+/.test(rest)) {
      wordStarts = [];
      ELRC_WORD_RE.lastIndex = 0;
      let wm: RegExpExecArray | null;
      while ((wm = ELRC_WORD_RE.exec(rest))) {
        const t = parseTimestamp(wm[1]!);
        const text = wm[2]!.trim();
        if (t !== null && text) for (const part of text.split(/\s+/)) wordStarts.push({ start: t, text: part });
      }
      rest = rest.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    }
    for (const t of times) rows.push({ start: t, text: rest, wordStarts, sectionId: currentSection?.id });
  }
  const offset = Number(meta.offset ?? 0) || 0; // LRC offset: positive = lyrics earlier
  rows.sort((a, b) => a.start - b.start);
  const lines: LyricLine[] = [];
  rows.forEach((r, i) => {
    if (!r.text) return; // empty timed rows mark end of previous line
    const next = rows[i + 1];
    const start = Math.max(0, r.start - offset);
    const fallbackEnd = durationMs ?? start + 4000;
    const end = Math.max(start + 200, (next ? next.start - offset : fallbackEnd) - 50);
    const base = makeLine(r.text, ids, r.sectionId);
    let line: LyricLine = { ...base, startMs: start, endMs: end, source: 'import' };
    if (r.wordStarts && r.wordStarts.length === line.words.length) {
      line = {
        ...line,
        words: line.words.map((w, wi) => {
          const ws = Math.max(0, r.wordStarts![wi]!.start - offset);
          const nextStart = wi + 1 < line.words.length ? Math.max(0, r.wordStarts![wi + 1]!.start - offset) : end;
          return { ...w, startMs: ws, endMs: Math.max(ws + 1, nextStart), source: 'import' as const };
        }),
      };
      line = lineBoundsFromWords(line);
    } else {
      if (r.wordStarts) warnings.push(`Wortzeiten passen nicht zur Wortanzahl in "${r.text}", Zeilenzeit verwendet.`);
      line = distributeWords(line, 'import');
    }
    lines.push(line);
  });
  return { sections, lines, meta, warnings };
}

export function toLrc(
  lines: LyricLine[],
  meta: { artist?: string; title?: string; album?: string } = {},
  enhanced = false,
): string {
  const head: string[] = [];
  if (meta.artist) head.push(`[ar:${meta.artist}]`);
  if (meta.title) head.push(`[ti:${meta.title}]`);
  if (meta.album) head.push(`[al:${meta.album}]`);
  head.push('[by:Bee Tween Lyric Video Studio]');
  const timed = timedOnly(lines);
  const body: string[] = [];
  timed.forEach((l, i) => {
    if (enhanced && l.words.length) {
      body.push(`[${formatLrcTime(l.startMs)}] ${l.words.map((w) => `<${formatLrcTime(w.startMs)}> ${w.text}`).join(' ')}`);
    } else body.push(`[${formatLrcTime(l.startMs)}]${l.text}`);
    const next = timed[i + 1];
    // Emit an empty timestamp to clear the screen if there is a real gap.
    if (!next || next.startMs - l.endMs > 1500) body.push(`[${formatLrcTime(l.endMs)}]`);
  });
  return [...head, ...body].join('\n') + '\n';
}

// ---------- JSON ----------

export const LyricsJsonSchema = z.object({
  format: z.literal('bee-tween-lyrics'),
  version: z.literal(1),
  title: z.string().optional(),
  artist: z.string().optional(),
  sections: z.array(SectionSchema),
  lines: z.array(LyricLineSchema),
});
export type LyricsJson = z.infer<typeof LyricsJsonSchema>;

export function toLyricsJson(lines: LyricLine[], sections: Section[], meta: { title?: string; artist?: string } = {}): string {
  const doc: LyricsJson = { format: 'bee-tween-lyrics', version: 1, ...meta, sections, lines };
  return JSON.stringify(doc, null, 2) + '\n';
}

export function parseLyricsJson(content: string): ImportedLyrics {
  const parsed = LyricsJsonSchema.safeParse(JSON.parse(content));
  if (!parsed.success) throw new Error(`Ungültige Lyrics-JSON: ${parsed.error.issues[0]?.message ?? 'unbekannt'}`);
  return { sections: parsed.data.sections, lines: parsed.data.lines, meta: {}, warnings: [] };
}

// ---------- dispatch ----------

export function importLyrics(
  filename: string,
  content: string,
  opts: { ids?: IdFactory; durationMs?: number } = {},
): ImportedLyrics & { format: LyricsFormat } {
  const ids = opts.ids ?? randomIds;
  const format = detectFormat(filename, content);
  switch (format) {
    case 'json':
      return { format, ...parseLyricsJson(content) };
    case 'srt':
      return { format, ...parseSrt(content, ids) };
    case 'vtt':
      return { format, ...parseVtt(content, ids) };
    case 'lrc':
    case 'elrc':
      return { format, ...parseLrc(content, ids, opts.durationMs) };
    case 'txt': {
      const p = parsePlainLyrics(content, ids);
      return { format, ...p, meta: {}, warnings: [] };
    }
  }
}

export function exportLyrics(
  format: LyricsFormat,
  lines: LyricLine[],
  sections: Section[],
  meta: { title?: string; artist?: string; album?: string } = {},
): string {
  const visible = lines.filter((l) => !l.hidden);
  switch (format) {
    case 'json':
      return toLyricsJson(lines, sections, meta);
    case 'srt':
      return toSrt(visible);
    case 'vtt':
      return toVtt(visible);
    case 'lrc':
      return toLrc(visible, meta, false);
    case 'elrc':
      return toLrc(visible, meta, true);
    case 'txt': {
      const byId = new Map(sections.map((s) => [s.id, s]));
      const out: string[] = [];
      let last: string | undefined;
      for (const l of lines) {
        if (l.sectionId !== last && l.sectionId && byId.get(l.sectionId)) {
          if (out.length) out.push('');
          out.push(`[${byId.get(l.sectionId)!.label}]`);
        }
        last = l.sectionId;
        out.push(l.text);
      }
      return out.join('\n') + '\n';
    }
  }
}

export const FORMAT_EXTENSIONS: Record<LyricsFormat, string> = {
  json: 'json',
  srt: 'srt',
  vtt: 'vtt',
  lrc: 'lrc',
  elrc: 'lrc',
  txt: 'txt',
};
