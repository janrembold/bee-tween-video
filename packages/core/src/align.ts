import { normalizeWord } from './lyrics-text';
import type { LyricLine, LyricWord } from './schema';

/** A word as recognised by a transcription provider (times in ms on the original timeline). */
export type TranscriptWord = { text: string; startMs: number; endMs: number; probability?: number };

export type AlignOptions = {
  durationMs: number;
  /** Ranges with singing (from vocal activity detection). Used to place unanchored lines. */
  vocalRegions?: { startMs: number; endMs: number }[];
  /** Upper bound for a single word (melisma). Longer words are cut and flagged. */
  maxWordMs?: number;
  /** Line confidence below this marks the line for review. */
  reviewThreshold?: number;
  provider?: string;
};

export type AlignStats = {
  totalWords: number;
  matchedWords: number;
  similarWords: number;
  interpolatedWords: number;
  extraTranscriptWords: number;
  linesNeedingReview: number;
};

export type AlignResult = { lines: LyricLine[]; stats: AlignStats; extras: TranscriptWord[] };

// ---------- similarity ----------

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + cost);
    }
    prev = cur;
  }
  return prev[b.length]!;
}

const ratio = (a: string, b: string): number => {
  const max = Math.max(a.length, b.length);
  return max === 0 ? 1 : 1 - levenshtein(a, b) / max;
};

/** Small English-oriented phonetic key (metaphone-like). Only used to compare words. */
export function phoneticKey(word: string): string {
  let w = word.toLowerCase().replace(/[^a-z]/g, '');
  if (!w) return '';
  w = w
    .replace(/^kn|^gn|^pn|^wr/, (m) => m.slice(1))
    .replace(/^x/, 's')
    .replace(/^wh/, 'w')
    .replace(/ph/g, 'f')
    .replace(/ck/g, 'k')
    .replace(/sch/g, 'sk')
    .replace(/tch/g, 'ch')
    .replace(/c(?=[iey])/g, 's')
    .replace(/[cq]/g, 'k')
    .replace(/x/g, 'ks')
    .replace(/z/g, 's')
    .replace(/dg(?=[iey])/g, 'j')
    .replace(/gh(?![aeiou])/g, '')
    .replace(/th/g, '0')
    .replace(/v/g, 'f')
    .replace(/in$/, 'ing');
  const first = w[0]!;
  const rest = w.slice(1).replace(/[aeiouy]/g, '').replace(/h/g, '');
  return (first + rest).replace(/(.)\1+/g, '$1');
}

const EQUIVALENTS: Record<string, string> = {
  gonna: 'goingto',
  wanna: 'wantto',
  gotta: 'gotto',
  cause: 'because',
  cuz: 'because',
  til: 'until',
  till: 'until',
  em: 'them',
  ya: 'you',
  yeah: 'yes',
  ok: 'okay',
  oh: 'o',
  ooh: 'o',
};

const canonical = (w: string) => EQUIVALENTS[w.replace(/'/g, '')] ?? w.replace(/'/g, '');

/** Similarity 0..1 of two normalised words, considering spelling and sound. */
export function wordSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  const ca = canonical(a);
  const cb = canonical(b);
  if (ca === cb) return 1;
  const text = ratio(ca, cb);
  const pa = phoneticKey(ca);
  const pb = phoneticKey(cb);
  const sound = pa && pb ? ratio(pa, pb) : 0;
  return Math.max(text, sound * 0.9);
}

// ---------- sequence alignment (Needleman–Wunsch, free end gaps on transcript side) ----------

type Pair = { li: number; ti: number; sim: number };

const MATCH_STRONG = 2;
const MATCH_WEAK = 1;
const MISMATCH = -1.5;
const GAP_LYRIC = -0.6; // lyric word not heard
const GAP_TRANSCRIPT = -0.4; // extra word heard (ad-lib, backing vocal, hallucination)

function substitution(sim: number): number {
  if (sim >= 0.85) return MATCH_STRONG;
  if (sim >= 0.6) return MATCH_WEAK;
  return MISMATCH;
}

/** Aligns two token sequences. Returns matched index pairs in order. */
export function alignSequences(lyric: string[], transcript: string[]): Pair[] {
  const n = lyric.length;
  const m = transcript.length;
  const W = m + 1;
  const score = new Float32Array((n + 1) * W);
  const back = new Uint8Array((n + 1) * W); // 1 diag, 2 up (skip lyric), 3 left (skip transcript)
  const simCache = new Float32Array((n + 1) * W);
  for (let i = 1; i <= n; i++) {
    score[i * W] = score[(i - 1) * W]! + GAP_LYRIC;
    back[i * W] = 2;
  }
  for (let j = 1; j <= m; j++) {
    score[j] = 0; // free leading transcript gap
    back[j] = 3;
  }
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const sim = wordSimilarity(lyric[i - 1]!, transcript[j - 1]!);
      simCache[i * W + j] = sim;
      const diag = score[(i - 1) * W + (j - 1)]! + substitution(sim);
      const up = score[(i - 1) * W + j]! + GAP_LYRIC;
      const left = score[i * W + (j - 1)]! + (i === n ? 0 : GAP_TRANSCRIPT); // free trailing gap
      let best = diag;
      let dir = 1;
      if (up > best) {
        best = up;
        dir = 2;
      }
      if (left > best) {
        best = left;
        dir = 3;
      }
      score[i * W + j] = best;
      back[i * W + j] = dir;
    }
  }
  const pairs: Pair[] = [];
  let i = n;
  let j = m;
  while (i > 0 || j > 0) {
    const dir = i === 0 ? 3 : j === 0 ? 2 : back[i * W + j]!;
    if (dir === 1) {
      pairs.push({ li: i - 1, ti: j - 1, sim: simCache[i * W + j]! });
      i--;
      j--;
    } else if (dir === 2) i--;
    else j--;
  }
  return pairs.reverse();
}

// ---------- timing assignment ----------

const weight = (w: string) => Math.max(1, w.replace(/[^\p{L}\p{N}]/gu, '').length);

type FlatWord = { line: number; word: number; norm: string };

/**
 * Mode A: aligns the user's lyrics to a transcription. Words are never changed; only times,
 * confidence, source and issues are set. Unmatched words are interpolated and flagged.
 */
export function alignLyrics(lines: LyricLine[], transcript: TranscriptWord[], opts: AlignOptions): AlignResult {
  const maxWordMs = opts.maxWordMs ?? 3000;
  const reviewThreshold = opts.reviewThreshold ?? 0.6;

  const flat: FlatWord[] = [];
  lines.forEach((l, li) =>
    l.words.forEach((w, wi) => {
      const norm = normalizeWord(w.text);
      if (norm) flat.push({ line: li, word: wi, norm });
    }),
  );
  const tWords = transcript
    .map((t) => ({ ...t, norm: normalizeWord(t.text) }))
    .filter((t) => t.norm && t.endMs >= t.startMs)
    .sort((a, b) => a.startMs - b.startMs);

  const pairs = alignSequences(
    flat.map((f) => f.norm),
    tWords.map((t) => t.norm),
  );

  // Anchors: confident matches, forced monotonic in time.
  type Anchor = { startMs: number; endMs: number; conf: number; sim: number; heard: string };
  const anchors = new Map<string, Anchor>();
  const heard = new Map<string, string>();
  const usedT = new Set<number>();
  let lastStart = -1;
  for (const p of pairs) {
    const f = flat[p.li]!;
    const t = tWords[p.ti]!;
    const key = `${f.line}:${f.word}`;
    if (p.sim >= 0.6 && t.startMs >= lastStart) {
      const conf = Math.max(0, Math.min(1, p.sim * (t.probability ?? 0.85)));
      anchors.set(key, { startMs: t.startMs, endMs: Math.max(t.endMs, t.startMs + 40), conf, sim: p.sim, heard: t.text });
      usedT.add(p.ti);
      lastStart = t.startMs;
    } else if (p.sim < 0.6) {
      heard.set(key, t.text);
    }
  }
  const extras = tWords.filter((_, i) => !usedT.has(i)).map(({ norm: _n, ...t }) => t);

  // Pass 1: lines with at least one anchor.
  const out: LyricLine[] = lines.map((line, li) => {
    const words: LyricWord[] = line.words.map((w, wi) => {
      const a = anchors.get(`${li}:${wi}`);
      const h = heard.get(`${li}:${wi}`);
      if (a) {
        return {
          ...w,
          startMs: a.startMs,
          endMs: a.endMs,
          confidence: a.conf,
          source: 'alignment' as const,
          reviewed: false,
          ...(a.sim < 0.85 ? { issue: { kind: 'mismatch' as const, heard: a.heard } } : {}),
        };
      }
      return {
        ...w,
        startMs: 0,
        endMs: 0,
        confidence: 0,
        source: 'interpolated' as const,
        reviewed: false,
        issue: h ? { kind: 'mismatch' as const, heard: h } : { kind: 'missing' as const },
      };
    });
    return { ...line, words };
  });

  const hasAnchor = (l: LyricLine) => l.words.some((w) => w.source === 'alignment');

  // Pass 2: interpolate inside anchored lines.
  for (let li = 0; li < out.length; li++) {
    const line = out[li]!;
    if (!hasAnchor(line)) continue;
    out[li] = interpolateInsideLine(line);
  }

  // Pass 3: place unanchored lines between neighbours.
  let li = 0;
  while (li < out.length) {
    if (hasAnchor(out[li]!) || out[li]!.words.length === 0) {
      li++;
      continue;
    }
    let lj = li;
    while (lj < out.length && !hasAnchor(out[lj]!)) lj++;
    const prevEnd = li > 0 ? lastEnd(out, li - 1) : firstVocal(opts, 0);
    const nextStart = lj < out.length ? (out[lj]!.words[0]?.startMs ?? opts.durationMs) : opts.durationMs;
    placeLines(out, li, lj, prevEnd, nextStart, opts);
    li = lj;
  }

  // Pass 4: melisma cap, line bounds, confidence, status.
  let review = 0;
  let interpolated = 0;
  let matched = 0;
  let similar = 0;
  const final = out.map((line, idx) => {
    const nextLineStart = out[idx + 1]?.words[0]?.startMs ?? opts.durationMs;
    const words = line.words.map((w, wi) => {
      const nextStart = line.words[wi + 1]?.startMs ?? nextLineStart;
      const { startMs } = w;
      let { endMs } = w;
      let issue = w.issue;
      if (endMs > nextStart && wi + 1 < line.words.length) endMs = Math.max(startMs + 1, nextStart);
      if (endMs - startMs > maxWordMs) {
        endMs = startMs + maxWordMs;
        issue = issue ?? { kind: 'too-long' };
      }
      if (w.source === 'alignment') {
        matched++;
        if (w.issue?.kind === 'mismatch') similar++;
      } else interpolated++;
      return { ...w, startMs, endMs, ...(issue ? { issue } : {}) };
    });
    const timed = words.filter((w) => w.endMs > w.startMs);
    const startMs = timed.length ? Math.min(...timed.map((w) => w.startMs)) : 0;
    const endMs = timed.length ? Math.max(...timed.map((w) => w.endMs)) : 0;
    const conf = words.length ? words.reduce((s, w) => s + (w.confidence ?? 0), 0) / words.length : 0;
    const anchoredShare = words.length ? words.filter((w) => w.source === 'alignment').length / words.length : 0;
    const needsReview = conf < reviewThreshold || anchoredShare < 0.5;
    if (needsReview) review++;
    return {
      ...line,
      words,
      startMs,
      endMs,
      confidence: Math.round(conf * 1000) / 1000,
      source: anchoredShare > 0 ? ('alignment' as const) : ('interpolated' as const),
      status: needsReview ? ('needs-review' as const) : ('unreviewed' as const),
    };
  });

  return {
    lines: final,
    extras,
    stats: {
      totalWords: matched + interpolated,
      matchedWords: matched,
      similarWords: similar,
      interpolatedWords: interpolated,
      extraTranscriptWords: extras.length,
      linesNeedingReview: review,
    },
  };
}

function lastEnd(lines: LyricLine[], idx: number): number {
  const l = lines[idx]!;
  const ends = l.words.map((w) => w.endMs).filter((e) => e > 0);
  return ends.length ? Math.max(...ends) : 0;
}

function firstVocal(opts: AlignOptions, fallback: number): number {
  return opts.vocalRegions?.[0]?.startMs ?? fallback;
}

/** Fills interpolated words within a line that has anchors. */
function interpolateInsideLine(line: LyricLine): LyricLine {
  const words = line.words.map((w) => ({ ...w }));
  const isAnchor = (w: LyricWord) => w.source === 'alignment';
  const avgMsPerChar = (() => {
    const a = words.filter(isAnchor);
    const chars = a.reduce((s, w) => s + weight(w.text), 0);
    const ms = a.reduce((s, w) => s + (w.endMs - w.startMs), 0);
    return chars ? Math.min(250, Math.max(50, ms / chars)) : 90;
  })();
  let i = 0;
  while (i < words.length) {
    if (isAnchor(words[i]!)) {
      i++;
      continue;
    }
    let j = i;
    while (j < words.length && !isAnchor(words[j]!)) j++;
    const run = words.slice(i, j);
    const need = run.reduce((s, w) => s + weight(w.text), 0) * avgMsPerChar;
    let from: number;
    let to: number;
    if (i > 0 && j < words.length) {
      from = words[i - 1]!.endMs;
      to = words[j]!.startMs;
      if (to - from < 40 * run.length) {
        // No room: steal from the previous anchor.
        from = Math.max(words[i - 1]!.startMs + 40, to - 40 * run.length);
        words[i - 1]!.endMs = from;
      }
    } else if (i === 0) {
      to = words[j]!.startMs;
      from = Math.max(0, to - need);
    } else {
      from = words[i - 1]!.endMs;
      to = from + need;
    }
    const total = run.reduce((s, w) => s + weight(w.text), 0);
    let acc = 0;
    for (let k = i; k < j; k++) {
      const w = words[k]!;
      w.startMs = Math.round(from + ((to - from) * acc) / total);
      acc += weight(w.text);
      w.endMs = Math.max(w.startMs + 1, Math.round(from + ((to - from) * acc) / total));
    }
    i = j;
  }
  return { ...line, words };
}

/** Distributes lines [from, to) between prevEnd and nextStart, preferring vocal regions. */
function placeLines(lines: LyricLine[], from: number, to: number, prevEnd: number, nextStart: number, opts: AlignOptions) {
  let start = prevEnd;
  let end = nextStart;
  if (opts.vocalRegions?.length) {
    const inside = opts.vocalRegions.filter((r) => r.endMs > prevEnd && r.startMs < nextStart);
    if (inside.length) {
      start = Math.max(prevEnd, inside[0]!.startMs);
      end = Math.min(nextStart, inside[inside.length - 1]!.endMs);
    }
  }
  if (end - start < 200 * (to - from)) {
    start = prevEnd;
    end = Math.max(nextStart, prevEnd + 200 * (to - from));
  }
  const weights = lines.slice(from, to).map((l) => l.words.reduce((s, w) => s + weight(w.text), 0) || 1);
  const total = weights.reduce((a, b) => a + b, 0);
  let acc = 0;
  for (let k = from; k < to; k++) {
    const ls = start + ((end - start) * acc) / total;
    acc += weights[k - from]!;
    const le = start + ((end - start) * acc) / total - 60;
    const line = lines[k]!;
    const wTotal = line.words.reduce((s, w) => s + weight(w.text), 0) || 1;
    let wacc = 0;
    lines[k] = {
      ...line,
      words: line.words.map((w) => {
        const ws = Math.round(ls + ((le - ls) * wacc) / wTotal);
        wacc += weight(w.text);
        const we = Math.max(ws + 1, Math.round(ls + ((le - ls) * wacc) / wTotal));
        return { ...w, startMs: ws, endMs: we, confidence: 0, source: 'interpolated' as const, issue: w.issue ?? { kind: 'interpolated' as const } };
      }),
    };
  }
}
