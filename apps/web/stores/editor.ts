'use client';
import type { LyricProject } from '@bee/core';
import { create } from 'zustand';
import { api } from '@/lib/utils';

const MAX_HISTORY = 200;

type SaveState = 'idle' | 'saving' | 'saved' | 'error';

export type Selection = { lineIds: string[]; wordId: string | null };

type EditorState = {
  project: LyricProject | null;
  past: LyricProject[];
  future: LyricProject[];
  gestureStart: LyricProject | null;
  dirty: boolean;
  saveState: SaveState;
  saveError: string | null;
  savedAt: number | null;
  selection: Selection;
  load: (p: LyricProject) => void;
  /** Applies an immutable change. Inside a gesture, history is recorded once at the end. */
  update: (fn: (p: LyricProject) => LyricProject) => void;
  /** Convenience: mutate a deep copy. */
  mutate: (fn: (draft: LyricProject) => void) => void;
  beginGesture: () => void;
  endGesture: () => void;
  undo: () => void;
  redo: () => void;
  select: (sel: Partial<Selection>) => void;
  toggleLine: (id: string, additive: boolean) => void;
  save: (opts?: { snapshot?: boolean }) => Promise<void>;
  replaceFromServer: (p: LyricProject) => void;
};

export const useEditor = create<EditorState>((set, get) => ({
  project: null,
  past: [],
  future: [],
  gestureStart: null,
  dirty: false,
  saveState: 'idle',
  saveError: null,
  savedAt: null,
  selection: { lineIds: [], wordId: null },

  load: (p) => set({ project: p, past: [], future: [], dirty: false, saveState: 'idle', selection: { lineIds: [], wordId: null } }),

  update: (fn) => {
    const { project, gestureStart, past } = get();
    if (!project) return;
    const next = fn(project);
    if (next === project) return;
    if (gestureStart) set({ project: next, dirty: true });
    else set({ project: next, past: [...past, project].slice(-MAX_HISTORY), future: [], dirty: true });
  },

  mutate: (fn) =>
    get().update((p) => {
      const draft = structuredClone(p);
      fn(draft);
      return draft;
    }),

  beginGesture: () => {
    const { project, gestureStart } = get();
    if (project && !gestureStart) set({ gestureStart: project });
  },
  endGesture: () => {
    const { gestureStart, project, past } = get();
    if (!gestureStart) return;
    if (project && project !== gestureStart) set({ gestureStart: null, past: [...past, gestureStart].slice(-MAX_HISTORY), future: [] });
    else set({ gestureStart: null });
  },

  undo: () => {
    const { past, project, future } = get();
    const prev = past[past.length - 1];
    if (!prev || !project) return;
    set({ project: prev, past: past.slice(0, -1), future: [project, ...future].slice(0, MAX_HISTORY), dirty: true });
  },
  redo: () => {
    const { past, project, future } = get();
    const next = future[0];
    if (!next || !project) return;
    set({ project: next, past: [...past, project], future: future.slice(1), dirty: true });
  },

  select: (sel) => set({ selection: { ...get().selection, ...sel } }),
  toggleLine: (id, additive) => {
    const cur = get().selection.lineIds;
    if (!additive) return set({ selection: { lineIds: [id], wordId: null } });
    set({ selection: { lineIds: cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id], wordId: null } });
  },

  save: async (opts) => {
    const { project } = get();
    if (!project) return;
    set({ saveState: 'saving' });
    try {
      const r = await api<{ project: LyricProject }>(`/api/projects/${project.slug}${opts?.snapshot ? '?snapshot=1' : ''}`, { method: 'PUT', json: project });
      // Only clear dirty if nothing changed while saving.
      const still = get().project === project;
      set({ saveState: 'saved', savedAt: Date.now(), saveError: null, ...(still ? { dirty: false } : {}) });
      if (still && r.project.updatedAt) set({ project: { ...project, updatedAt: r.project.updatedAt } });
    } catch (e) {
      set({ saveState: 'error', saveError: (e as Error).message });
    }
  },

  /** Server changed the project (e.g. alignment job): take it, keep undo possible. */
  replaceFromServer: (p) => {
    const { project, past } = get();
    set({ project: p, past: project ? [...past, project].slice(-MAX_HISTORY) : past, future: [], dirty: false });
  },
}));

let timer: ReturnType<typeof setTimeout> | undefined;
/** Debounced autosave: 1.2 s after the last change. */
useEditor.subscribe((s, prev) => {
  if ((s.project !== prev.project || (prev.gestureStart && !s.gestureStart)) && s.dirty && !s.gestureStart) {
    clearTimeout(timer);
    timer = setTimeout(() => void useEditor.getState().save(), 1200);
  }
});
