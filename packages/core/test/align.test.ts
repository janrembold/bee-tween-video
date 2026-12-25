import { describe, expect, it } from 'vitest';
import { alignLyrics, alignSequences, keepFixed, parseLyrics, sequentialIds, setLineStart, transcriptToLines, wordOnset, wordSimilarity, type TranscriptWord } from '../src';

const lines = (text: string) => parseLyrics(text, sequentialIds());
/** Every word lasts from the end of the previous one, like Whisper reports it. */
const words = (...w: [string, number, number][]): TranscriptWord[] => w.map(([text, startMs, endMs]) => ({ text, startMs, endMs }));

describe('matching', () => {
  it('accepts spelling and sound variants', () => {
    expect(wordSimilarity('lovin', 'loving')).toBeGreaterThan(0.8);
    expect(wordSimilarity('night', 'nite')).toBeGreaterThanOrEqual(0.6);
    expect(wordSimilarity('heart', 'table')).toBeLessThan(0.6);
  });
  it('skips extra and missing words', () => {
    const pairs = alignSequences(['a', 'b', 'c', 'd'], ['x', 'a', 'b', 'yeah', 'd']);
    expect(pairs.filter((p) => p.sim === 1).map((p) => [p.li, p.ti])).toEqual([[0, 1], [1, 2], [3, 4]]);
  });
});

describe('line times', () => {
  it('does not start a line in the pause before it', () => {
    // "You" is reported from the end of the previous line, but sung right before "are".
    const r = alignLyrics(lines('what you see\nYou are free'), words(['what', 1000, 1300], ['you', 1300, 1500], ['see', 1500, 2000], ['You', 2000, 4500], ['are', 4500, 4800], ['free', 4800, 5400]), 10_000);
    expect(r[1]!.startMs).toBe(4120);
    expect(r[1]!.endMs).toBe(5400);
  });
  it('keeps the start of words with a normal length', () => {
    expect(wordOnset({ text: 'where', startMs: 1000, endMs: 1320 })).toBe(1000);
  });
  it('keeps the text and puts repeated lines at their own place', () => {
    const r = alignLyrics(lines('Ten days\nTen days'), words(['ten', 1000, 1200], ['days', 1200, 1600], ['ten', 5000, 5200], ['days', 5200, 5600]), 9000);
    expect(r.map((l) => [l.text, l.startMs])).toEqual([['Ten days', 1000], ['Ten days', 5000]]);
  });
  it('estimates missing words at the edges and marks unheard lines', () => {
    const r = alignLyrics(lines('oh alpha\nmissing line\nbeta'), words(['alpha', 2000, 2400], ['beta', 9000, 9300]), 12_000);
    expect(r[0]!.startMs).toBe(1840);
    expect(r[1]).toMatchObject({ guessed: true });
    expect(r[1]!.startMs).toBeGreaterThanOrEqual(r[0]!.endMs);
    expect(r[1]!.endMs).toBeLessThanOrEqual(9000);
  });
  it('builds lines from the recognition when there are no lyrics', () => {
    const r = transcriptToLines(words(['Hello', 500, 900], ['there.', 900, 1300], ['You', 1300, 4000], ['came', 4000, 4300]));
    expect(r.map((l) => [l.text, l.startMs])).toEqual([['Hello there.', 500], ['You came', 3620]]);
  });
  it('keeps starts that were set by hand', () => {
    const before = setLineStart(alignLyrics(lines('a b\na b'), words(['a', 1000, 1100], ['b', 1100, 1900], ['a', 5000, 5100], ['b', 5100, 5900]), 9000), 'l_2', 5200);
    const again = keepFixed(alignLyrics(lines('a b\na b'), words(['a', 1000, 1100], ['b', 1100, 1900], ['a', 5000, 5100], ['b', 5100, 5900]), 9000), before);
    expect(again.map((l) => l.startMs)).toEqual([1000, 5200]);
  });
});
