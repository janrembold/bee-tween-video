import { createProject, type Cue } from '@bee/core';
import { describe, expect, it } from 'vitest';
import { idleOpacity, logBands, styleForFormat } from '../src/stream';

const cue = (showMs: number, hideMs: number) => ({ showMs, hideMs }) as Cue;

describe('Stream Lounge', () => {
  it('shows the artist only in long gaps between lyrics', () => {
    const cues = [cue(5000, 8000), cue(9000, 12_000), cue(20_000, 23_000)];
    expect(idleOpacity(cues, 1000)).toBe(1);
    expect(idleOpacity(cues, 6000)).toBe(0);
    expect(idleOpacity(cues, 8500)).toBe(0); // 1 s breath
    expect(idleOpacity(cues, 12_350)).toBeCloseTo(0.5);
    expect(idleOpacity(cues, 16_000)).toBe(1);
    expect(idleOpacity(cues, 30_000)).toBe(1);
  });

  it('maps a tone to the matching band and silence to zero', () => {
    const spectrum = new Array<number>(1024).fill(0);
    expect(logBands(spectrum, 48_000, 56).every((v) => v === 0)).toBe(true);
    spectrum[Math.round(1000 / (24_000 / 1024))] = 0.5;
    const bands = logBands(spectrum, 48_000, 56);
    const expected = Math.floor((Math.log(1000 / 60) / Math.log(11_000 / 60)) * 56);
    expect(Math.abs(bands.indexOf(Math.max(...bands)) - expected)).toBeLessThanOrEqual(1);
    expect(Math.max(...bands)).toBeLessThanOrEqual(1);
  });

  it('uses the full width in vertical and square videos, other templates stay unchanged', () => {
    const p = createProject({ title: 'X', templateId: 'stream-lounge' });
    expect(styleForFormat(p, p.template.text, 1920, 1080).maxWidth).toBe(0.5);
    expect(styleForFormat(p, p.template.text, 1080, 1920).maxWidth).toBe(1);
    expect(styleForFormat(p, p.template.text, 1080, 1080).maxWidth).toBe(1);
    const other = createProject({ title: 'X' });
    expect(styleForFormat(other, other.template.text, 1080, 1920)).toBe(other.template.text);
  });
});
