'use client';
import { useEffect } from 'react';
import { useEditor } from '@/stores/editor';
import { usePlayback } from '@/stores/playback';
import { useUi } from '@/stores/ui';
import { loopSelection, markLineStart, mergeSelected, nudgeSelected, splitAtPlayhead } from './actions';

const isTextTarget = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  if (!el) return false;
  return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable;
};

/**
 * Global shortcuts. In text fields only Cmd+S is intercepted; Cmd+Z stays the field's native undo.
 * Tap mode handles Enter/Backspace itself.
 */
export function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const meta = e.metaKey || e.ctrlKey;
      const editor = useEditor.getState();
      const pb = usePlayback.getState();
      if (meta && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void editor.save({ snapshot: true });
        return;
      }
      if (isTextTarget(e.target)) return;
      if (meta && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) editor.redo();
        else editor.undo();
        return;
      }
      if (meta && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        editor.redo();
        return;
      }
      if (meta) return;
      const tap = useUi.getState().tapMode;
      switch (e.key) {
        case ' ':
          e.preventDefault();
          pb.toggle();
          break;
        case 'ArrowLeft':
          e.preventDefault();
          if (e.altKey) nudgeSelected(e.shiftKey ? -100 : -10);
          else pb.step(e.shiftKey ? -1000 : -100);
          break;
        case 'ArrowRight':
          e.preventDefault();
          if (e.altKey) nudgeSelected(e.shiftKey ? 100 : 10);
          else pb.step(e.shiftKey ? 1000 : 100);
          break;
        case 'ArrowUp':
        case 'ArrowDown': {
          if (tap) return;
          e.preventDefault();
          const p = editor.project;
          if (!p?.lyrics.length) return;
          const i = p.lyrics.findIndex((l) => l.id === editor.selection.lineIds[0]);
          const n = Math.min(p.lyrics.length - 1, Math.max(0, i + (e.key === 'ArrowDown' ? 1 : -1)));
          const line = p.lyrics[n]!;
          editor.select({ lineIds: [line.id], wordId: null });
          if (line.endMs > line.startMs) pb.seek(line.startMs);
          break;
        }
        case 'Enter':
          if (tap) return;
          e.preventDefault();
          markLineStart();
          break;
        case 's':
        case 'S':
          e.preventDefault();
          splitAtPlayhead();
          break;
        case 'm':
        case 'M':
          e.preventDefault();
          mergeSelected();
          break;
        case 'l':
        case 'L':
          e.preventDefault();
          loopSelection();
          break;
        case 'Escape':
          editor.select({ lineIds: [], wordId: null });
          break;
        case '+':
        case '=':
          pb.setZoom(pb.pxPerSec * 1.25);
          break;
        case '-':
          pb.setZoom(pb.pxPerSec / 1.25);
          break;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
