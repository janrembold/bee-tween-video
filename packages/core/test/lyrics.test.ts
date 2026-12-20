import { describe, expect, it } from 'vitest';
import { applyTaps, distributeWords, editLineText, linesToPlainText, mergeLines, normalizeWord, parsePlainLyrics, sequentialIds, setLineTimes, shiftLines, splitLine } from '../src';

const TEXT = `[Verse 1]
Lorem ipsum dolor sit
Amet, consectetur

[Chorus]
Ünïcode wörds — straße
(Bridge)
Ten days to live`;

describe('plain lyrics parsing', () => {
  it('detects sections and keeps text verbatim', () => {
    const { sections, lines } = parsePlainLyrics(TEXT, sequentialIds());
    expect(sections.map((s) => [s.label, s.kind])).toEqual([
      ['Verse 1', 'verse'],
      ['Chorus', 'chorus'],
      ['Bridge', 'bridge'],
    ]);
    expect(lines.map((l) => l.text)).toEqual(['Lorem ipsum dolor sit', 'Amet, consectetur', 'Ünïcode wörds — straße', 'Ten days to live']);
    expect(lines[2]!.sectionId).toBe(sections[1]!.id);
    expect(lines[0]!.words.map((w) => w.text)).toEqual(['Lorem', 'ipsum', 'dolor', 'sit']);
  });
  it('round-trips to plain text', () => {
    const { sections, lines } = parsePlainLyrics(TEXT, sequentialIds());
    const again = parsePlainLyrics(linesToPlainText(lines, sections), sequentialIds());
    expect(again.lines.map((l) => l.text)).toEqual(lines.map((l) => l.text));
  });
  it('normalises words for matching only', () => {
    expect(normalizeWord('Amet,')).toBe('amet');
    expect(normalizeWord('Lovin’')).toBe('lovin');
    expect(normalizeWord('Ünïcode')).toBe('unicode');
    expect(normalizeWord('—')).toBe('');
  });
});

describe('timing edits', () => {
  const ids = sequentialIds();
  const base = parsePlainLyrics('one two three four', ids).lines[0]!;
  const timed = distributeWords({ ...base, startMs: 1000, endMs: 3000 });

  it('distributes words proportionally', () => {
    expect(timed.words[0]!.startMs).toBe(1000);
    expect(timed.words.at(-1)!.endMs).toBe(3000);
    for (let i = 1; i < timed.words.length; i++) expect(timed.words[i]!.startMs).toBe(timed.words[i - 1]!.endMs);
  });
  it('scales words when line times change', () => {
    const moved = setLineTimes(timed, 2000, 6000);
    expect(moved.words[0]!.startMs).toBe(2000);
    expect(moved.words.at(-1)!.endMs).toBe(6000);
  });
  it('splits and merges lines', () => {
    const [a, b] = splitLine(timed, 2, ids);
    expect(a.text).toBe('one two');
    expect(b.text).toBe('three four');
    expect(a.endMs).toBeLessThanOrEqual(b.startMs);
    const merged = mergeLines(a, b);
    expect(merged.text).toBe('one two three four');
    expect(merged.startMs).toBe(1000);
    expect(merged.endMs).toBe(3000);
  });
  it('shifts selected lines and never below zero', () => {
    const [l] = shiftLines([timed], new Set([timed.id]), -5000);
    expect(l!.startMs).toBe(0);
    expect(l!.endMs).toBe(2000);
  });
  it('keeps timing of unchanged words when editing text', () => {
    const edited = editLineText(timed, 'one two 3 four', ids);
    expect(edited.text).toBe('one two 3 four');
    expect(edited.words[0]!.startMs).toBe(timed.words[0]!.startMs);
    expect(edited.words[3]!.endMs).toBe(timed.words[3]!.endMs);
    expect(edited.words[2]!.endMs).toBeGreaterThan(edited.words[2]!.startMs);
  });
  it('applies tap sync marks', () => {
    const { lines } = parsePlainLyrics('a b\nc d\ne f', ids);
    const out = applyTaps(lines, [
      { lineId: lines[0]!.id, atMs: 1000 },
      { lineId: lines[1]!.id, atMs: 3000 },
      { lineId: lines[2]!.id, atMs: 5000 },
    ], { durationMs: 10_000 });
    expect(out.map((l) => [l.startMs, l.endMs, l.source])).toEqual([
      [1000, 2920, 'tap'],
      [3000, 4920, 'tap'],
      [5000, 10000 - 80, 'tap'],
    ]);
  });
});
