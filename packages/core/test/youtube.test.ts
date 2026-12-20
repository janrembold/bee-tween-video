import { describe, expect, it } from 'vitest';
import { createProject, parsePlainLyrics, sequentialIds, setLineTimes, youtubeChapters, youtubeDescription, youtubeSubtitles } from '../src';

function project(startsMs: number[], durationMs = 200_000) {
  const p = createProject({ title: 'Ten Days', artist: 'Bee Tween', now: new Date(0) });
  const parsed = parsePlainLyrics('[Verse 1]\na\n[Chorus]\nb\n[Verse 2]\nc\n[Bridge]\nd', sequentialIds());
  p.sections = parsed.sections;
  p.lyrics = parsed.lines.map((l, i) => setLineTimes(l, startsMs[i]!, startsMs[i]! + 3000));
  p.durationMs = durationMs;
  return p;
}

describe('youtube chapters', () => {
  it('starts at 0:00 with an intro and follows the sections', () => {
    const r = youtubeChapters(project([20_000, 50_000, 90_000, 140_000]));
    expect(r.valid).toBe(true);
    expect(r.text).toBe('0:00 Intro\n0:19 Verse 1\n0:49 Chorus\n1:29 Verse 2\n2:19 Bridge');
  });
  it('merges chapters shorter than 10 s and moves the first to 0:00', () => {
    const r = youtubeChapters(project([3_000, 8_000, 60_000, 120_000]));
    expect(r.chapters.map((c) => c.title)).toEqual(['Verse 1', 'Verse 2', 'Bridge']);
    expect(r.chapters[0]!.startMs).toBe(0);
  });
  it('is invalid without enough chapters', () => {
    const r = youtubeChapters(project([1_000, 2_000, 3_000, 4_000], 30_000));
    expect(r.valid).toBe(false);
  });
  it('subtitles include the global offset, description has chapters', () => {
    const p = project([20_000, 50_000, 90_000, 140_000]);
    p.timing.globalOffsetMs = 500;
    expect(youtubeSubtitles(p)).toContain('00:00:20,500 --> 00:00:23,500');
    expect(youtubeDescription(p)).toContain('0:00 Intro');
  });
});
