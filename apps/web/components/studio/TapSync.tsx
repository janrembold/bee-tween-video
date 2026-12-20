'use client';
import type { LyricLine } from '@bee/core';
import { applyTaps, formatClock, isTimed } from '@bee/core';
import { Hand, Undo2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { NumberField } from '@/components/ui/number-field';
import { useEditor } from '@/stores/editor';
import { usePlayback } from '@/stores/playback';
import { useUi } from '@/stores/ui';

/**
 * Tap sync: play the song and press Enter (or T) whenever a line starts. Every tap is applied
 * live; the whole session is one undo step. Backspace removes the last tap.
 */
export function TapSync() {
  const project = useEditor((s) => s.project)!;
  const setUi = useUi((s) => s.set);
  const playing = usePlayback((s) => s.playing);
  const original = useRef<LyricLine[]>(project.lyrics);
  const startIndex = useRef(
    (() => {
      const { selection } = useEditor.getState();
      const sel = project.lyrics.findIndex((l) => l.id === selection.lineIds[0]);
      if (sel >= 0) return sel;
      const untimed = project.lyrics.findIndex((l) => !isTimed(l));
      return untimed >= 0 ? untimed : 0;
    })(),
  );
  const [taps, setTaps] = useState<{ lineId: string; atMs: number }[]>([]);
  const [compensation, setCompensation] = useState(0);
  const lines = original.current;
  const index = startIndex.current + taps.length;
  const current = lines[index];

  useEffect(() => {
    const ed = useEditor.getState();
    ed.beginGesture();
    return () => useEditor.getState().endGesture();
  }, []);

  useEffect(() => {
    const visible = new Map(taps.map((t) => [t.lineId, t.atMs]));
    const base = original.current;
    useEditor.getState().update((p) => {
      if (!taps.length) return p.lyrics === base ? p : { ...p, lyrics: base };
      const tapped = applyTaps(base, taps, { durationMs: p.durationMs || Math.max(...taps.map((t) => t.atMs)) + 5000 });
      // The last tapped line must not run into an already timed following line.
      const lastId = taps[taps.length - 1]!.lineId;
      const li = tapped.findIndex((l) => l.id === lastId);
      const next = tapped.slice(li + 1).find((l) => isTimed(l) && !visible.has(l.id));
      const last = tapped[li]!;
      if (next && last.endMs > next.startMs - 80) {
        const end = Math.max(last.startMs + 200, next.startMs - 80);
        tapped[li] = applyTaps([last], [{ lineId: last.id, atMs: last.startMs }], { durationMs: end + 80, gapMs: 80 })[0]!;
      }
      return { ...p, lyrics: tapped.map((l) => (visible.has(l.id) ? { ...l, status: 'unreviewed' as const } : l)) };
    });
  }, [taps]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') return;
      if (e.key === 'Enter' || e.key === 't' || e.key === 'T') {
        e.preventDefault();
        e.stopPropagation();
        const line = original.current[startIndex.current + tapsRef.current.length];
        if (!line) return;
        const at = Math.max(0, Math.round(usePlayback.getState().currentMs - compRef.current));
        const prev = tapsRef.current[tapsRef.current.length - 1];
        if (prev && at <= prev.atMs + 150) return; // ignore double taps
        setTaps((t) => [...t, { lineId: line.id, atMs: at }]);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        setTaps((t) => t.slice(0, -1));
      } else if (e.key === 'Escape') {
        e.preventDefault();
        setUi({ tapMode: false });
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [setUi]);
  const tapsRef = useRef(taps);
  tapsRef.current = taps;
  const compRef = useRef(compensation);
  compRef.current = compensation;

  const prevLine = lines[index - 1];
  const upcoming = lines.slice(index + 1, index + 3);
  return (
    <div className="absolute inset-x-0 bottom-10 z-20 mx-auto w-[min(680px,92%)] rounded-lg border border-accent/40 bg-panel/95 p-4 shadow-2xl backdrop-blur">
      <div className="mb-3 flex items-center gap-2">
        <Hand className="size-4 text-accent" />
        <span className="text-[12.5px] font-semibold">Tap-Sync</span>
        <span className="text-[11px] text-muted">
          {taps.length} getippt · Zeile {Math.min(index + 1, lines.length)} von {lines.length}
        </span>
        <div className="flex-1" />
        <Button size="sm" variant="ghost" disabled={!taps.length} onClick={() => setTaps((t) => t.slice(0, -1))}>
          <Undo2 /> Letzten
        </Button>
        <Button size="sm" variant="primary" onClick={() => setUi({ tapMode: false })}>
          Fertig
        </Button>
        <Button size="icon-sm" variant="ghost" onClick={() => setUi({ tapMode: false })}>
          <X />
        </Button>
      </div>
      <div className="space-y-1 text-center">
        <div className="h-5 truncate text-[12px] text-subtle">{prevLine ? `${formatClock(taps[taps.length - 1]?.atMs ?? prevLine.startMs)}  ${prevLine.text}` : ''}</div>
        <div className="truncate font-serif text-[22px] text-fg">{current ? current.text : 'Alle Zeilen getippt'}</div>
        {upcoming.map((l) => (
          <div key={l.id} className="truncate text-[12.5px] text-muted">
            {l.text}
          </div>
        ))}
      </div>
      <div className="mt-3 flex items-center gap-3 border-t border-line pt-2.5 text-[11px] text-muted">
        <span>
          <kbd className="rounded border border-line-strong px-1">Space</kbd> {playing ? 'Pause' : 'Abspielen'} · <kbd className="rounded border border-line-strong px-1">Enter</kbd> Zeile beginnt ·{' '}
          <kbd className="rounded border border-line-strong px-1">⌫</kbd> zurück · <kbd className="rounded border border-line-strong px-1">Esc</kbd> fertig
        </span>
        <div className="ml-auto flex w-[200px] items-center gap-1.5">
          <span className="shrink-0">Reaktion</span>
          <NumberField value={compensation} min={0} max={300} step={10} unit="ms" onChange={setCompensation} />
        </div>
      </div>
    </div>
  );
}
