'use client';
import type { LyricLine, LyricProject } from '@bee/core';
import { formatClock, isTimed, setLineTimes, shiftLines } from '@bee/core';
import { Activity, Crosshair, Magnet, Music, ZoomIn, ZoomOut } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Tooltip } from '@/components/ui/misc';
import { cn } from '@/lib/utils';
import { useEditor } from '@/stores/editor';
import { usePlayback } from '@/stores/playback';
import { useUi } from '@/stores/ui';
import type { WaveformData } from './useWaveform';

const GUTTER = 76;
const TRACKS = { ruler: 22, wave: 70, lines: 38, words: 28, bg: 22 } as const;

type Drag =
  | { kind: 'move'; ids: Set<string>; x0: number; orig: LyricLine[] }
  | { kind: 'line-start' | 'line-end'; id: string; x0: number; orig: LyricLine }
  | { kind: 'word-start' | 'word-end'; lineId: string; wordIdx: number; x0: number; orig: LyricLine }
  | { kind: 'scrub' }
  | { kind: 'loop'; startMs: number };

function niceStep(pxPerSec: number): number {
  const target = 90 / pxPerSec; // seconds between labels
  for (const s of [0.1, 0.25, 0.5, 1, 2, 5, 10, 15, 30, 60]) if (s >= target) return s;
  return 120;
}

export function Timeline({ waveform }: { waveform: WaveformData | null }) {
  const project = useEditor((s) => s.project)!;
  const selection = useEditor((s) => s.selection);
  const pb = usePlayback();
  const reviewFilter = useUi((s) => s.reviewFilter);
  const scrollRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [view, setView] = useState({ left: 0, width: 800 });
  const [drag, setDrag] = useState<Drag | null>(null);
  const duration = Math.max(project.durationMs, 10_000);
  const pps = pb.pxPerSec;
  const totalWidth = (duration / 1000) * pps;
  const msToX = useCallback((ms: number) => (ms / 1000) * pps, [pps]);
  const xToMs = useCallback((x: number) => (x / pps) * 1000, [pps]);

  // Track viewport for canvas drawing.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onScroll = () => setView({ left: el.scrollLeft, width: el.clientWidth - GUTTER });
    onScroll();
    el.addEventListener('scroll', onScroll);
    const ro = new ResizeObserver(onScroll);
    ro.observe(el);
    return () => {
      el.removeEventListener('scroll', onScroll);
      ro.disconnect();
    };
  }, []);

  // Loudness curve: 100 ms RMS values in dB, smoothed over one second.
  const curve = useMemo(() => {
    const raw = waveform?.loudness;
    if (!raw?.length) return null;
    const values = raw.map((_, i) => {
      let sum = 0;
      let n = 0;
      for (let k = Math.max(0, i - 5); k < Math.min(raw.length, i + 5); k++) {
        sum += 10 ** (raw[k]! / 10);
        n++;
      }
      return 10 * Math.log10(Math.max(1e-12, sum / Math.max(1, n)));
    });
    const sorted = [...values].sort((a, b) => a - b);
    return { values, lo: sorted[Math.floor(sorted.length * 0.05)]!, hi: sorted[sorted.length - 1]! };
  }, [waveform]);

  // Draw the waveform for the visible range only.
  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(1, view.width);
    const h = TRACKS.wave;
    c.width = w * dpr;
    c.height = h * dpr;
    c.style.width = `${w}px`;
    c.style.height = `${h}px`;
    const ctx = c.getContext('2d')!;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);
    if (!waveform) {
      ctx.fillStyle = '#3a3733';
      ctx.font = '11px system-ui';
      ctx.fillText(project.audio ? 'Waveform wird berechnet…' : 'Keine Audiodatei', 8, h / 2 + 4);
      return;
    }
    const mid = h / 2;
    ctx.fillStyle = '#8a7a63';
    const bucketsPerPx = waveform.resolution / pps;
    for (let x = 0; x < w; x++) {
      const t0 = (view.left + x) / pps;
      const b0 = Math.floor(t0 * waveform.resolution);
      const b1 = Math.max(b0 + 1, Math.floor(b0 + bucketsPerPx));
      let min = 0;
      let max = 0;
      for (let b = b0; b < b1 && b * 2 + 1 < waveform.peaks.length; b++) {
        min = Math.min(min, waveform.peaks[b * 2]!);
        max = Math.max(max, waveform.peaks[b * 2 + 1]!);
      }
      const y0 = mid - (max / 127) * (mid - 2);
      const y1 = mid - (min / 127) * (mid - 2);
      ctx.fillRect(x, y0, 1, Math.max(1, y1 - y0));
    }
    if (pb.showLoudness && curve) {
      // Short-term loudness (1 s window), scaled between the quiet parts and the loudest moment.
      const y = (db: number) => h - 3 - ((db - curve.lo) / Math.max(1, curve.hi - curve.lo)) * (h - 8);
      ctx.beginPath();
      for (let x = 0; x <= w; x += 2) {
        const i = Math.min(curve.values.length - 1, Math.max(0, Math.floor(((view.left + x) / pps) * 10)));
        const yy = y(curve.values[i]!);
        if (x === 0) ctx.moveTo(x, yy);
        else ctx.lineTo(x, yy);
      }
      ctx.strokeStyle = 'rgba(242,200,121,0.95)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.lineTo(w, h);
      ctx.lineTo(0, h);
      ctx.closePath();
      ctx.fillStyle = 'rgba(242,200,121,0.10)';
      ctx.fill();
    }
    if (pb.snapToBeat && waveform.beats) {
      ctx.fillStyle = 'rgba(122,167,217,0.35)';
      for (const b of waveform.beats) {
        const x = msToX(b) - view.left;
        if (x >= 0 && x <= w) ctx.fillRect(x, 0, 1, h);
      }
    }
  }, [waveform, view, pps, project.audio, pb.snapToBeat, pb.showLoudness, curve, msToX]);

  // Follow the playhead while playing.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || !pb.playing || !pb.follow) return;
    const x = msToX(pb.currentMs);
    if (x < el.scrollLeft + view.width * 0.1 || x > el.scrollLeft + view.width * 0.75) el.scrollLeft = x - view.width * 0.25;
  }, [pb.currentMs, pb.playing, pb.follow, msToX, view.width]);

  const snap = useCallback(
    (ms: number): number => {
      const tolMs = xToMs(7);
      if (pb.snapToPlayhead && Math.abs(ms - pb.currentMs) < tolMs) return pb.currentMs;
      if (pb.snapToBeat && waveform?.beats) {
        let best = ms;
        let bestD = tolMs;
        for (const b of waveform.beats) {
          const d = Math.abs(b - ms);
          if (d < bestD) {
            best = b;
            bestD = d;
          }
        }
        return best;
      }
      return ms;
    },
    [pb.snapToPlayhead, pb.snapToBeat, pb.currentMs, waveform, xToMs],
  );

  const contentX = (clientX: number) => {
    const el = scrollRef.current!;
    return clientX - el.getBoundingClientRect().left - GUTTER + el.scrollLeft;
  };

  const startDrag = (e: React.PointerEvent, d: Drag) => {
    e.stopPropagation();
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    if (d.kind !== 'scrub' && d.kind !== 'loop') useEditor.getState().beginGesture();
    setDrag(d);
  };

  const onMove = (e: React.PointerEvent) => {
    if (!drag) return;
    const editor = useEditor.getState();
    if (drag.kind === 'scrub') {
      pb.seek(Math.max(0, xToMs(contentX(e.clientX))));
      return;
    }
    if (drag.kind === 'loop') {
      const t = Math.max(0, xToMs(contentX(e.clientX)));
      pb.setLoop({ startMs: Math.min(drag.startMs, t), endMs: Math.max(drag.startMs, t) });
      return;
    }
    const dMs = xToMs(e.clientX - drag.x0);
    if (drag.kind === 'move') {
      const first = Math.min(...drag.orig.filter((l) => drag.ids.has(l.id)).map((l) => l.startMs));
      const delta = snap(first + dMs) - first;
      const moved = shiftLines(drag.orig, drag.ids, delta);
      editor.update((p) => ({ ...p, lyrics: p.lyrics.map((l) => (drag.ids.has(l.id) ? moved.find((m) => m.id === l.id)! : l)) }));
    } else if (drag.kind === 'line-start' || drag.kind === 'line-end') {
      const o = drag.orig;
      const start = drag.kind === 'line-start' ? Math.min(o.endMs - 100, snap(o.startMs + dMs)) : o.startMs;
      const end = drag.kind === 'line-end' ? Math.max(o.startMs + 100, snap(o.endMs + dMs)) : o.endMs;
      const next = setLineTimes(o, start, end);
      editor.update((p) => ({ ...p, lyrics: p.lyrics.map((l) => (l.id === o.id ? next : l)) }));
    } else if (drag.kind === 'word-start' || drag.kind === 'word-end') {
      const o = drag.orig;
      const words = o.words.map((w) => ({ ...w }));
      const w = words[drag.wordIdx]!;
      const prev = words[drag.wordIdx - 1];
      const nxt = words[drag.wordIdx + 1];
      if (drag.kind === 'word-start') {
        const orig = o.words[drag.wordIdx]!.startMs;
        w.startMs = Math.round(Math.min(w.endMs - 30, Math.max(prev ? prev.startMs + 30 : o.startMs - 2000, snap(orig + dMs))));
        if (prev && prev.endMs > w.startMs) prev.endMs = w.startMs;
      } else {
        const orig = o.words[drag.wordIdx]!.endMs;
        w.endMs = Math.round(Math.max(w.startMs + 30, Math.min(nxt ? nxt.endMs - 30 : o.endMs + 4000, snap(orig + dMs))));
        if (nxt && nxt.startMs < w.endMs) nxt.startMs = w.endMs;
      }
      w.source = 'manual';
      const line: LyricLine = { ...o, words, startMs: Math.min(o.startMs, words[0]!.startMs), endMs: Math.max(o.endMs, words[words.length - 1]!.endMs), source: 'manual' };
      editor.update((p) => ({ ...p, lyrics: p.lyrics.map((l) => (l.id === o.id ? line : l)) }));
    }
  };

  const endDrag = () => {
    if (drag && drag.kind !== 'scrub' && drag.kind !== 'loop') useEditor.getState().endGesture();
    setDrag(null);
  };

  const lines = project.lyrics;
  const visibleRange = { from: xToMs(view.left - 200), to: xToMs(view.left + view.width + 200) };
  const inView = (l: { startMs: number; endMs: number }) => l.endMs >= visibleRange.from && l.startMs <= visibleRange.to;
  const showAllWords = pps >= 70;
  const sections = useMemo(() => sectionSpans(project), [project]);
  const step = niceStep(pps);
  const ticks: number[] = [];
  for (let s = Math.floor(visibleRange.from / 1000 / step) * step; s * 1000 <= Math.min(duration, visibleRange.to); s += step) if (s >= 0) ticks.push(s);

  const height = TRACKS.ruler + TRACKS.wave + TRACKS.lines + TRACKS.words + TRACKS.bg;
  const top = {
    ruler: 0,
    wave: TRACKS.ruler,
    lines: TRACKS.ruler + TRACKS.wave,
    words: TRACKS.ruler + TRACKS.wave + TRACKS.lines,
    bg: TRACKS.ruler + TRACKS.wave + TRACKS.lines + TRACKS.words,
  };
  const untimed = lines.filter((l) => !isTimed(l)).length;

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-8 shrink-0 items-center gap-1 border-b border-line px-2">
        <span className="mr-2 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-subtle">Timeline</span>
        <Tooltip label="Herauszoomen (−)">
          <Button size="icon-sm" variant="ghost" onClick={() => pb.setZoom(pps / 1.4)}>
            <ZoomOut />
          </Button>
        </Tooltip>
        <input type="range" min={Math.log(8)} max={Math.log(1200)} step={0.01} value={Math.log(pps)} onChange={(e) => pb.setZoom(Math.exp(Number(e.target.value)))} className="w-28 accent-[#e0b36a]" />
        <Tooltip label="Hineinzoomen (+)">
          <Button size="icon-sm" variant="ghost" onClick={() => pb.setZoom(pps * 1.4)}>
            <ZoomIn />
          </Button>
        </Tooltip>
        <div className="mx-2 h-4 w-px bg-line" />
        <Tooltip label="Playhead folgen">
          <Button size="sm" variant={pb.follow ? 'active' : 'ghost'} onClick={() => pb.set({ follow: !pb.follow })}>
            <Crosshair /> Folgen
          </Button>
        </Tooltip>
        <Tooltip label="An Playhead einrasten">
          <Button size="sm" variant={pb.snapToPlayhead ? 'active' : 'ghost'} onClick={() => pb.set({ snapToPlayhead: !pb.snapToPlayhead })}>
            <Magnet /> Playhead
          </Button>
        </Tooltip>
        <Tooltip label={waveform?.beats ? 'An Beats einrasten' : 'Beat-Erkennung braucht die Python-Analyse'}>
          <Button size="sm" variant={pb.snapToBeat ? 'active' : 'ghost'} disabled={!waveform?.beats} onClick={() => pb.set({ snapToBeat: !pb.snapToBeat })}>
            <Music /> Beats
          </Button>
        </Tooltip>
        <Tooltip label="Lautheitskurve über der Waveform: laute Stellen wie der Refrain auf einen Blick">
          <Button size="sm" variant={pb.showLoudness ? 'active' : 'ghost'} disabled={!curve} onClick={() => pb.set({ showLoudness: !pb.showLoudness })}>
            <Activity /> Lautheit
          </Button>
        </Tooltip>
        <div className="flex-1" />
        {untimed > 0 && <span className="text-[11px] text-warn">{untimed} Zeilen ohne Zeit</span>}
        {pb.loop && (
          <span className="tabular ml-3 text-[11px] text-muted">
            Loop {formatClock(pb.loop.startMs)}–{formatClock(pb.loop.endMs)}
          </span>
        )}
      </div>
      <div ref={scrollRef} className="relative min-h-0 flex-1 overflow-x-auto overflow-y-hidden" onPointerMove={onMove} onPointerUp={endDrag} onPointerCancel={endDrag}>
        <div className="relative" style={{ width: totalWidth + GUTTER + 200, height }}>
          {/* Track labels */}
          <div className="sticky left-0 z-20 h-full border-r border-line bg-panel" style={{ width: GUTTER }}>
            {(
              [
                ['ruler', ''],
                ['wave', 'Audio'],
                ['lines', 'Zeilen'],
                ['words', 'Wörter'],
                ['bg', 'Abschnitte'],
              ] as const
            ).map(([k, label]) => (
              <div key={k} className="absolute left-0 flex items-center px-2 text-[10.5px] text-subtle" style={{ top: top[k], height: TRACKS[k], width: GUTTER }}>
                {label}
              </div>
            ))}
          </div>
          <div className="absolute top-0" style={{ left: GUTTER, width: totalWidth + 200, height }}>
            {/* Ruler */}
            <div
              className="absolute inset-x-0 cursor-pointer border-b border-line bg-panel-2"
              style={{ top: 0, height: TRACKS.ruler }}
              onPointerDown={(e) => {
                const t = Math.max(0, xToMs(contentX(e.clientX)));
                if (e.shiftKey) startDrag(e, { kind: 'loop', startMs: t });
                else {
                  pb.seek(t);
                  startDrag(e, { kind: 'scrub' });
                }
              }}
            >
              {ticks.map((s) => (
                <div key={s} className="absolute top-0 h-full border-l border-line-strong pl-1 text-[10px] text-subtle tabular" style={{ left: msToX(s * 1000) }}>
                  {step < 1 ? s.toFixed(2) : `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`}
                </div>
              ))}
              {pb.loop && <div className={cn('absolute top-0 h-full', pb.loopEnabled ? 'bg-accent/25' : 'bg-line-strong/40')} style={{ left: msToX(pb.loop.startMs), width: msToX(pb.loop.endMs - pb.loop.startMs) }} />}
            </div>
            {/* Waveform */}
            <div
              className="absolute inset-x-0 border-b border-line"
              style={{ top: top.wave, height: TRACKS.wave }}
              onPointerDown={(e) => {
                pb.seek(Math.max(0, xToMs(contentX(e.clientX))));
                startDrag(e, { kind: 'scrub' });
              }}
            >
              <canvas ref={canvasRef} className="pointer-events-none absolute top-0" style={{ left: view.left }} />
            </div>
            {/* Lines */}
            <div className="absolute inset-x-0 border-b border-line" style={{ top: top.lines, height: TRACKS.lines }} onPointerDown={() => useEditor.getState().select({ lineIds: [], wordId: null })}>
              {lines.filter(isTimed).filter(inView).map((l) => {
                const sel = selection.lineIds.includes(l.id);
                const dim = reviewFilter && l.status !== 'needs-review';
                return (
                  <div
                    key={l.id}
                    className={cn(
                      'group absolute top-[4px] flex h-[30px] cursor-grab items-center overflow-hidden rounded-[4px] border px-1.5 text-[11px] active:cursor-grabbing',
                      sel ? 'z-10 border-accent bg-accent/25 text-fg' : l.status === 'needs-review' ? 'border-warn/70 bg-warn/15 text-fg' : l.status === 'reviewed' ? 'border-ok/50 bg-ok/10 text-fg' : 'border-line-strong bg-raised text-fg/90',
                      l.hidden && 'opacity-40',
                      dim && 'opacity-25',
                    )}
                    style={{ left: msToX(l.startMs), width: Math.max(4, msToX(l.endMs - l.startMs)) }}
                    title={`${l.text}\n${formatClock(l.startMs)} – ${formatClock(l.endMs)}${l.confidence !== undefined ? `\nKonfidenz ${(l.confidence * 100).toFixed(0)} %` : ''}`}
                    onPointerDown={(e) => {
                      const editor = useEditor.getState();
                      const additive = e.shiftKey || e.metaKey;
                      if (!sel || additive) editor.toggleLine(l.id, additive);
                      const ids = new Set(additive ? (sel ? editor.selection.lineIds : [...editor.selection.lineIds]) : sel ? selection.lineIds : [l.id]);
                      if (!ids.size) ids.add(l.id);
                      startDrag(e, { kind: 'move', ids, x0: e.clientX, orig: editor.project!.lyrics });
                    }}
                    onDoubleClick={() => pb.seek(l.startMs)}
                  >
                    <span className="pointer-events-none truncate">{l.text}</span>
                    <div className="absolute inset-y-0 left-0 w-1.5 cursor-ew-resize hover:bg-accent/60" onPointerDown={(e) => startDrag(e, { kind: 'line-start', id: l.id, x0: e.clientX, orig: l })} />
                    <div className="absolute inset-y-0 right-0 w-1.5 cursor-ew-resize hover:bg-accent/60" onPointerDown={(e) => startDrag(e, { kind: 'line-end', id: l.id, x0: e.clientX, orig: l })} />
                  </div>
                );
              })}
            </div>
            {/* Words */}
            <div className="absolute inset-x-0 border-b border-line" style={{ top: top.words, height: TRACKS.words }}>
              {lines
                .filter((l) => isTimed(l) && inView(l) && (showAllWords || selection.lineIds.includes(l.id)))
                .flatMap((l) =>
                  l.words.map((w, wi) => {
                    if (w.endMs <= w.startMs) return null;
                    const low = (w.confidence !== undefined && w.confidence < 0.5 && w.source !== 'manual') || w.issue;
                    const selected = selection.wordId === w.id;
                    return (
                      <div
                        key={w.id}
                        className={cn(
                          'absolute top-[4px] flex h-[20px] items-center overflow-hidden rounded-[3px] border px-1 text-[10.5px]',
                          selected ? 'border-accent bg-accent/30' : low ? (w.issue?.kind === 'missing' ? 'border-dashed border-warn/70 bg-warn/10' : 'border-warn/50 bg-warn/10') : w.source === 'interpolated' || w.source === 'tap' ? 'border-line-strong/70 bg-panel-2 text-muted' : 'border-info/40 bg-info/10',
                        )}
                        style={{ left: msToX(w.startMs), width: Math.max(2, msToX(w.endMs - w.startMs)) }}
                        title={`${w.text} ${formatClock(w.startMs)}–${formatClock(w.endMs)}\nHerkunft: ${w.source}${w.confidence !== undefined ? `, Konfidenz ${(w.confidence * 100).toFixed(0)} %` : ''}${w.issue ? `\nHinweis: ${w.issue.kind}${w.issue.heard ? ` (gehört: "${w.issue.heard}")` : ''}` : ''}`}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          useEditor.getState().select({ lineIds: [l.id], wordId: w.id });
                          pb.seek(w.startMs);
                        }}
                      >
                        <span className="pointer-events-none truncate">{w.text}</span>
                        <div className="absolute inset-y-0 left-0 w-1 cursor-ew-resize hover:bg-accent/70" onPointerDown={(e) => startDrag(e, { kind: 'word-start', lineId: l.id, wordIdx: wi, x0: e.clientX, orig: l })} />
                        <div className="absolute inset-y-0 right-0 w-1 cursor-ew-resize hover:bg-accent/70" onPointerDown={(e) => startDrag(e, { kind: 'word-end', lineId: l.id, wordIdx: wi, x0: e.clientX, orig: l })} />
                      </div>
                    );
                  }),
                )}
            </div>
            {/* Sections / backgrounds */}
            <div className="absolute inset-x-0" style={{ top: top.bg, height: TRACKS.bg }}>
              {sections.map((s) => (
                <div key={s.id + s.startMs} className="absolute top-[3px] h-[16px] truncate rounded-[3px] border border-line-strong bg-panel-2 px-1 text-[10px] text-muted" style={{ left: msToX(s.startMs), width: Math.max(2, msToX(s.endMs - s.startMs)) }}>
                  {s.label}
                  {s.bg ? ' · Bild' : ''}
                </div>
              ))}
            </div>
            {/* Playhead */}
            <div className="pointer-events-none absolute top-0 z-30 w-px bg-accent-strong" style={{ left: msToX(pb.currentMs), height }}>
              <div className="absolute -left-[5px] -top-px h-0 w-0 border-x-[5px] border-t-[7px] border-x-transparent border-t-accent-strong" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function sectionSpans(p: LyricProject) {
  const spans: { id: string; label: string; startMs: number; endMs: number; bg: boolean }[] = [];
  for (const l of p.lyrics) {
    if (!isTimed(l) || !l.sectionId) continue;
    const s = p.sections.find((x) => x.id === l.sectionId);
    if (!s) continue;
    const last = spans[spans.length - 1];
    if (last && last.id === s.id) last.endMs = Math.max(last.endMs, l.endMs);
    else spans.push({ id: s.id, label: s.label, startMs: l.startMs, endMs: l.endMs, bg: p.backgrounds.some((b) => b.sectionIds?.includes(s.id)) });
  }
  return spans;
}
