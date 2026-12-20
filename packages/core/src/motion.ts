import type { Cue } from './cues';
import type { BackgroundEffects, LyricProject } from './schema';

/**
 * Music-coupled background motion. Pure functions of time, so preview and render match exactly.
 */
export type MusicalMotion = {
  /** Multiplies the Ken Burns zoom and pan travel (1 = unchanged). */
  travelFactor: number;
  /** Beat length in ms (500 ms = 120 BPM if no tempo is known). */
  beatMs: number;
  /** Ranges of chorus/hook sections (from the cues of their lines). */
  chorus: { startMs: number; endMs: number }[];
};

const CHORUS_KINDS = new Set(['chorus', 'hook']);

export function musicalMotion(project: LyricProject, cues: Cue[]): MusicalMotion | null {
  if (!project.template.background.musicalMotion) return null;
  const bpm = project.analysis?.bpm;
  const beatMs = bpm && bpm > 30 && bpm < 300 ? 60_000 / bpm : 500;
  // Calm songs (around 70 BPM) move a little less, uptempo songs (around 120 BPM) a little more.
  const travelFactor = bpm ? Math.min(1.25, Math.max(0.85, 0.85 + ((bpm - 70) / 50) * 0.4)) : 1;
  const kinds = new Map(project.sections.map((s) => [s.id, s.kind]));
  const chorus: { startMs: number; endMs: number }[] = [];
  for (const c of cues) {
    const kind = c.line.sectionId ? kinds.get(c.line.sectionId) : undefined;
    if (!kind || !CHORUS_KINDS.has(kind)) continue;
    const last = chorus[chorus.length - 1];
    // Lines of one chorus belong together even across short breaths.
    if (last && c.showMs - last.endMs < beatMs * 8) last.endMs = c.hideMs;
    else chorus.push({ startMs: c.showMs, endMs: c.hideMs });
  }
  return { travelFactor, beatMs, chorus };
}

const smooth = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

/** 0..1: how much "chorus space" is active at ms. Eases in over two bars, out over one bar. */
export function chorusWeight(m: MusicalMotion, ms: number): number {
  const bar = m.beatMs * 4;
  let w = 0;
  for (const r of m.chorus) {
    const inW = smooth((ms - (r.startMs - bar)) / (bar * 2));
    const outW = 1 - smooth((ms - r.endMs) / bar);
    w = Math.max(w, Math.min(inW, outW));
  }
  return w;
}

/** Effects at a moment in time with the musical adjustments applied. */
export function musicalEffects(fx: BackgroundEffects, m: MusicalMotion | null, ms: number): { fx: BackgroundEffects; extraScale: number } {
  if (!m) return { fx, extraScale: 1 };
  const c = chorusWeight(m, ms);
  const zoomRange = (fx.zoomEnd - fx.zoomStart) * m.travelFactor;
  // Crossfades last whole beats (at least one), so section changes land on the beat grid.
  const beats = Math.max(1, Math.round(fx.crossfadeMs / m.beatMs));
  return {
    fx: {
      ...fx,
      zoomEnd: fx.zoomStart + zoomRange,
      panAmount: Math.min(0.3, fx.panAmount * m.travelFactor),
      vignette: fx.vignette * (1 - 0.3 * c),
      dim: fx.dim * (1 - 0.18 * c),
      crossfadeMs: Math.round(beats * m.beatMs),
    },
    extraScale: 1 + 0.025 * c,
  };
}
