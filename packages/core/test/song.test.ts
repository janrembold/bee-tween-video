import { describe, expect, it } from 'vitest';
import { buildCues, cueAt, cueOpacity, guessLanguage, neighbourCues, parseLyrics, readSong, videoFileName } from '../src';

const line = (id: string, startMs: number, endMs: number) => ({ id, text: id, startMs, endMs });

describe('what is on screen', () => {
  it('shows a line just before it is sung and holds it through short gaps', () => {
    const cues = buildCues([line('a', 1000, 3000), line('b', 4000, 5000)], 60_000);
    expect(cues).toMatchObject([{ showMs: 880, hideMs: 3880 }, { showMs: 3880, hideMs: 5800 }]);
  });
  it('clears the screen in long pauses and skips lines without times', () => {
    const cues = buildCues([line('a', 1000, 3000), line('x', 0, 0), line('b', 20_000, 22_000)], 60_000);
    expect(cueAt(cues, 3500)?.id).toBe('a');
    expect(cueAt(cues, 10_000)).toBeUndefined();
    expect(cueAt(cues, 20_000)?.id).toBe('b');
  });
  it('keeps the lines before and after around the current one, also in pauses', () => {
    const cues = buildCues([line('a', 5000, 7000), line('b', 7500, 9000), line('c', 20_000, 22_000)], 60_000);
    const { previous, next } = neighbourCues(cues);
    const at = (ms: number) => [previous, cues, next].map((list) => cueAt(list, ms)?.id);
    expect(at(1000)).toEqual([undefined, undefined, 'a']);
    expect(at(6000)).toEqual([undefined, 'a', 'b']);
    expect(at(8000)).toEqual(['a', 'b', 'c']);
    expect(at(15_000)).toEqual(['b', undefined, 'c']);
    expect(at(21_000)).toEqual(['b', 'c', undefined]);
    expect(at(30_000)).toEqual([undefined, undefined, undefined]);
  });
  it('fades in around the first word', () => {
    const [cue] = buildCues([line('a', 5000, 7000)], 60_000);
    expect(cueOpacity(cue!, 4880)).toBe(0);
    expect(cueOpacity(cue!, 5100)).toBe(1);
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
