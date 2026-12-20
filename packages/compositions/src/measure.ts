import type { FontSpec, MeasureFn } from '@bee/layout';
import { approximateMeasure } from '@bee/layout';

let ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null = null;
const cache = new Map<string, number>();

function getCtx() {
  if (ctx) return ctx;
  if (typeof OffscreenCanvas !== 'undefined') ctx = new OffscreenCanvas(1, 1).getContext('2d');
  else if (typeof document !== 'undefined') ctx = document.createElement('canvas').getContext('2d');
  return ctx;
}

/** Canvas based text measurement (same engine as the renderer's Chromium). */
export const canvasMeasure: MeasureFn = (text: string, font: FontSpec) => {
  const key = `${font.fontStyle}|${font.fontWeight}|${font.fontSize}|${font.fontFamily}|${font.letterSpacingEm}|${text}`;
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  const c = getCtx();
  if (!c) return approximateMeasure(text, font);
  c.font = `${font.fontStyle} ${font.fontWeight} ${font.fontSize}px "${font.fontFamily}"`;
  const chars = [...text].length;
  const width = c.measureText(text).width + Math.max(0, chars - 1) * font.letterSpacingEm * font.fontSize;
  cache.set(key, width);
  return width;
};

export const clearMeasureCache = () => cache.clear();
