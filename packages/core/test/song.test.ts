import { describe, expect, it } from 'vitest';
import { currentLine, guessLanguage, lyricScroll, parseLyrics, readSong, videoFileName, visibleLines } from '../src';

const line = (id: string, startMs: number, endMs: number) => ({ id, text: id, startMs, endMs });

describe('what is on screen', () => {
  const scroll = lyricScroll([line('a', 5000, 7000), line('x', 0, 0), line('b', 7500, 9000), line('c', 20_000, 22_000)]);
  const at = (ms: number) => Object.fromEntries(visibleLines(scroll, ms).map((l) => [l.id, [l.offset, l.opacity]]));

  it('shows the current line with its neighbours at half strength', () => {
    expect(at(3000)).toEqual({ a: [1, 0.5] });
    expect(at(5000)).toEqual({ a: [0, 1], b: [1, 0.5] });
    expect(at(7500)).toEqual({ a: [-1, 0.5], b: [0, 1], c: [1, 0.5] });
    expect(currentLine(scroll, 3000)).toBeUndefined();
    expect(currentLine(scroll, 7500)?.id).toBe('b');
  });
  it('moves up before the line is sung and arrives in time', () => {
    expect(at(6800)).toEqual(at(5000));
    expect(at(7150)).toEqual({ a: [-0.5, 0.75], b: [0.5, 0.75], c: [1.5, 0.25] });
  });
  it('dims in a pause without moving and leaves after the last line', () => {
    expect(at(15_000)).toEqual({ a: [-1, 0.5], b: [0, 0.5], c: [1, 0.5] });
    expect(at(30_000)).toEqual({});
  });
  it('never jumps from one frame to the next', () => {
    const quick = lyricScroll([line('a', 500, 900), line('b', 1200, 1500), line('c', 1900, 2600), line('d', 8000, 9000)]);
    let before = new Map(visibleLines(quick, 0).map((l) => [l.id, l]));
    for (let ms = 33; ms < 11_000; ms += 33) {
      const now = new Map(visibleLines(quick, ms).map((l) => [l.id, l]));
      for (const id of 'abcd') {
        const [p, n] = [before.get(id), now.get(id)];
        expect(Math.abs((n?.opacity ?? 0) - (p?.opacity ?? 0))).toBeLessThan(0.17);
        if (p && n) expect(Math.abs(n.offset - p.offset)).toBeLessThan(0.3);
      }
      before = now;
    }
  });
});

describe('lyrics', () => {
  it('drops section markers from plain text', () => {
    expect(parseLyrics('[Verse 1]\r\nHello  \n\n(Chorus):\n(ooh ooh)\nThere').map((l) => l.text)).toEqual(['Hello', '(ooh ooh)', 'There']);
  });
  it('reads LRC with offset, repeated and empty stamps', () => {
    const r = parseLyrics('[ti:Song]\n[offset:100]\n[00:01.10]One\n[00:03.10]\n[00:10.1][00:20.10]Two');
    expect(r.map((l) => [l.text, l.startMs, l.endMs])).toEqual([['One', 1000, 3000], ['Two', 10_000, 18_000], ['Two', 20_000, 28_000]]);
  });
  it('reads SRT and WebVTT', () => {
    const srt = '1\n00:00:01,500 --> 00:00:03,000\n<i>First</i>\nline\n\n2\n00:01:00,000 --> 00:01:02,000\nSecond';
    expect(parseLyrics(srt).map((l) => [l.text, l.startMs, l.endMs])).toEqual([['First line', 1500, 3000], ['Second', 60_000, 62_000]]);
    expect(parseLyrics('WEBVTT\n\n00:01.000 --> 00:02.000\nHi')).toMatchObject([{ text: 'Hi', startMs: 1000 }]);
  });
  it('guesses the language', () => {
    expect(guessLanguage('Ich weiß nicht wie du das machst')).toBe('de');
    expect(guessLanguage('You are safe now')).toBe('en');
    expect(guessLanguage(' ')).toBeNull();
  });
});

describe('songs', () => {
  const v1 = {
    schemaVersion: 1, id: 'p', slug: 'demo', title: 'Demo', artist: 'Bee Tween', durationMs: 9000, audio: null, lyricsText: 'You are\nHere', sections: [],
    backgrounds: [{ id: 'g', kind: 'gradient' }, { id: 'b', kind: 'image', path: 'assets/images/a.jpg' }],
    timing: { globalOffsetMs: 100, leadInMs: 150 },
    lyrics: [
      { id: 'a', text: 'You are', startMs: 1000, endMs: 3800, source: 'alignment', words: [{ text: 'You', startMs: 1000, endMs: 3500, source: 'alignment' }, { text: 'are', startMs: 3500, endMs: 3800, source: 'alignment' }] },
      { id: 'b', text: 'Here', startMs: 4000, endMs: 8000, source: 'tap', words: [{ text: 'Here', startMs: 4000, endMs: 8000, source: 'tap' }] },
    ],
    createdAt: 'x', updatedAt: 'x',
  };
  it('converts songs of the old studio and corrects automatic times', () => {
    const { song, migrated } = readSong(v1);
    expect(migrated).toBe(true);
    expect(song.image).toBe('assets/images/a.jpg');
    expect(song.lines).toMatchObject([{ startMs: 3220, endMs: 3900 }, { startMs: 4100, fixed: true }]);
    expect(readSong(song).migrated).toBe(false);
  });
  it('makes safe file names', () => {
    expect(videoFileName({ artist: 'Bee Tween', title: 'What / Why?' })).toBe('Bee Tween - What Why (Official Lyric Video).mp4');
  });
});
