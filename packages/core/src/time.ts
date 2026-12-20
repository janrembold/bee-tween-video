/** All internal times are integer milliseconds. Frames are only derived at render time. */

export const msToFrame = (ms: number, fps: number): number => Math.round((ms * fps) / 1000);

export const frameToMs = (frame: number, fps: number): number => Math.round((frame * 1000) / fps);

export const durationInFrames = (durationMs: number, fps: number): number =>
  Math.max(1, Math.ceil((durationMs * fps) / 1000));

export const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v));

const pad = (n: number, width = 2): string => String(Math.trunc(n)).padStart(width, '0');

/** 83456 -> "01:23.456" (or "1:01:23.456" over an hour). */
export function formatClock(ms: number): string {
  const sign = ms < 0 ? '-' : '';
  const abs = Math.abs(Math.round(ms));
  const h = Math.floor(abs / 3_600_000);
  const m = Math.floor((abs % 3_600_000) / 60_000);
  const s = Math.floor((abs % 60_000) / 1000);
  const milli = abs % 1000;
  const core = `${pad(m)}:${pad(s)}.${pad(milli, 3)}`;
  return sign + (h > 0 ? `${h}:${core}` : core);
}

/** Timecode mm:ss:ff for the player. */
export function formatTimecode(ms: number, fps: number): string {
  const totalFrames = msToFrame(Math.max(0, ms), fps);
  const f = totalFrames % fps;
  const totalSeconds = Math.floor(totalFrames / fps);
  const s = totalSeconds % 60;
  const m = Math.floor(totalSeconds / 60);
  return `${pad(m)}:${pad(s)}:${pad(f)}`;
}

/** SRT style "00:01:23,456". */
export function formatSrtTime(ms: number): string {
  const abs = Math.max(0, Math.round(ms));
  const h = Math.floor(abs / 3_600_000);
  const m = Math.floor((abs % 3_600_000) / 60_000);
  const s = Math.floor((abs % 60_000) / 1000);
  return `${pad(h)}:${pad(m)}:${pad(s)},${pad(abs % 1000, 3)}`;
}

/** WebVTT style "00:01:23.456". */
export function formatVttTime(ms: number): string {
  return formatSrtTime(ms).replace(',', '.');
}

/** LRC style "01:23.45" (centiseconds). Minutes may exceed 59. */
export function formatLrcTime(ms: number): string {
  const abs = Math.max(0, Math.round(ms / 10) * 10);
  const m = Math.floor(abs / 60_000);
  const s = Math.floor((abs % 60_000) / 1000);
  const cs = Math.floor((abs % 1000) / 10);
  return `${pad(m)}:${pad(s)}.${pad(cs)}`;
}

/**
 * Parses "hh:mm:ss,mmm", "hh:mm:ss.mmm", "mm:ss.mmm", "mm:ss.xx", "mm:ss" and "ss.mmm".
 * Returns null for anything else.
 */
export function parseTimestamp(input: string): number | null {
  const t = input.trim();
  const m = /^(?:(\d+):)?(?:(\d+):)?(\d+)(?:[.,](\d{1,3}))?$/.exec(t);
  if (!m) return null;
  const [, a, b, sec, frac] = m;
  let hours = 0;
  let minutes = 0;
  if (a !== undefined && b !== undefined) {
    hours = Number(a);
    minutes = Number(b);
  } else if (a !== undefined) {
    minutes = Number(a);
  }
  const seconds = Number(sec);
  if (a !== undefined && seconds >= 60) return null;
  if (b !== undefined && minutes >= 60) return null;
  let millis = 0;
  if (frac !== undefined) millis = Math.round(Number(frac) * 10 ** (3 - frac.length));
  return ((hours * 60 + minutes) * 60 + seconds) * 1000 + millis;
}
