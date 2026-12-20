import { describe, expect, it } from 'vitest';
import { buildCues, chorusWeight, createProject, musicalEffects, musicalMotion, parsePlainLyrics, sequentialIds, setLineTimes } from '../src';

function setup(bpm?: number) {
  const p = createProject({ title: 'T', now: new Date(0) });
  const parsed = parsePlainLyrics('[Verse]\na\nb\n[Chorus]\nc\nd\n[Verse 2]\ne', sequentialIds());
  p.sections = parsed.sections;
  p.lyrics = parsed.lines.map((l, i) => setLineTimes(l, 10_000 + i * 6000, 10_000 + i * 6000 + 4000));
  p.durationMs = 60_000;
  if (bpm) p.analysis = { bpm };
  const cues = buildCues(p.lyrics, { leadInMs: 0, globalOffsetMs: 0, fadeOutMs: 300, durationMs: p.durationMs, layout: p.template.layout });
  return { p, cues };
}

describe('musical motion', () => {
  it('is off for projects without the flag (old projects render unchanged)', () => {
    const { p, cues } = setup(120);
    delete p.template.background.musicalMotion;
    expect(musicalMotion(p, cues)).toBeNull();
    expect(musicalEffects(p.template.background, null, 1000).extraScale).toBe(1);
  });
  it('finds the chorus and eases into it', () => {
    const { p, cues } = setup(120);
    const m = musicalMotion(p, cues)!;
    expect(m.beatMs).toBe(500);
    expect(m.chorus).toHaveLength(1);
    expect(chorusWeight(m, 5_000)).toBe(0);
    expect(chorusWeight(m, 25_000)).toBe(1);
    const mid = chorusWeight(m, m.chorus[0]!.startMs);
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(1);
  });
  it('scales travel with tempo and snaps crossfades to beats', () => {
    const slow = musicalMotion(setup(70).p, setup(70).cues)!;
    const fast = musicalMotion(setup(120).p, setup(120).cues)!;
    expect(slow.travelFactor).toBeLessThan(fast.travelFactor);
    const { p } = setup(120);
    const r = musicalEffects({ ...p.template.background, crossfadeMs: 1400 }, fast, 0);
    expect(r.fx.crossfadeMs % 500).toBe(0);
  });
  it('is deterministic', () => {
    const { p, cues } = setup(97);
    const m = musicalMotion(p, cues)!;
    expect(musicalEffects(p.template.background, m, 23_456)).toEqual(musicalEffects(p.template.background, m, 23_456));
  });
});
