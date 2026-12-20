import { describe, expect, it } from 'vitest';
import { youtubeLoudness } from '@bee/core';
import { parseEbur128Summary } from '../src/media';

const SAMPLE = `[Parsed_ebur128_0 @ 0x1] Summary:

  Integrated loudness:
    I:          -8.7 LUFS
    Threshold: -18.9 LUFS

  Loudness range:
    LRA:         5.2 LU
    Threshold: -28.8 LUFS

  True peak:
    Peak:        0.3 dBFS`;

describe('loudness', () => {
  it('parses the ebur128 summary', () => {
    expect(parseEbur128Summary(SAMPLE)).toEqual({ integratedLufs: -8.7, truePeakDbtp: 0.3, rangeLu: 5.2 });
  });
  it('returns null for silence (-inf)', () => {
    expect(parseEbur128Summary('Summary:\n  I:  -inf LUFS')).toBeNull();
  });
  it('computes the YouTube reduction, never a boost', () => {
    expect(youtubeLoudness(-8.7).reductionDb).toBe(5.3);
    expect(youtubeLoudness(-18).reductionDb).toBe(0);
  });
});
