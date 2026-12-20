/**
 * Lyric text layout: decides line breaks and font size for one lyric line.
 * Pure and deterministic; the measuring function is injected (canvas in the browser and renderer,
 * an approximation in unit tests).
 */

export type FontSpec = {
  fontFamily: string;
  fontWeight: number;
  fontStyle: 'normal' | 'italic';
  fontSize: number;
  letterSpacingEm: number;
};

/** Returns the rendered width in px of `text` with the given font. */
export type MeasureFn = (text: string, font: FontSpec) => number;

export type LayoutInput = {
  text: string;
  font: FontSpec;
  maxWidth: number;
  maxLines: number;
  minFontSize: number;
  avoidOrphans?: boolean;
  measure: MeasureFn;
};

export type LayoutResult = {
  /** Visual lines (words joined by single spaces). */
  lines: string[];
  /** Word index ranges [start, end) for each visual line. */
  ranges: [number, number][];
  fontSize: number;
  widths: number[];
  /** True if the text needed a smaller font than requested. */
  shrunk: boolean;
  /** True if the text does not fit even at the minimum size within maxLines. */
  overflow: boolean;
};

const PUNCT_END = /[,.;:!?…—–)"'”’]$/u;
const WEAK_START = /^(and|but|or|so|cause|because|when|while|if|that|than|to|with|without|und|aber|oder|weil|wenn|dass|als)$/i;

function splitTokens(text: string): string[] {
  return text.split(/\s+/u).filter(Boolean);
}

function applyTransform(words: string[], transform?: 'none' | 'uppercase' | 'lowercase'): string[] {
  if (transform === 'uppercase') return words.map((w) => w.toLocaleUpperCase());
  if (transform === 'lowercase') return words.map((w) => w.toLocaleLowerCase());
  return words;
}

type Candidate = { ranges: [number, number][]; widths: number[]; cost: number };

function bestBreaks(words: string[], font: FontSpec, maxWidth: number, lineCount: number, measure: MeasureFn, avoidOrphans: boolean): Candidate | null {
  const n = words.length;
  if (lineCount > n) return null;
  const cache = new Map<string, number>();
  const width = (a: number, b: number) => {
    const key = `${a}:${b}`;
    let w = cache.get(key);
    if (w === undefined) {
      w = measure(words.slice(a, b).join(' '), font);
      cache.set(key, w);
    }
    return w;
  };
  const total = width(0, n);
  const target = total / lineCount;

  // dp[k][i] = best cost to place first i words in k lines
  const INF = Number.POSITIVE_INFINITY;
  const dp: number[][] = Array.from({ length: lineCount + 1 }, () => new Array<number>(n + 1).fill(INF));
  const prev: number[][] = Array.from({ length: lineCount + 1 }, () => new Array<number>(n + 1).fill(-1));
  dp[0]![0] = 0;
  for (let k = 1; k <= lineCount; k++) {
    for (let i = k; i <= n; i++) {
      for (let j = k - 1; j < i; j++) {
        const base = dp[k - 1]![j]!;
        if (base === INF) continue;
        const w = width(j, i);
        if (w > maxWidth) continue;
        let cost = ((w - target) / Math.max(1, target)) ** 2;
        const len = i - j;
        if (avoidOrphans && len === 1 && n >= 3) cost += 1.5;
        if (i < n) {
          const lastWord = words[i - 1]!;
          const nextWord = words[i]!;
          if (PUNCT_END.test(lastWord)) cost -= 0.25;
          if (WEAK_START.test(nextWord.replace(/[^\p{L}]/gu, ''))) cost -= 0.1;
        }
        const c = base + cost;
        if (c < dp[k]![i]!) {
          dp[k]![i] = c;
          prev[k]![i] = j;
        }
      }
    }
  }
  if (dp[lineCount]![n] === INF) return null;
  const ranges: [number, number][] = [];
  let i = n;
  for (let k = lineCount; k > 0; k--) {
    const j = prev[k]![i]!;
    ranges.unshift([j, i]);
    i = j;
  }
  return { ranges, widths: ranges.map(([a, b]) => width(a, b)), cost: dp[lineCount]![n]! };
}

/**
 * Lays out one lyric line:
 * 1. Fewest lines first (1 .. maxLines) at the requested size, balanced line lengths,
 *    preferring breaks after punctuation and avoiding single-word orphans.
 * 2. If nothing fits, shrinks the font in 2 px steps down to minFontSize.
 * 3. If it still doesn't fit, uses minFontSize and greedy wrapping beyond maxLines (overflow = true).
 */
export function layoutLine(input: LayoutInput & { textTransform?: 'none' | 'uppercase' | 'lowercase' }): LayoutResult {
  const words = applyTransform(splitTokens(input.text), input.textTransform);
  const avoidOrphans = input.avoidOrphans ?? true;
  if (!words.length) return { lines: [], ranges: [], fontSize: input.font.fontSize, widths: [], shrunk: false, overflow: false };

  for (let size = input.font.fontSize; size >= input.minFontSize - 0.001; size -= 2) {
    const font = { ...input.font, fontSize: size };
    for (let lines = 1; lines <= Math.min(input.maxLines, words.length); lines++) {
      const c = bestBreaks(words, font, input.maxWidth, lines, input.measure, avoidOrphans);
      if (c) {
        return {
          lines: c.ranges.map(([a, b]) => words.slice(a, b).join(' ')),
          ranges: c.ranges,
          widths: c.widths,
          fontSize: size,
          shrunk: size < input.font.fontSize,
          overflow: false,
        };
      }
    }
  }
  // Overflow: greedy wrap at minimum size.
  const font = { ...input.font, fontSize: input.minFontSize };
  const ranges: [number, number][] = [];
  let start = 0;
  for (let i = 1; i <= words.length; i++) {
    const w = input.measure(words.slice(start, i).join(' '), font);
    if (w > input.maxWidth && i - 1 > start) {
      ranges.push([start, i - 1]);
      start = i - 1;
    }
  }
  ranges.push([start, words.length]);
  return {
    lines: ranges.map(([a, b]) => words.slice(a, b).join(' ')),
    ranges,
    widths: ranges.map(([a, b]) => input.measure(words.slice(a, b).join(' '), font)),
    fontSize: input.minFontSize,
    shrunk: true,
    overflow: true,
  };
}

/** Fast approximation for tests and server-side checks: average glyph width ≈ 0.5 em. */
export const approximateMeasure: MeasureFn = (text, font) => {
  let units = 0;
  for (const ch of text) {
    if (ch === ' ') units += 0.28;
    else if (/[iljt.,;:'!|]/.test(ch)) units += 0.3;
    else if (/[mwMW]/.test(ch)) units += 0.85;
    else if (/[A-Z]/.test(ch)) units += 0.65;
    else units += 0.5;
  }
  const chars = [...text].length;
  return units * font.fontSize + Math.max(0, chars - 1) * font.letterSpacingEm * font.fontSize;
};

/** Scales a size defined for a 1080 px short edge to the output resolution. */
export const scaleForResolution = (px: number, width: number, height: number) => (px * Math.min(width, height)) / 1080;

/** Safe area rectangle in px. */
export function safeRect(width: number, height: number, safe: { top: number; right: number; bottom: number; left: number }) {
  const x = width * safe.left;
  const y = height * safe.top;
  return { x, y, width: width * (1 - safe.left - safe.right), height: height * (1 - safe.top - safe.bottom) };
}

/**
 * Aspect-ratio specific adjustments: vertical video uses a narrower text block and the lower third,
 * square video slightly smaller text.
 */
export function aspectAdjust(width: number, height: number): { fontScale: number; maxWidthScale: number; yBias: number } {
  const r = width / height;
  if (r < 0.8) return { fontScale: 1.0, maxWidthScale: 1.0, yBias: 0.08 };
  if (r < 1.2) return { fontScale: 0.92, maxWidthScale: 1.0, yBias: 0 };
  return { fontScale: 1, maxWidthScale: 1, yBias: 0 };
}
