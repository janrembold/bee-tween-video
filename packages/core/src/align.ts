import { randomIds, type IdFactory } from './ids';
import { normalizeWord, splitWords } from './lyrics';
import { isTimed, type Line } from './song';

/** A word as recognised by Whisper (times in ms on the original timeline). */
export type TranscriptWord = { text: string; startMs: number; endMs: number; probability?: number };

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

// ---------- timing ----------

const letters = (word: string) => word.replace(/[^\p{L}\p{N}]/gu, '').length;

/**
 * When a word really starts. Whisper lets the first word after a pause begin where the previous word
 * ended, so "You" can last 2.5 s although it is sung in the last quarter second. The end is reliable,
 * so the start is measured back from there with a generous length for the word.
 */
export function wordOnset(word: { text: string; startMs: number; endMs: number }): number {
  return Math.max(word.startMs, word.endMs - 200 - 60 * letters(word.text));
}

/** Rough time per letter for words the recogniser missed. */
const MS_PER_LETTER = 80;
const estimate = (words: string[]) => words.reduce((sum, w) => sum + Math.max(1, letters(w)) * MS_PER_LETTER, 0);

/** Gives the user's lines their times from the transcript. The text is never changed. */
export function alignLyrics(lines: Line[], transcript: TranscriptWord[], durationMs: number): Line[] {
  const heard = transcript.map((t) => ({ ...t, norm: normalizeWord(t.text) })).filter((t) => t.norm);
  const words = lines.flatMap((l, line) => splitWords(l.text).map((text, word) => ({ line, word, norm: normalizeWord(text) }))).filter((w) => w.norm);
  const pairs = alignSequences(words.map((w) => w.norm), heard.map((t) => t.norm)).filter((p) => p.sim >= 0.6);

  // First and last recognised word of every line.
  const anchors = new Map<number, { first: Pair; last: Pair }>();
  for (const p of pairs) {
    const line = words[p.li]!.line;
    anchors.set(line, { first: anchors.get(line)?.first ?? p, last: p });
  }

  const out: Line[] = lines.map((l, i) => {
    const a = anchors.get(i);
    const { guessed: _g, fixed: _f, ...line } = l;
    if (!a) return { ...line, startMs: 0, endMs: 0, guessed: true };
    const all = splitWords(l.text);
    const first = heard[a.first.ti]!;
    const last = heard[a.last.ti]!;
    const start = wordOnset(first) - estimate(all.slice(0, words[a.first.li]!.word));
    const end = last.endMs + estimate(all.slice(words[a.last.li]!.word + 1));
    return { ...line, startMs: Math.max(0, Math.round(start)), endMs: Math.round(Math.min(durationMs, Math.max(end, start + 200))) };
  });

  // Lines nobody heard share the room between their neighbours.
  for (let i = 0; i < out.length; i++) {
    if (isTimed(out[i]!)) continue;
    let j = i;
    while (j < out.length && !isTimed(out[j]!)) j++;
    const from = i > 0 ? out[i - 1]!.endMs : 0;
    const to = Math.max(from + 200 * (j - i), out[j]?.startMs ?? durationMs);
    const weights = out.slice(i, j).map((l) => Math.max(1, l.text.length));
    const total = weights.reduce((a, b) => a + b, 0);
    let acc = 0;
    for (let k = i; k < j; k++) {
      const start = from + ((to - from) * acc) / total;
      acc += weights[k - i]!;
      const end = from + ((to - from) * acc) / total;
      out[k] = { ...out[k]!, startMs: Math.round(start), endMs: Math.round(Math.min(end, start + Math.max(1500, estimate([out[k]!.text]) * 1.5))) };
    }
    i = j - 1;
  }
  return out;
}

/** Without lyrics: groups the recognised words into lines at pauses and punctuation. */
export function transcriptToLines(words: TranscriptWord[], ids: IdFactory = randomIds): Line[] {
  const groups: TranscriptWord[][] = [];
  for (const w of words) {
    const group = groups.at(-1);
    const prev = group?.at(-1);
    if (group && prev && wordOnset(w) - prev.endMs <= 650 && group.length < 9 && !/[.!?]$/.test(prev.text)) group.push(w);
    else groups.push([w]);
  }
  return groups.map((g) => {
    const startMs = Math.round(wordOnset(g[0]!));
    return { id: ids('l'), text: g.map((w) => w.text.trim()).join(' '), startMs, endMs: Math.max(startMs + 200, Math.round(g.at(-1)!.endMs)) };
  });
}

/** Carries starts that were set by hand over to a new synchronisation (matched by text and occurrence). */
export function keepFixed(next: Line[], previous: Line[]): Line[] {
  const key = (lines: Line[]) => {
    const seen = new Map<string, number>();
    return lines.map((l) => {
      const n = (seen.get(l.text) ?? 0) + 1;
      seen.set(l.text, n);
      return `${n}|${l.text}`;
    });
  };
  const old = new Map(key(previous).map((k, i) => [k, previous[i]!]));
  return key(next).map((k, i) => {
    const o = old.get(k);
    return o?.fixed ? { ...next[i]!, startMs: o.startMs, endMs: o.endMs, fixed: true, guessed: undefined } : next[i]!;
  });
}

/** Moves the start of a line. The end keeps its place unless the line would become too short. */
export function setLineStart(lines: Line[], id: string, startMs: number): Line[] {
  const start = Math.max(0, Math.round(startMs));
  return lines.map((l) => {
    if (l.id !== id) return l;
    const length = isTimed(l) ? l.endMs - l.startMs : 3000;
    return { ...l, startMs: start, endMs: l.endMs - start >= 500 && isTimed(l) ? l.endMs : start + length, fixed: true, guessed: undefined };
  });
}
