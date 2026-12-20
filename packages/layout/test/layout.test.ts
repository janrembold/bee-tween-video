import { describe, expect, it } from 'vitest';
import { approximateMeasure, aspectAdjust, layoutLine, safeRect, scaleForResolution, type FontSpec } from '../src';

const font: FontSpec = { fontFamily: 'Test', fontWeight: 500, fontStyle: 'normal', fontSize: 76, letterSpacingEm: 0.02 };
const base = { font, maxLines: 2, minFontSize: 52, measure: approximateMeasure };

describe('layoutLine', () => {
  it('keeps short text on one line', () => {
    const r = layoutLine({ ...base, text: 'Ten days to live', maxWidth: 1500 });
    expect(r.lines).toEqual(['Ten days to live']);
    expect(r.shrunk).toBe(false);
  });
  it('breaks into two balanced lines', () => {
    const r = layoutLine({ ...base, text: 'I keep on counting every single minute that is left of us', maxWidth: 1200 });
    expect(r.lines.length).toBe(2);
    const [a, b] = r.widths;
    expect(Math.abs(a! - b!) / Math.max(a!, b!)).toBeLessThan(0.35);
  });
  it('prefers a break after punctuation', () => {
    const r = layoutLine({ ...base, text: 'When the night is over, I will hold you close again', maxWidth: 1300 });
    expect(r.lines[0]!.endsWith(',')).toBe(true);
  });
  it('avoids single-word orphans', () => {
    const r = layoutLine({ ...base, text: 'Lorem ipsum dolor sit amet consectetur adipiscing elit', maxWidth: 1350 });
    for (const l of r.lines) expect(l.split(' ').length).toBeGreaterThan(1);
  });
  it('shrinks the font before overflowing, and reports overflow at the minimum', () => {
    const long = 'Lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore';
    const shrunk = layoutLine({ ...base, text: long, maxWidth: 1600 });
    expect(shrunk.shrunk).toBe(true);
    expect(shrunk.overflow).toBe(false);
    expect(shrunk.fontSize).toBeGreaterThanOrEqual(52);
    const over = layoutLine({ ...base, text: long + ' ' + long, maxWidth: 900 });
    expect(over.overflow).toBe(true);
    expect(over.lines.length).toBeGreaterThan(2);
  });
  it('supports unicode and uppercase transform', () => {
    const r = layoutLine({ ...base, text: 'Grüße aus Köln — straße', maxWidth: 2000, textTransform: 'uppercase' });
    expect(r.lines[0]).toBe('GRÜSSE AUS KÖLN — STRASSE');
  });
});

describe('geometry helpers', () => {
  it('scales from 1080 reference', () => {
    expect(scaleForResolution(76, 1920, 1080)).toBe(76);
    expect(scaleForResolution(76, 3840, 2160)).toBe(152);
    expect(scaleForResolution(76, 1080, 1920)).toBe(76);
  });
  it('computes safe rect and aspect tweaks', () => {
    expect(safeRect(1920, 1080, { top: 0.1, right: 0.1, bottom: 0.1, left: 0.1 })).toEqual({ x: 192, y: 108, width: 1536, height: 864 });
    expect(aspectAdjust(1080, 1920).yBias).toBeGreaterThan(0);
  });
});
