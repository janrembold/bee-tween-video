import type { VideoProps } from '@bee/core';
import { createProject, distributeWords, parsePlainLyrics, sequentialIds } from '@bee/core';

/** Placeholder lyrics with synthetic timing, used by Remotion Studio and tests. */
export const DEMO_LYRICS = `[Verse 1]
Lorem ipsum dolor sit amet
Consectetur adipiscing elit
Sed do eiusmod tempor, incididunt
Ut labore et dolore magna

[Chorus]
Ten quiet days to hold the light
Ten quiet days, and then the night
Grüße, Träume, Ünïcode
Aliqua ut enim ad minim`;

export function demoProps(overrides: Partial<VideoProps> = {}): VideoProps {
  const project = createProject({ title: 'Placeholder Song', artist: 'Bee Tween', now: new Date('2026-01-01T00:00:00Z') });
  const { sections, lines } = parsePlainLyrics(DEMO_LYRICS, sequentialIds('demo'));
  let t = 2500;
  project.lyrics = lines.map((l, i) => {
    const dur = 2600 + (l.text.length % 5) * 200;
    const line = distributeWords({ ...l, startMs: t, endMs: t + dur });
    t += dur + (i === 3 ? 4500 : 500);
    return line;
  });
  project.sections = sections;
  project.lyricsText = DEMO_LYRICS;
  project.durationMs = t + 2500;
  project.backgrounds = [
    { id: 'bg-gradient', kind: 'gradient', angle: 160, stops: [{ color: '#3B2A1E', at: 0 }, { color: '#120D0A', at: 0.6 }, { color: '#050404', at: 1 }] },
  ];
  return { project, audioSrc: null, assetUrls: {}, fontUrls: {}, showSafeArea: false, ...overrides };
}
