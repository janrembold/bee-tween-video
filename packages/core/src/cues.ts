import type { LayoutConfig, LyricLine } from './schema';
import { isTimed, withOffset } from './timing';

/** A block of text that is on screen for a time range. One cue per visible lyric line. */
export type Cue = {
  lineId: string;
  /** When the cue starts appearing (fade in begins). */
  showMs: number;
  /** When the cue is fully gone (fade out ends). */
  hideMs: number;
  /** Sung start/end of the line (after offset). */
  startMs: number;
  endMs: number;
  /** True if the next cue follows directly (no empty screen in between). */
  continuesIntoNext: boolean;
  line: LyricLine;
};

export type CueOptions = {
  leadInMs: number;
  globalOffsetMs: number;
  fadeOutMs: number;
  durationMs: number;
  layout: Pick<LayoutConfig, 'minDisplayMs' | 'holdGapMs' | 'instrumentalGapMs' | 'tailMs'>;
};

/**
 * Turns timed lines into display cues.
 * - Text appears `leadInMs` before the sung start.
 * - It stays until the next line appears if the gap is short (avoids flicker),
 *   otherwise it stays `tailMs` after the last word and fades out.
 * - Long gaps (instrumentals) always clear the screen.
 * - Every cue lasts at least `minDisplayMs` if there is room.
 */
export function buildCues(lines: LyricLine[], opts: CueOptions): Cue[] {
  const timed = withOffset(
    lines.filter((l) => isTimed(l) && !l.hidden),
    opts.globalOffsetMs,
  ).sort((a, b) => a.startMs - b.startMs);

  const cues: Cue[] = [];
  for (let i = 0; i < timed.length; i++) {
    const line = timed[i]!;
    const next = timed[i + 1];
    const showMs = Math.max(0, line.startMs - opts.leadInMs);
    const nextShow = next ? Math.max(0, next.startMs - opts.leadInMs) : opts.durationMs;
    const naturalEnd = line.endMs + opts.layout.tailMs + opts.fadeOutMs;
    const gapToNext = nextShow - line.endMs;
    let hideMs: number;
    let continuesIntoNext = false;
    if (next && gapToNext <= opts.layout.holdGapMs && gapToNext < opts.layout.instrumentalGapMs) {
      hideMs = nextShow;
      continuesIntoNext = true;
    } else {
      hideMs = Math.min(naturalEnd, nextShow);
    }
    // Minimum display time, without overlapping the next cue.
    if (hideMs - showMs < opts.layout.minDisplayMs) {
      hideMs = Math.min(showMs + opts.layout.minDisplayMs, nextShow);
      if (hideMs === nextShow && next) continuesIntoNext = true;
    }
    hideMs = Math.min(hideMs, opts.durationMs);
    if (hideMs <= showMs) continue;
    cues.push({ lineId: line.id, showMs, hideMs, startMs: line.startMs, endMs: line.endMs, continuesIntoNext, line });
  }
  return cues;
}

/** Returns the cue visible at a given time (or undefined). */
export function cueAt(cues: Cue[], ms: number): Cue | undefined {
  // Binary search on showMs.
  let lo = 0;
  let hi = cues.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (cues[mid]!.showMs <= ms) {
      found = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  const c = found >= 0 ? cues[found] : undefined;
  return c && ms < c.hideMs ? c : undefined;
}
