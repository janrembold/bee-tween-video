'use client';
import type { PreflightIssue } from '@bee/core';
import type { Job } from '@bee/server/jobs-types';
import { AlertTriangle, Check, CircleAlert, Clapperboard, Home, ListVideo, Loader2, PanelBottom, PanelLeft, PanelRight, Redo2, Save, Undo2 } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { NativeSelect } from '@/components/ui/input';
import { Tooltip } from '@/components/ui/misc';
import { api, cn } from '@/lib/utils';
import { useEditor } from '@/stores/editor';
import { useUi } from '@/stores/ui';

function SaveIndicator() {
  const { saveState, dirty, saveError } = useEditor();
  if (saveState === 'error')
    return (
      <Tooltip label={saveError ?? 'Speichern fehlgeschlagen'}>
        <span className="flex items-center gap-1 text-[11px] text-bad">
          <CircleAlert className="size-3.5" /> Nicht gespeichert
        </span>
      </Tooltip>
    );
  if (saveState === 'saving')
    return (
      <span className="flex items-center gap-1 text-[11px] text-muted">
        <Loader2 className="size-3.5 animate-spin" /> Speichert…
      </span>
    );
  if (dirty) return <span className="text-[11px] text-subtle">Ungespeicherte Änderungen</span>;
  return (
    <span className="flex items-center gap-1 text-[11px] text-subtle">
      <Check className="size-3.5" /> Gespeichert
    </span>
  );
}

/** Preflight runs a few seconds after edits stop; shows a compact status. */
function usePreflightStatus() {
  const project = useEditor((s) => s.project);
  const [issues, setIssues] = useState<PreflightIssue[] | null>(null);
  useEffect(() => {
    if (!project) return;
    const t = setTimeout(() => {
      api<{ issues: PreflightIssue[] }>(`/api/projects/${project.slug}/preflight`, { method: 'POST', json: {} })
        .then((r) => setIssues(r.issues))
        .catch(() => setIssues(null));
    }, 2500);
    return () => clearTimeout(t);
  }, [project]);
  return issues;
}

export function Toolbar({ jobs }: { jobs: Job[] }) {
  const project = useEditor((s) => s.project)!;
  const { undo, redo, past, future, save, replaceFromServer } = useEditor();
  const ui = useUi();
  const [editingTitle, setEditingTitle] = useState(false);
  const issues = usePreflightStatus();
  const running = jobs.filter((j) => j.status === 'running' || j.status === 'queued');
  const errors = issues?.filter((i) => i.level === 'error').length ?? 0;
  const warnings = issues?.filter((i) => i.level === 'warning').length ?? 0;

  const rename = async (title: string) => {
    setEditingTitle(false);
    if (!title.trim() || title === project.title) return;
    await save();
    const r = await api<{ project: typeof project }>(`/api/projects/${project.slug}/actions`, { method: 'POST', json: { action: 'rename', title } });
    replaceFromServer(r.project);
  };

  return (
    <header className="flex h-11 shrink-0 items-center gap-2 border-b border-line bg-panel px-2">
      <Tooltip label="Projektübersicht">
        <Button asChild variant="ghost" size="icon">
          <Link href="/">
            <Home />
          </Link>
        </Button>
      </Tooltip>
      <div className="flex min-w-0 items-center gap-2">
        <span className="size-2 shrink-0 rounded-full bg-accent" />
        {editingTitle ? (
          <input
            autoFocus
            defaultValue={project.title}
            onBlur={(e) => void rename(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
              if (e.key === 'Escape') setEditingTitle(false);
            }}
            className="h-7 w-56 rounded border border-accent/60 bg-bg px-2 text-[13px] focus:outline-none"
          />
        ) : (
          <button className="truncate text-[13px] font-semibold hover:text-accent" onDoubleClick={() => setEditingTitle(true)} title="Doppelklick zum Umbenennen">
            {project.title}
          </button>
        )}
        <span className="truncate text-[12px] text-muted">{project.artist}</span>
      </div>
      <div className="ml-2">
        <SaveIndicator />
      </div>

      <div className="mx-auto flex items-center gap-1">
        <Tooltip label="Rückgängig (⌘Z)">
          <Button variant="ghost" size="icon" disabled={!past.length} onClick={undo}>
            <Undo2 />
          </Button>
        </Tooltip>
        <Tooltip label="Wiederholen (⇧⌘Z)">
          <Button variant="ghost" size="icon" disabled={!future.length} onClick={redo}>
            <Redo2 />
          </Button>
        </Tooltip>
        <Tooltip label="Speichern mit Versionsstand (⌘S)">
          <Button variant="ghost" size="icon" onClick={() => void save({ snapshot: true })}>
            <Save />
          </Button>
        </Tooltip>
        <div className="mx-2 h-5 w-px bg-line" />
        <NativeSelect className="h-7 w-[150px]" value={ui.previewProfileId} onChange={(e) => ui.set({ previewProfileId: e.target.value })} title="Vorschau-Format">
          {project.exports.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect className="h-7 w-[78px]" value={String(ui.previewScale)} onChange={(e) => ui.set({ previewScale: Number(e.target.value) as 0.25 | 0.5 | 1 })} title="Vorschauauflösung">
          <option value="0.25">25 %</option>
          <option value="0.5">50 %</option>
          <option value="1">100 %</option>
        </NativeSelect>
      </div>

      <div className="flex items-center gap-1">
        <Tooltip label={issues === null ? 'Prüfung läuft…' : errors ? `${errors} Fehler, ${warnings} Hinweise` : warnings ? `${warnings} Hinweise` : 'Keine Probleme gefunden'}>
          <button
            className={cn('flex h-7 items-center gap-1 rounded px-2 text-[11.5px]', errors ? 'text-bad' : warnings ? 'text-warn' : 'text-ok')}
            onClick={() => ui.set({ exportOpen: true })}
          >
            {errors || warnings ? <AlertTriangle className="size-3.5" /> : <Check className="size-3.5" />}
            {errors ? errors : warnings ? warnings : 'QC'}
          </button>
        </Tooltip>
        <Tooltip label="Seitenleiste">
          <Button variant={ui.showSidebar ? 'ghost' : 'ghost'} size="icon" className={ui.showSidebar ? 'text-fg' : ''} onClick={() => ui.set({ showSidebar: !ui.showSidebar })}>
            <PanelLeft />
          </Button>
        </Tooltip>
        <Tooltip label="Timeline">
          <Button variant="ghost" size="icon" className={ui.showTimeline ? 'text-fg' : ''} onClick={() => ui.set({ showTimeline: !ui.showTimeline })}>
            <PanelBottom />
          </Button>
        </Tooltip>
        <Tooltip label="Inspector">
          <Button variant="ghost" size="icon" className={ui.showInspector ? 'text-fg' : ''} onClick={() => ui.set({ showInspector: !ui.showInspector })}>
            <PanelRight />
          </Button>
        </Tooltip>
        <div className="mx-1 h-5 w-px bg-line" />
        <Button variant="outline" onClick={() => ui.set({ queueOpen: !ui.queueOpen })}>
          {running.length ? <Loader2 className="animate-spin" /> : <ListVideo />}
          Warteschlange{running.length ? ` (${running.length})` : ''}
        </Button>
        <Button variant="primary" onClick={() => ui.set({ exportOpen: true })}>
          <Clapperboard /> Export
        </Button>
      </div>
    </header>
  );
}
