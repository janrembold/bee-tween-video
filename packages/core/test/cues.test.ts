import { describe, expect, it } from 'vitest';
import { BASE_LAYOUT, buildCues, cueAt, distributeWords, parsePlainLyrics, sequentialIds, titleWindows, createProject } from '../src';

function timedLines(spec: [number, number][]) {
  const { lines } = parsePlainLyrics(spec.map((_, i) => `line ${i}`).join('\n'), sequentialIds());
  return lines.map((l, i) => distributeWords({ ...l, startMs: spec[i]![0], endMs: spec[i]![1] }));
}

const opts = { leadInMs: 150, globalOffsetMs: 0, fadeOutMs: 300, durationMs: 60_000, layout: BASE_LAYOUT };

describe('cues', () => {
  it('applies lead-in and holds through short gaps', () => {
    const cues = buildCues(timedLines([[1000, 3000], [3500, 5000]]), opts);
    expect(cues[0]!.showMs).toBe(850);
    expect(cues[0]!.hideMs).toBe(3350); // next show
    expect(cues[0]!.continuesIntoNext).toBe(true);
    expect(cues[1]!.hideMs).toBe(5000 + BASE_LAYOUT.tailMs + 300);
  });
  it('clears the screen in instrumental gaps', () => {
    const cues = buildCues(timedLines([[1000, 3000], [20_000, 22_000]]), opts);
    expect(cues[0]!.continuesIntoNext).toBe(false);
    expect(cues[0]!.hideMs).toBe(3700);
  });
  it('enforces minimum display time without overlapping', () => {
    const cues = buildCues(timedLines([[1000, 1100], [1300, 1400]]), opts);
    expect(cues[0]!.hideMs).toBe(cues[1]!.showMs);
    for (let i = 1; i < cues.length; i++) expect(cues[i]!.showMs).toBeGreaterThanOrEqual(cues[i - 1]!.hideMs);
  });
  it('applies global offset', () => {
    const cues = buildCues(timedLines([[1000, 2000]]), { ...opts, globalOffsetMs: 500 });
    expect(cues[0]!.startMs).toBe(1500);
  });
  it('finds the cue at a time', () => {
    const cues = buildCues(timedLines([[1000, 2000], [10_000, 11_000]]), opts);
    expect(cueAt(cues, 900)?.lineId).toBe(cues[0]!.lineId);
    expect(cueAt(cues, 5000)).toBeUndefined();
    expect(cueAt(cues, 10_000)?.lineId).toBe(cues[1]!.lineId);
  });
});

describe('intro and outro windows', () => {
  it('shortens the intro before early vocals and skips it when there is no room', () => {
    const p = createProject({ title: 'Placeholder Song' });
    p.durationMs = 60_000;
    p.template.intro.enabled = true;
    p.template.outro.enabled = true;
    const early = buildCues(timedLines([[3000, 5000], [50_000, 52_000]]), opts);
    const w = titleWindows(p, early);
    expect(w.intro!.endMs).toBe(2850 - 250);
    expect(w.intro!.lines).toEqual(['Bee Tween', 'Placeholder Song']);
    expect(w.outro!.startMs).toBe(55_000);
    const immediate = buildCues(timedLines([[200, 5000], [58_000, 59_500]]), opts);
    const w2 = titleWindows(p, immediate);
    expect(w2.intro).toBeNull();
    expect(w2.outro).toBeNull();
  });
});
