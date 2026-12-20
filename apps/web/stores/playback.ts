'use client';
import type { PlayerRef } from '@remotion/player';
import { create } from 'zustand';

type Loop = { startMs: number; endMs: number };

type PlaybackState = {
  player: PlayerRef | null;
  fps: number;
  currentMs: number;
  playing: boolean;
  rate: number;
  loop: Loop | null;
  loopEnabled: boolean;
  pxPerSec: number;
  follow: boolean;
  snapToPlayhead: boolean;
  snapToBeat: boolean;
  showLoudness: boolean;
  setPlayer: (p: PlayerRef | null, fps: number) => void;
  setCurrent: (ms: number) => void;
  setPlaying: (b: boolean) => void;
  seek: (ms: number) => void;
  toggle: () => void;
  step: (deltaMs: number) => void;
  setRate: (r: number) => void;
  setLoop: (l: Loop | null) => void;
  toggleLoop: () => void;
  setZoom: (pxPerSec: number) => void;
  set: (p: Partial<PlaybackState>) => void;
};

export const usePlayback = create<PlaybackState>((set, get) => ({
  player: null,
  fps: 30,
  currentMs: 0,
  playing: false,
  rate: 1,
  loop: null,
  loopEnabled: false,
  pxPerSec: 80,
  follow: true,
  snapToPlayhead: true,
  snapToBeat: false,
  showLoudness: true,
  setPlayer: (player, fps) => set({ player, fps }),
  setCurrent: (ms) => set({ currentMs: ms }),
  setPlaying: (playing) => set({ playing }),
  seek: (ms) => {
    const { player, fps } = get();
    const t = Math.max(0, ms);
    set({ currentMs: t });
    player?.seekTo(Math.round((t / 1000) * fps));
  },
  toggle: () => {
    const { player } = get();
    if (!player) return;
    if (player.isPlaying()) player.pause();
    else player.play();
  },
  step: (d) => get().seek(get().currentMs + d),
  setRate: (rate) => set({ rate }),
  setLoop: (loop) => set({ loop, loopEnabled: !!loop }),
  toggleLoop: () => set({ loopEnabled: !get().loopEnabled && !!get().loop }),
  setZoom: (pxPerSec) => set({ pxPerSec: Math.min(1200, Math.max(8, pxPerSec)) }),
  set: (p) => set(p),
}));
