'use client';
import type { LyricProject } from '@bee/core';
import type { Job } from '@bee/server/jobs-types';
import { Loader2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { TooltipProvider } from '@/components/ui/misc';
import { useJobs } from '@/lib/jobs';
import { api } from '@/lib/utils';
import { useEditor } from '@/stores/editor';
import { useUi } from '@/stores/ui';
import { ExportDialog } from './ExportDialog';
import { Inspector } from './Inspector';
import { PreviewPane } from './PreviewPane';
import { QueuePanel } from './QueuePanel';
import { Sidebar } from './Sidebar';
import { TapSync } from './TapSync';
import { Timeline } from './Timeline';
import { Toolbar } from './Toolbar';
import { useShortcuts } from './useShortcuts';
import { useWaveform } from './useWaveform';

function Resizer({ onDrag, direction }: { onDrag: (delta: number) => void; direction: 'x' | 'y' }) {
  const start = useRef(0);
  return (
    <div
      className={direction === 'x' ? 'w-[5px] shrink-0 cursor-col-resize bg-transparent hover:bg-accent/30 active:bg-accent/50' : 'h-[5px] shrink-0 cursor-row-resize bg-transparent hover:bg-accent/30 active:bg-accent/50'}
      onPointerDown={(e) => {
        (e.target as HTMLElement).setPointerCapture(e.pointerId);
        start.current = direction === 'x' ? e.clientX : e.clientY;
      }}
      onPointerMove={(e) => {
        if (!(e.target as HTMLElement).hasPointerCapture(e.pointerId)) return;
        const pos = direction === 'x' ? e.clientX : e.clientY;
        onDrag(pos - start.current);
        start.current = pos;
      }}
    />
  );
}

export function StudioShell({ slug }: { slug: string }) {
  const project = useEditor((s) => s.project);
  const load = useEditor((s) => s.load);
  const replaceFromServer = useEditor((s) => s.replaceFromServer);
  const ui = useUi();
  const [error, setError] = useState<string | null>(null);
  const [recovered, setRecovered] = useState<number | null>(null);
  const waveform = useWaveform(project);

  useEffect(() => {
    api<{ project: LyricProject; migratedFrom: number | null }>(`/api/projects/${slug}`)
      .then((r) => {
        load(r.project);
        if (r.migratedFrom !== null) setRecovered(r.migratedFrom);
      })
      .catch((e) => setError(e.message));
  }, [slug, load]);

  // Warn before closing with unsaved changes.
  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => {
      if (useEditor.getState().dirty) e.preventDefault();
    };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, []);

  const onJobFinished = useCallback(
    async (job: Job) => {
      if (job.status !== 'done' || job.projectSlug !== slug) return;
      if (['analyze-audio', 'transcribe', 'align'].includes(job.type)) {
        const r = await api<{ project: LyricProject }>(`/api/projects/${slug}`);
        replaceFromServer(r.project);
        waveform.reload();
      }
    },
    [slug, replaceFromServer, waveform],
  );
  const jobs = useJobs(slug, onJobFinished);
  useShortcuts();

  if (error) return <div className="p-8 text-bad">{error}</div>;
  if (!project)
    return (
      <div className="flex h-full items-center justify-center">
        <Loader2 className="size-6 animate-spin text-muted" />
      </div>
    );

  return (
    <TooltipProvider>
      <div className="flex h-screen flex-col overflow-hidden">
        <Toolbar jobs={jobs} />
        {recovered !== null && (
          <div className="border-b border-line bg-info/10 px-3 py-1 text-[11.5px] text-info">
            Projekt von Schema-Version {recovered} migriert. Eine Sicherung liegt als project.json.v{recovered}.bak im Projektordner.
            <button className="ml-2 underline" onClick={() => setRecovered(null)}>
              OK
            </button>
          </div>
        )}
        <div className="flex min-h-0 flex-1">
          {ui.showSidebar && (
            <>
              <div style={{ width: ui.sidebarWidth }} className="min-w-[220px] shrink-0 border-r border-line bg-panel">
                <Sidebar jobs={jobs} />
              </div>
              <Resizer direction="x" onDrag={(d) => ui.set({ sidebarWidth: Math.min(560, Math.max(220, ui.sidebarWidth + d)) })} />
            </>
          )}
          <div className="flex min-w-0 flex-1 flex-col">
            <div className="relative min-h-0 flex-1">
              <PreviewPane />
              {ui.tapMode && <TapSync />}
            </div>
            {ui.showTimeline && (
              <>
                <Resizer direction="y" onDrag={(d) => ui.set({ timelineHeight: Math.min(560, Math.max(140, ui.timelineHeight - d)) })} />
                <div style={{ height: ui.timelineHeight }} className="shrink-0 border-t border-line bg-panel">
                  <Timeline waveform={waveform.data} />
                </div>
              </>
            )}
          </div>
          {ui.showInspector && (
            <>
              <Resizer direction="x" onDrag={(d) => ui.set({ inspectorWidth: Math.min(520, Math.max(240, ui.inspectorWidth - d)) })} />
              <div style={{ width: ui.inspectorWidth }} className="shrink-0 border-l border-line bg-panel">
                <Inspector />
              </div>
            </>
          )}
        </div>
        <ExportDialog />
        {ui.queueOpen && <QueuePanel jobs={jobs} onClose={() => ui.set({ queueOpen: false })} />}
      </div>
    </TooltipProvider>
  );
}
