import type { IdFactory } from './ids';
import { randomIds } from './ids';
import type { LyricLine, LyricWord, Section, SectionKind } from './schema';

const SECTION_RE = /^\s*[[(]\s*([^\]\)]+?)\s*[\])]\s*:?\s*$/;

const SECTION_KINDS: [RegExp, SectionKind][] = [
  [/^pre[- ]?chorus/i, 'pre-chorus'],
  [/^(chorus|refrain)/i, 'chorus'],
  [/^(verse|strophe)/i, 'verse'],
  [/^bridge/i, 'bridge'],
  [/^hook/i, 'hook'],
  [/^intro/i, 'intro'],
  [/^outro/i, 'outro'],
  [/^(instrumental|interlude|solo|break)/i, 'instrumental'],
];

export function sectionKindFromLabel(label: string): SectionKind {
  for (const [re, kind] of SECTION_KINDS) if (re.test(label.trim())) return kind;
  return 'other';
}

/** Returns the section label if the line is a marker like "[Chorus]" or "(Verse 2):". */
export function parseSectionMarker(line: string): string | null {
  const m = SECTION_RE.exec(line);
  return m?.[1] ? m[1].trim() : null;
}

/** Splits a lyric line into display words. Punctuation stays attached to its word. */
export function splitWords(text: string): string[] {
  return text
    .split(/\s+/u)
    .map((w) => w.trim())
    .filter((w) => w.length > 0);
}

/** Normalised form used for matching only (never displayed). */
export function normalizeWord(word: string): string {
  return word
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[’`´]/g, "'")
    .replace(/[^\p{L}\p{N}']/gu, '')
    .replace(/^'+|'+$/g, '');
}

export type ParsedLyrics = { sections: Section[]; lines: LyricLine[] };

function makeWords(text: string, ids: IdFactory): LyricWord[] {
  return splitWords(text).map((w) => ({
    id: ids('w'),
    text: w,
    startMs: 0,
    endMs: 0,
    source: 'manual' as const,
    reviewed: false,
  }));
}

export function makeLine(text: string, ids: IdFactory = randomIds, sectionId?: string): LyricLine {
  return {
    id: ids('l'),
    text,
    startMs: 0,
    endMs: 0,
    words: makeWords(text, ids),
    ...(sectionId ? { sectionId } : {}),
    status: 'unreviewed',
    source: 'manual',
  };
}

/**
 * Parses plain-text lyrics. Section markers ([Verse], [Chorus 2], (Bridge)) become structure,
 * empty lines are ignored, every other line becomes an untimed LyricLine. Text is kept verbatim
 * (only surrounding whitespace is trimmed).
 */
export function parsePlainLyrics(text: string, ids: IdFactory = randomIds): ParsedLyrics {
  const sections: Section[] = [];
  const lines: LyricLine[] = [];
  let current: Section | undefined;
  for (const raw of text.replace(/\r\n?/g, '\n').split('\n')) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const marker = parseSectionMarker(trimmed);
    if (marker) {
      current = { id: ids('s'), label: marker, kind: sectionKindFromLabel(marker) };
      sections.push(current);
      continue;
    }
    lines.push(makeLine(trimmed, ids, current?.id));
  }
  return { sections, lines };
}

/** Serialises lines back to plain text with section markers. */
export function linesToPlainText(lines: LyricLine[], sections: Section[], withSections = true): string {
  const byId = new Map(sections.map((s) => [s.id, s]));
  const out: string[] = [];
  let lastSection: string | undefined;
  for (const line of lines) {
    if (withSections && line.sectionId !== lastSection) {
      const s = line.sectionId ? byId.get(line.sectionId) : undefined;
      if (s) {
        if (out.length) out.push('');
        out.push(`[${s.label}]`);
      }
      lastSection = line.sectionId;
    }
    out.push(line.text);
  }
  return out.join('\n') + '\n';
}
