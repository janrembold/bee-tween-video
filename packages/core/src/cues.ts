import { isTimed, type Line } from './song';

export type Cue = { id: string; text: string; showMs: number; hideMs: number };

export const FADE_MS = 220;
/** The text starts to appear just before the first word is sung. */
const LEAD_MS = 120;
/** After the last word the line stays for a moment, or until the next one if that follows soon. */
const TAIL_MS = 800;
const HOLD_GAP_MS = 1600;

/** Turns timed lines into what is on screen. Never more than one line at a time. */
export function buildCues(lines: Line[], durationMs: number): Cue[] {
  const timed = lines.filter(isTimed).sort((a, b) => a.startMs - b.startMs);
  return timed
    .map((l, i) => {
      const showMs = Math.max(0, l.startMs - LEAD_MS);
      const next = timed[i + 1];
      const nextShow = next ? Math.max(0, next.startMs - LEAD_MS) : durationMs;
      const hideMs = next && nextShow - l.endMs <= HOLD_GAP_MS ? nextShow : Math.min(l.endMs + TAIL_MS, nextShow);
      return { id: l.id, text: l.text, showMs, hideMs };
    })
    .filter((c) => c.hideMs > c.showMs);
}

export const cueAt = (cues: Cue[], ms: number): Cue | undefined => cues.find((c) => ms >= c.showMs && ms < c.hideMs);

/** Opacity of a cue at a time: short fades at both ends. */
export function cueOpacity(cue: Cue, ms: number): number {
  const fade = Math.min(FADE_MS, (cue.hideMs - cue.showMs) / 3);
  return Math.max(0, Math.min(1, (ms - cue.showMs) / fade, (cue.hideMs - ms) / fade));
}

/**
 * The dimmed neighbours of the current line. The next line waits below until it is sung, the previous
 * one stays above until the current line is over. In a pause both stay, with an empty place between them.
 */
export function neighbourCues(cues: Cue[]): { previous: Cue[]; next: Cue[] } {
  return {
    previous: cues.slice(0, -1).map((c, i) => ({ ...c, showMs: c.hideMs, hideMs: cues[i + 1]!.hideMs })),
    next: cues.map((c, i) => ({ ...c, showMs: cues[i - 1]?.showMs ?? 0, hideMs: c.showMs })).filter((c) => c.hideMs > c.showMs),
  };
}
