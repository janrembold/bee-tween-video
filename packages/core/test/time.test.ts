import { describe, expect, it } from 'vitest';
import { durationInFrames, formatClock, formatLrcTime, formatSrtTime, formatTimecode, formatVttTime, frameToMs, msToFrame, parseTimestamp } from '../src';

describe('time conversion', () => {
  it('converts ms to frames and back at 30 fps', () => {
    expect(msToFrame(1000, 30)).toBe(30);
    expect(msToFrame(150, 30)).toBe(5); // 4.5 rounds to 5
    expect(frameToMs(45, 30)).toBe(1500);
    expect(durationInFrames(1001, 30)).toBe(31);
    expect(durationInFrames(0, 30)).toBe(1);
  });
  it('formats timestamps', () => {
    expect(formatSrtTime(3_723_456)).toBe('01:02:03,456');
    expect(formatVttTime(83_456)).toBe('00:01:23.456');
    expect(formatLrcTime(83_456)).toBe('01:23.46');
    expect(formatClock(83_456)).toBe('01:23.456');
    expect(formatClock(-500)).toBe('-00:00.500');
    expect(formatTimecode(1500, 30)).toBe('00:01:15');
  });
  it('parses timestamps', () => {
    expect(parseTimestamp('01:02:03,456')).toBe(3_723_456);
    expect(parseTimestamp('00:01:23.456')).toBe(83_456);
    expect(parseTimestamp('01:23.45')).toBe(83_450);
    expect(parseTimestamp('1:23')).toBe(83_000);
    expect(parseTimestamp('12.5')).toBe(12_500);
    expect(parseTimestamp('01:75.00')).toBeNull();
    expect(parseTimestamp('abc')).toBeNull();
  });
  it('round-trips srt time', () => {
    for (const ms of [0, 1, 999, 59_999, 3_599_999, 7_200_000]) expect(parseTimestamp(formatSrtTime(ms))).toBe(ms);
  });
});
