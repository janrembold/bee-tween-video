import type { IdFactory } from './ids';
import { randomIds } from './ids';
import { splitWords } from './lyrics-text';
import type { LyricLine, LyricWord, TimingSource } from './schema';

export const isTimed = (line: Pick<LyricLine, 'startMs' | 'endMs'>): boolean => line.endMs > line.startMs;

const weight = (w: string): number => Math.max(1, w.replace(/[^\p{L}\p{N}]/gu, '').length);

/**
 * Spreads word times over the line proportionally to word length. Used after tap sync or line edits,
 * when no word level timing exists. Marks words as interpolated.
 */
export function distributeWords(line: LyricLine, source: TimingSource = 'interpolated'): LyricLine {
  if (!isTimed(line) || line.words.length === 0) return line;
  const total = line.words.reduce((s, w) => s + weight(w.text), 0);
  const span = line.endMs - line.startMs;
  let acc = 0;
  const words = line.words.map((w) => {
    const start = line.startMs + Math.round((acc / total) * span);
    acc += weight(w.text);
    const end = line.startMs + Math.round((acc / total) * span);
    return { ...w, startMs: start, endMs: end, source, confidence: undefined };
  });
  return { ...line, words };
}

/** Re-derives line start/end from its words (if they are timed). */
export function lineBoundsFromWords(line: LyricLine): LyricLine {
  const timed = line.words.filter((w) => w.endMs > w.startMs);
  if (!timed.length) return line;
  const startMs = Math.min(...timed.map((w) => w.startMs));
  const endMs = Math.max(...timed.map((w) => w.endMs));
  return { ...line, startMs, endMs };
}

/** Scales word times when the line boundaries are moved or resized. */
export function setLineTimes(line: LyricLine, startMs: number, endMs: number): LyricLine {
  const s = Math.max(0, Math.round(startMs));
  const e = Math.max(s + 1, Math.round(endMs));
  if (!isTimed(line) || line.words.every((w) => w.endMs <= w.startMs)) {
    return distributeWords({ ...line, startMs: s, endMs: e, source: 'manual' });
  }
  const oldSpan = line.endMs - line.startMs;
  const map = (t: number) => Math.round(s + ((t - line.startMs) / oldSpan) * (e - s));
  return {
    ...line,
    startMs: s,
    endMs: e,
    source: 'manual',
    words: line.words.map((w) => ({ ...w, startMs: map(w.startMs), endMs: map(w.endMs) })),
  };
}

/** Moves lines by delta, keeping duration. Never below 0. */
export function shiftLines(lines: LyricLine[], ids: ReadonlySet<string>, deltaMs: number): LyricLine[] {
  const affected = lines.filter((l) => ids.has(l.id));
  const minStart = Math.min(...affected.map((l) => l.startMs));
  const d = Math.max(-minStart, Math.round(deltaMs));
  return lines.map((l) =>
    ids.has(l.id)
      ? {
          ...l,
          startMs: l.startMs + d,
          endMs: l.endMs + d,
          source: 'manual' as const,
          words: l.words.map((w) => ({ ...w, startMs: w.startMs + d, endMs: w.endMs + d })),
        }
      : l,
  );
}

export const sortLines = (lines: LyricLine[]): LyricLine[] =>
  [...lines].sort((a, b) => (isTimed(a) && isTimed(b) ? a.startMs - b.startMs : 0));

/**
 * Splits a line before the word at `wordIndex`. Word timing is kept; if the line has no word timing,
 * the time is split proportionally.
 */
export function splitLine(line: LyricLine, wordIndex: number, ids: IdFactory = randomIds): [LyricLine, LyricLine] {
  if (wordIndex <= 0 || wordIndex >= line.words.length) throw new Error('Split index must be inside the line');
  const timedLine = line.words.some((w) => w.endMs > w.startMs) ? line : distributeWords(line);
  const a = timedLine.words.slice(0, wordIndex);
  const b = timedLine.words.slice(wordIndex);
  const first: LyricLine = lineBoundsFromWords({
    ...timedLine,
    text: a.map((w) => w.text).join(' '),
    words: a,
  });
  const second: LyricLine = lineBoundsFromWords({
    ...timedLine,
    id: ids('l'),
    text: b.map((w) => w.text).join(' '),
    words: b,
    styleOverride: line.styleOverride,
  });
  return [first, second];
}

/** Merges two lines (b after a). Keeps a's id, section and style. */
export function mergeLines(a: LyricLine, b: LyricLine): LyricLine {
  const timed = isTimed(a) && isTimed(b);
  return {
    ...a,
    text: `${a.text} ${b.text}`.trim(),
    words: [...a.words, ...b.words],
    startMs: timed ? Math.min(a.startMs, b.startMs) : a.startMs,
    endMs: timed ? Math.max(a.endMs, b.endMs) : a.endMs,
    status: a.status === 'reviewed' && b.status === 'reviewed' ? 'reviewed' : 'unreviewed',
  };
}

/**
 * Edits the text of a line. Words whose text is unchanged keep their timing (matched in order),
 * new words get interpolated times. The text is stored exactly as typed.
 */
export function editLineText(line: LyricLine, text: string, ids: IdFactory = randomIds): LyricLine {
  const tokens = splitWords(text);
  const old = [...line.words];
  const words: LyricWord[] = tokens.map((t) => {
    const idx = old.findIndex((w) => w.text === t);
    if (idx >= 0) {
      const [w] = old.splice(0, idx + 1).slice(-1);
      if (w) return w;
    }
    return { id: ids('w'), text: t, startMs: 0, endMs: 0, source: 'interpolated', reviewed: false };
  });
  const next: LyricLine = { ...line, text: text.trim(), words };
  if (!isTimed(line)) return next;
  // Fill untimed words by interpolation between neighbours.
  return fillUntimedWords(next);
}

/** Gives untimed words (start == end == 0) positions between their timed neighbours. */
export function fillUntimedWords(line: LyricLine): LyricLine {
  if (!isTimed(line)) return line;
  const words = line.words.map((w) => ({ ...w }));
  const timed = (w: LyricWord) => w.endMs > w.startMs;
  let i = 0;
  while (i < words.length) {
    const wi = words[i];
    if (!wi || timed(wi)) {
      i++;
      continue;
    }
    let j = i;
    while (j < words.length && !timed(words[j]!)) j++;
    const prevEnd = i > 0 ? words[i - 1]!.endMs : line.startMs;
    const nextStart = j < words.length ? words[j]!.startMs : line.endMs;
    const slot = Math.max(0, nextStart - prevEnd);
    const n = j - i;
    for (let k = 0; k < n; k++) {
      const w = words[i + k]!;
      w.startMs = prevEnd + Math.round((slot * k) / n);
      w.endMs = Math.max(w.startMs + 1, prevEnd + Math.round((slot * (k + 1)) / n));
      w.source = 'interpolated';
    }
    i = j;
  }
  return { ...line, words };
}

/**
 * Applies tap-sync marks: each tap sets the start of the next line. End of a line = next tap
 * (minus a small gap) or start + estimated duration for the last one.
 */
export function applyTaps(
  lines: LyricLine[],
  taps: { lineId: string; atMs: number }[],
  opts: { gapMs?: number; maxLineMs?: number; durationMs: number },
): LyricLine[] {
  const gap = opts.gapMs ?? 80;
  const maxLine = opts.maxLineMs ?? 8000;
  const byId = new Map(taps.map((t) => [t.lineId, t.atMs]));
  const ordered = lines.filter((l) => byId.has(l.id));
  const ends = new Map<string, number>();
  ordered.forEach((l, i) => {
    const start = byId.get(l.id)!;
    const next = ordered[i + 1];
    const nextStart = next ? byId.get(next.id)! : opts.durationMs;
    ends.set(l.id, Math.max(start + 200, Math.min(nextStart - gap, start + maxLine)));
  });
  return lines.map((l) => {
    const start = byId.get(l.id);
    if (start === undefined) return l;
    const timedLine: LyricLine = { ...l, startMs: Math.round(start), endMs: Math.round(ends.get(l.id)!), source: 'tap' };
    return distributeWords(timedLine, 'tap');
  });
}

/** Adds a global offset to all times (used at render time, never destructive). */
export function withOffset(lines: LyricLine[], offsetMs: number): LyricLine[] {
  if (!offsetMs) return lines;
  const o = (t: number) => Math.max(0, t + offsetMs);
  return lines.map((l) => ({
    ...l,
    startMs: o(l.startMs),
    endMs: o(l.endMs),
    words: l.words.map((w) => ({ ...w, startMs: o(w.startMs), endMs: o(w.endMs) })),
  }));
}
