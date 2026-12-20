'use client';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type SidebarTab = 'projects' | 'media' | 'lyrics' | 'templates' | 'presets';

type UiState = {
  sidebar: SidebarTab;
  showSidebar: boolean;
  showInspector: boolean;
  showTimeline: boolean;
  sidebarWidth: number;
  inspectorWidth: number;
  timelineHeight: number;
  previewScale: 0.25 | 0.5 | 1;
  previewProfileId: string;
  showSafeArea: boolean;
  highQualityPreview: boolean;
  reviewFilter: boolean;
  tapMode: boolean;
  exportOpen: boolean;
  queueOpen: boolean;
  set: (p: Partial<Omit<UiState, 'set'>>) => void;
};

export const useUi = create<UiState>()(
  persist(
    (set) => ({
      sidebar: 'lyrics',
      showSidebar: true,
      showInspector: true,
      showTimeline: true,
      sidebarWidth: 300,
      inspectorWidth: 300,
      timelineHeight: 260,
      previewScale: 0.5,
      previewProfileId: 'youtube-1080p',
      showSafeArea: false,
      highQualityPreview: true,
      reviewFilter: false,
      tapMode: false,
      exportOpen: false,
      queueOpen: false,
      set: (p) => set(p),
    }),
    {
      name: 'bee-ui',
      partialize: (s) => ({
        sidebar: s.sidebar,
        showSidebar: s.showSidebar,
        showInspector: s.showInspector,
        showTimeline: s.showTimeline,
        sidebarWidth: s.sidebarWidth,
        inspectorWidth: s.inspectorWidth,
        timelineHeight: s.timelineHeight,
        previewScale: s.previewScale,
        showSafeArea: s.showSafeArea,
        highQualityPreview: s.highQualityPreview,
      }),
    },
  ),
);
