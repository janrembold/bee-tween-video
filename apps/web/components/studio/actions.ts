'use client';
import type { LyricLine } from '@bee/core';
import { distributeWords, isTimed, mergeLines, setLineTimes, shiftLines, splitLine } from '@bee/core';
import { useEditor } from '@/stores/editor';
import { usePlayback } from '@/stores/playback';

/** Editing commands shared by shortcuts, timeline and lyrics panel. */

export function selectedLines(): LyricLine[] {
  const { project, selection } = useEditor.getState();
  if (!project) return [];
  return project.lyrics.filter((l) => selection.lineIds.includes(l.id));
}

/** Line under the playhead, or the next one after it. */
export function lineAtPlayhead(): LyricLine | undefined {
  const { project } = useEditor.getState();
  const t = usePlayback.getState().currentMs;
  if (!project) return undefined;
  const timed = project.lyrics.filter(isTimed);
  return timed.find((l) => t >= l.startMs && t < l.endMs) ?? timed.find((l) => l.startMs > t);
}

/** Enter outside tap mode: sets the start of the selected (or first untimed) line to the playhead. */
export function markLineStart() {
  const { project, selection, mutate, select } = useEditor.getState();
  const t = Math.round(usePlayback.getState().currentMs);
  if (!project) return;
  let idx = project.lyrics.findIndex((l) => l.id === selection.lineIds[0]);
  if (idx < 0) idx = project.lyrics.findIndex((l) => !isTimed(l));
  if (idx < 0) return;
  mutate((p) => {
    const line = p.lyrics[idx]!;
    const prev = p.lyrics[idx - 1];
    if (prev && isTimed(prev) && prev.endMs > t - 60) p.lyrics[idx - 1] = setLineTimes(prev, prev.startMs, Math.max(prev.startMs + 100, t - 60));
    const end = isTimed(line) && line.endMs > t + 200 ? line.endMs : Math.min(p.durationMs || t + 3000, t + Math.max(1200, line.words.length * 380));
    p.lyrics[idx] = { ...setLineTimes(line, t, end), source: 'tap', status: 'unreviewed' };
  });
  const next = useEditor.getState().project!.lyrics[idx + 1];
  if (next) select({ lineIds: [next.id], wordId: null });
}

export function splitAtPlayhead() {
  const { project, selection, mutate, select } = useEditor.getState();
  const t = usePlayback.getState().currentMs;
  if (!project) return;
  const line = project.lyrics.find((l) => l.id === selection.lineIds[0]) ?? lineAtPlayhead();
  if (!line || line.words.length < 2) return;
  const timed = isTimed(line) ? (line.words.some((w) => w.endMs > w.startMs) ? line : distributeWords(line)) : line;
  let wi = timed.words.findIndex((w) => w.startMs >= t);
  if (wi <= 0) wi = Math.ceil(timed.words.length / 2);
  const [a, b] = splitLine(timed, wi);
  mutate((p) => {
    const i = p.lyrics.findIndex((l) => l.id === line.id);
    p.lyrics.splice(i, 1, a, b);
    p.lyricsText = p.lyrics.map((l) => l.text).join('\n');
  });
  select({ lineIds: [b.id], wordId: null });
}

export function mergeSelected() {
  const { project, selection, mutate } = useEditor.getState();
  if (!project) return;
  const idx = project.lyrics.map((l, i) => (selection.lineIds.includes(l.id) ? i : -1)).filter((i) => i >= 0);
  if (idx.length === 1 && idx[0]! + 1 < project.lyrics.length) idx.push(idx[0]! + 1);
  if (idx.length < 2) return;
  mutate((p) => {
    const first = idx[0]!;
    let merged = p.lyrics[first]!;
    for (const i of idx.slice(1)) merged = mergeLines(merged, p.lyrics[i]!);
    const keep = new Set(idx.slice(1).map((i) => p.lyrics[i]!.id));
    p.lyrics[first] = merged;
    p.lyrics = p.lyrics.filter((l) => !keep.has(l.id));
    p.lyricsText = p.lyrics.map((l) => l.text).join('\n');
  });
}

export function nudgeSelected(deltaMs: number) {
  const { selection, update } = useEditor.getState();
  if (!selection.lineIds.length) return;
  update((p) => ({ ...p, lyrics: shiftLines(p.lyrics, new Set(selection.lineIds), deltaMs) }));
}

export function loopSelection() {
  const pb = usePlayback.getState();
  const lines = selectedLines().filter(isTimed);
  if (!lines.length) {
    pb.toggleLoop();
    return;
  }
  const start = Math.min(...lines.map((l) => l.startMs)) - 300;
  const end = Math.max(...lines.map((l) => l.endMs)) + 300;
  if (pb.loopEnabled && pb.loop && Math.abs(pb.loop.startMs - start) < 5) pb.set({ loopEnabled: false });
  else {
    pb.setLoop({ startMs: Math.max(0, start), endMs: end });
    pb.seek(Math.max(0, start));
  }
}

export function markReviewed(ids: string[], reviewed = true) {
  useEditor.getState().mutate((p) => {
    for (const l of p.lyrics) {
      if (!ids.includes(l.id)) continue;
      l.status = reviewed ? 'reviewed' : 'unreviewed';
      for (const w of l.words) w.reviewed = reviewed;
    }
    p.flags.needsReview = p.lyrics.some((l) => l.status === 'needs-review');
  });
}
