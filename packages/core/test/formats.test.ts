import { describe, expect, it } from 'vitest';
import { detectFormat, exportLyrics, importLyrics, parseLrc, parseSrt, parseVtt, sequentialIds, toLrc, toSrt, toVtt } from '../src';

const SRT = `1
00:00:01,000 --> 00:00:03,500
Lorem ipsum dolor

2
00:00:04,000 --> 00:00:06,000
<i>Sit amet</i>

3
broken --> line
nothing
`;

describe('SRT', () => {
  it('parses cues, strips markup, warns on broken blocks', () => {
    const r = parseSrt(SRT, sequentialIds());
    expect(r.lines.map((l) => [l.text, l.startMs, l.endMs])).toEqual([
      ['Lorem ipsum dolor', 1000, 3500],
      ['Sit amet', 4000, 6000],
    ]);
    expect(r.warnings.length).toBe(1);
    expect(r.lines[0]!.words.length).toBe(3);
    expect(r.lines[0]!.source).toBe('import');
  });
  it('round-trips', () => {
    const r = parseSrt(SRT, sequentialIds());
    const again = parseSrt(toSrt(r.lines), sequentialIds());
    expect(again.lines.map((l) => [l.text, l.startMs, l.endMs])).toEqual(r.lines.map((l) => [l.text, l.startMs, l.endMs]));
  });
});

describe('WebVTT', () => {
  it('parses with header, notes and cue ids', () => {
    const vtt = `WEBVTT

NOTE a comment

intro
00:00:01.000 --> 00:00:02.000 align:center
<v Singer>Hello there</v>

00:02.500 --> 00:03.000
Short form
`;
    const r = parseVtt(vtt, sequentialIds());
    expect(r.lines.map((l) => [l.text, l.startMs, l.endMs])).toEqual([
      ['Hello there', 1000, 2000],
      ['Short form', 2500, 3000],
    ]);
    const again = parseVtt(toVtt(r.lines), sequentialIds());
    expect(again.lines.length).toBe(2);
  });
});

describe('LRC', () => {
  it('parses tags, multi-timestamps, sections and offset', () => {
    const lrc = `[ar:Bee Tween]
[ti:Placeholder]
[offset:500]
[Chorus]
[00:10.00][00:30.00]Repeat me
[00:15.50]Second line
[00:20.00]
`;
    const r = parseLrc(lrc, sequentialIds(), 60_000);
    expect(r.meta.ar).toBe('Bee Tween');
    expect(r.lines.map((l) => [l.text, l.startMs])).toEqual([
      ['Repeat me', 9500],
      ['Second line', 15000],
      ['Repeat me', 29500],
    ]);
    expect(r.lines[1]!.endMs).toBe(19450); // until the empty timestamp, minus gap
    expect(r.sections[0]!.kind).toBe('chorus');
  });
  it('parses enhanced LRC word times', () => {
    const r = parseLrc('[00:01.00] <00:01.00> one <00:01.50> two <00:02.20> three\n[00:04.00]next', sequentialIds());
    const w = r.lines[0]!.words;
    expect(w.map((x) => x.startMs)).toEqual([1000, 1500, 2200]);
    expect(w[0]!.endMs).toBe(1500);
    expect(detectFormat('x.lrc', '[00:01.00] <00:01.00> one')).toBe('elrc');
  });
  it('exports lrc and enhanced lrc', () => {
    const r = parseSrt(SRT, sequentialIds());
    const out = toLrc(r.lines, { artist: 'Bee Tween', title: 'T' });
    expect(out).toContain('[ar:Bee Tween]');
    expect(out).toContain('[00:01.00]Lorem ipsum dolor');
    expect(toLrc(r.lines, {}, true)).toMatch(/\[00:01\.00\] <00:01\.00> Lorem/);
  });
});

describe('dispatch', () => {
  it('detects formats', () => {
    expect(detectFormat('a.srt', '')).toBe('srt');
    expect(detectFormat('a.txt', 'WEBVTT\n\n')).toBe('vtt');
    expect(detectFormat('a.txt', '[00:01.00]x')).toBe('lrc');
    expect(detectFormat('a.txt', '[Verse]\nhello')).toBe('txt');
  });
  it('json export is lossless', () => {
    const r = importLyrics('a.srt', SRT, { ids: sequentialIds() });
    const json = exportLyrics('json', r.lines, r.sections);
    const back = importLyrics('a.json', json);
    expect(back.lines).toEqual(r.lines);
  });
  it('rejects invalid json', () => {
    expect(() => importLyrics('a.json', '{"format":"nope"}')).toThrow(/Ungültige/);
  });
});
