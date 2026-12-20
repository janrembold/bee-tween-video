import { describe, expect, it } from 'vitest';
import { alignLyrics, alignSequences, parsePlainLyrics, phoneticKey, sequentialIds, wordSimilarity, type TranscriptWord } from '../src';

function transcript(words: [string, number][], dur = 300): TranscriptWord[] {
  return words.map(([text, start]) => ({ text, startMs: start, endMs: start + dur, probability: 0.9 }));
}

describe('similarity', () => {
  it('matches spelling and sound variants', () => {
    expect(wordSimilarity('lovin', 'loving')).toBeGreaterThan(0.8);
    expect(wordSimilarity('gonna', 'gonna')).toBe(1);
    expect(wordSimilarity('night', 'nite')).toBeGreaterThanOrEqual(0.6);
    expect(wordSimilarity('heart', 'table')).toBeLessThan(0.6);
    expect(phoneticKey('phone')).toBe(phoneticKey('fone'));
  });
  it('aligns sequences with insertions and deletions', () => {
    const pairs = alignSequences(['a', 'b', 'c', 'd'], ['x', 'a', 'b', 'yeah', 'd']);
    expect(pairs.filter((p) => p.sim === 1).map((p) => [p.li, p.ti])).toEqual([
      [0, 1],
      [1, 2],
      [3, 4],
    ]);
  });
});

describe('alignLyrics (mode A)', () => {
  const text = `[Verse]
Lorem ipsum dolor
Sit amet consectetur
[Chorus]
Ten days to live
Ten days to live`;

  it('never changes words, times matched words, flags the rest', () => {
    const { lines } = parsePlainLyrics(text, sequentialIds());
    const t = transcript([
      ['lorem', 1000], ['ipsum', 1400], ['dolor', 1800],
      ['oh', 2500], // ad-lib
      ['sit', 3000], ['amet', 3400], // "consectetur" not heard
      ['ten', 6000], ['days', 6400], ['to', 6800], ['live', 7100],
      ['ten', 9000], ['days', 9400], ['to', 9800], ['live', 10100],
    ]);
    const r = alignLyrics(lines, t, { durationMs: 20_000 });
    expect(r.lines.map((l) => l.text)).toEqual(lines.map((l) => l.text));
    expect(r.lines.flatMap((l) => l.words.map((w) => w.text))).toEqual(lines.flatMap((l) => l.words.map((w) => w.text)));
    expect(r.lines[0]!.startMs).toBe(1000);
    expect(r.lines[0]!.words[0]!.source).toBe('alignment');
    const consectetur = r.lines[1]!.words[2]!;
    expect(consectetur.source).toBe('interpolated');
    expect(consectetur.issue?.kind).toBe('missing');
    expect(consectetur.startMs).toBeGreaterThanOrEqual(r.lines[1]!.words[1]!.endMs);
    // Repeated chorus lines go to their own occurrence, in order.
    expect(r.lines[2]!.startMs).toBe(6000);
    expect(r.lines[3]!.startMs).toBe(9000);
    expect(r.extras.map((e) => e.text)).toContain('oh');
    expect(r.stats.totalWords).toBe(14);
    expect(r.stats.matchedWords).toBe(13);
  });

  it('places completely unheard lines between neighbours and marks them for review', () => {
    const { lines } = parsePlainLyrics('alpha beta\ngamma delta\nepsilon zeta', sequentialIds());
    const t = transcript([['alpha', 1000], ['beta', 1500], ['epsilon', 8000], ['zeta', 8500]]);
    const r = alignLyrics(lines, t, { durationMs: 12_000 });
    const mid = r.lines[1]!;
    expect(mid.status).toBe('needs-review');
    expect(mid.startMs).toBeGreaterThanOrEqual(r.lines[0]!.endMs);
    expect(mid.endMs).toBeLessThanOrEqual(r.lines[2]!.startMs);
    expect(r.lines[0]!.status).toBe('unreviewed');
  });

  it('caps very long words (melisma) and flags them', () => {
    const { lines } = parsePlainLyrics('sooo long', sequentialIds());
    const r = alignLyrics(lines, [
      { text: 'sooo', startMs: 1000, endMs: 9000, probability: 0.9 },
      { text: 'long', startMs: 9000, endMs: 9500, probability: 0.9 },
    ], { durationMs: 12_000, maxWordMs: 3000 });
    expect(r.lines[0]!.words[0]!.endMs).toBe(4000);
    expect(r.lines[0]!.words[0]!.issue?.kind).toBe('too-long');
  });

  it('handles an empty transcript without inventing words', () => {
    const { lines } = parsePlainLyrics('one two\nthree four', sequentialIds());
    const r = alignLyrics(lines, [], { durationMs: 10_000, vocalRegions: [{ startMs: 2000, endMs: 8000 }] });
    expect(r.lines.every((l) => l.status === 'needs-review')).toBe(true);
    expect(r.lines[0]!.startMs).toBeGreaterThanOrEqual(2000);
    expect(r.lines[1]!.endMs).toBeLessThanOrEqual(8000);
  });
});
