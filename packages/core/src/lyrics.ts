import { randomIds, type IdFactory } from './ids';
import type { Line } from './song';

/** "[Chorus]" or "(Verse 2):" structure the text but are never sung. Other bracketed lines are ad-libs. */
const SECTION = /^[[(]\s*(pre[- ]?chorus|chorus|refrain|verse|strophe|vers|bridge|hook|intro|outro|instrumental|interlude|solo|break|drop)\b[^\])]*[\])]\s*:?$/i;
const SQUARE_LABEL = /^\[[^\]]+\]\s*:?$/;
const LRC_TIME = /\[(\d+):(\d+(?:[.:]\d+)?)\]/g;
const CUE_TIME = /^\s*([\d:.,]+)\s*-->\s*([\d:.,]+)/;

const newLine = (text: string, ids: IdFactory, startMs = 0, endMs = 0): Line => ({ id: ids('l'), text, startMs, endMs });

/** Parses "hh:mm:ss,mmm", "mm:ss.xx" or "ss.mmm" to milliseconds. */
function timestamp(s: string): number {
  return Math.round(s.replace(',', '.').split(':').reduce((acc, part) => acc * 60 + Number(part), 0) * 1000);
}

function parseCues(text: string, ids: IdFactory): Line[] {
  return text.split(/\n\s*\n/).flatMap((block) => {
    const rows = block.split('\n').map((r) => r.trim()).filter(Boolean);
    const at = rows.findIndex((r) => CUE_TIME.test(r));
    if (at < 0) return [];
    const [, from, to] = CUE_TIME.exec(rows[at]!)!;
    const [start, end] = [timestamp(from!), timestamp(to!)];
    const words = rows.slice(at + 1).join(' ').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    return words && end > start ? [newLine(words, ids, start, end)] : [];
  });
}

function parseLrc(text: string, ids: IdFactory): Line[] {
  const offset = Number(/^\[offset:\s*([+-]?\d+)\s*\]/im.exec(text)?.[1] ?? 0); // positive = earlier
  const rows = text
    .split('\n')
    .flatMap((raw) => {
      const words = raw.replace(LRC_TIME, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      return [...raw.matchAll(LRC_TIME)].map((m) => ({ start: Math.max(0, timestamp(`${m[1]}:${m[2]!.replace(':', '.')}`) - offset), words }));
    })
    .sort((a, b) => a.start - b.start);
  // LRC has no line ends: a line lasts until the next time stamp (an empty one clears the screen).
  return rows.flatMap((r, i) => (r.words ? [newLine(r.words, ids, r.start, Math.max(r.start + 200, Math.min(rows[i + 1]?.start ?? Infinity, r.start + 8000)))] : []));
}

/** Reads lyrics as plain text, LRC, SRT or WebVTT. Plain text gives lines without times. */
export function parseLyrics(input: string, ids: IdFactory = randomIds): Line[] {
  const text = input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  if (/-->/.test(text)) return parseCues(text, ids);
  if (/^\s*\[\d+:\d+/m.test(text)) return parseLrc(text, ids);
  return text
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !SECTION.test(l) && !SQUARE_LABEL.test(l))
    .map((l) => newLine(l, ids));
}

export const splitWords = (text: string): string[] => text.split(/\s+/u).filter(Boolean);

/** Normalised form used for matching only, never displayed. */
export function normalizeWord(word: string): string {
  return word
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[’`´]/g, "'")
    .replace(/[^\p{L}\p{N}']/gu, '')
    .replace(/^'+|'+$/g, '');
}

const GERMAN = new Set('ich du er sie es wir ihr und der die das nicht ist ein eine mein dein mich dich mir dir auf mit für von zu wenn wie was so noch nur bist bin kein durch'.split(' '));

/** Language hint for the speech recognition: German or English lyrics, null (detect) without any text. */
export function guessLanguage(text: string): 'de' | 'en' | null {
  const words = splitWords(text.toLowerCase()).map((w) => w.replace(/[^\p{L}]/gu, ''));
  if (!words.length) return null;
  return words.filter((w) => GERMAN.has(w)).length / words.length > 0.15 ? 'de' : 'en';
}
