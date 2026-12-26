import { isTimed, type Line } from './song';

/** One step up. It ends exactly when the new line is sung, so it starts this much earlier. */
const MOVE_MS = 700;
/** Lines that follow each other quickly get a shorter step, but the previous one still has its moment. */
const MOVE_SHARE = 0.7;
/** In longer pauses the sung line dims after a moment and waits in its place. */
const PAUSE_MS = 1600;
const TAIL_MS = 800;
const DIM_MS = 700;

type Step = Line & { moveMs: number; dimMs: number };
export type LyricScroll = { steps: Step[]; endMs: number };

/** A line on screen. offset 0 = current place, -1 = one row above, 1 = one row below. */
export type VisibleLine = { id: string; text: string; offset: number; opacity: number };

const progress = (ms: number, from: number, duration: number) => Math.max(0, Math.min(1, (ms - from) / duration));
const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);

export function lyricScroll(lines: Line[]): LyricScroll {
  const timed = lines.filter(isTimed).sort((a, b) => a.startMs - b.startMs);
  const moves = timed.map((l, i) => l.startMs - Math.min(MOVE_MS, (l.startMs - (timed[i - 1]?.startMs ?? 0)) * MOVE_SHARE));
  return {
    steps: timed.map((l, i) => ({ ...l, moveMs: moves[i]!, dimMs: (moves[i + 1] ?? Infinity) - l.endMs > PAUSE_MS ? l.endMs + TAIL_MS : Infinity })),
    endMs: (timed.at(-1)?.endMs ?? 0) + TAIL_MS,
  };
}

/** Position in the lyrics: 2 = the third line is current, 2.5 = half way from the third to the fourth. */
function position(steps: Step[], ms: number): number {
  const i = steps.findLastIndex((s) => s.moveMs <= ms);
  if (i < 0) return -1;
  const { moveMs, startMs } = steps[i]!;
  return i - 1 + ease(progress(ms, moveMs, Math.max(1, startMs - moveMs)));
}

/** The line that is current for the viewer, undefined before the first one. */
export const currentLine = ({ steps }: LyricScroll, ms: number): Line | undefined => steps[Math.round(position(steps, ms))];

/** Everything on screen at a time: the current line at full strength, its neighbours at half. */
export function visibleLines({ steps, endMs }: LyricScroll, ms: number): VisibleLine[] {
  const at = position(steps, ms);
  const all = ease(progress(ms, 0, DIM_MS)) * (1 - ease(progress(ms, endMs, DIM_MS)));
  return steps.flatMap(({ id, text, dimMs }, i) => {
    const offset = i - at;
    const dimmed = Math.max(Math.abs(offset), dimMs === Infinity ? 0 : ease(progress(ms, dimMs, DIM_MS)));
    const opacity = (1 - dimmed / 2) * all;
    return opacity > 0 ? [{ id, text, offset, opacity }] : [];
  });
}
