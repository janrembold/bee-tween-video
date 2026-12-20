'use client';
import type { LyricProject, TemplateConfig, TemplateId } from '@bee/core';
import { TEMPLATE_INFO, templateConfig } from '@bee/core';
import type { Job } from '@bee/server/jobs-types';
import type { Preset, ProjectSummary } from '@bee/server/projects-types';
import { AlertTriangle, Copy, FolderOpen, History, Layers, LayoutTemplate, Music2, RotateCcw, Save, SlidersHorizontal, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge, Section, Tooltip } from '@/components/ui/misc';
import { api, cn, fileUrl, formatDuration } from '@/lib/utils';
import { useEditor } from '@/stores/editor';
import { useUi, type SidebarTab } from '@/stores/ui';
import { LyricsPanel } from './LyricsPanel';
import { MediaPanel } from './MediaPanel';

function ProjectsPanel() {
  const project = useEditor((s) => s.project)!;
  const { save, replaceFromServer } = useEditor();
  const router = useRouter();
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [versions, setVersions] = useState<{ id: string; savedAt: string }[]>([]);
  const refresh = useCallback(() => {
    api<{ projects: ProjectSummary[] }>('/api/projects').then((r) => setProjects(r.projects)).catch(() => undefined);
    api<{ versions: { id: string; savedAt: string }[] }>(`/api/projects/${project.slug}/history`).then((r) => setVersions(r.versions)).catch(() => undefined);
  }, [project.slug]);
  useEffect(refresh, [refresh, project.updatedAt]);

  const duplicate = async () => {
    await save();
    const r = await api<{ project: LyricProject }>(`/api/projects/${project.slug}/actions`, { method: 'POST', json: { action: 'duplicate', title: `${project.title} (Kopie)` } });
    router.push(`/studio/${r.project.slug}`);
  };
  const restore = async (id: string) => {
    await save({ snapshot: true });
    const r = await api<{ project: LyricProject }>(`/api/projects/${project.slug}/history`, { method: 'POST', json: { id } });
    replaceFromServer(r.project);
    refresh();
  };

  return (
    <div className="h-full overflow-y-auto">
      <Section
        title="Projekte"
        actions={
          <Tooltip label="Dieses Projekt duplizieren">
            <Button size="icon-sm" variant="ghost" onClick={() => void duplicate()}>
              <Copy />
            </Button>
          </Tooltip>
        }
      >
        <div className="-mx-1 space-y-0.5">
          {projects.map((p) => (
            <Link
              key={p.slug}
              href={`/studio/${p.slug}`}
              className={cn('flex items-center gap-2 rounded px-1 py-1 hover:bg-raised', p.slug === project.slug && 'bg-accent/10')}
            >
              <div className="size-8 shrink-0 overflow-hidden rounded bg-raised">
                {p.coverPath ? <img src={fileUrl(p.slug, p.coverPath)} alt="" className="size-full object-cover" /> : <Music2 className="m-2 size-4 text-subtle" />}
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[12px]">{p.title}</div>
                <div className="text-[10.5px] text-subtle">
                  {p.artist} · {formatDuration(p.durationMs)}
                </div>
              </div>
              {p.needsReview && <AlertTriangle className="size-3 text-warn" />}
            </Link>
          ))}
        </div>
        <Button asChild size="sm" variant="ghost" className="mt-1">
          <Link href="/">
            <FolderOpen /> Alle Projekte
          </Link>
        </Button>
      </Section>
      <Section title="Versionen">
        {versions.length === 0 && <p className="text-[11.5px] text-muted">Mit ⌘S wird ein Versionsstand gespeichert.</p>}
        <div className="space-y-0.5">
          {versions.slice(0, 30).map((v) => (
            <div key={v.id} className="flex items-center gap-2 text-[11.5px]">
              <History className="size-3 text-subtle" />
              <span className="tabular flex-1 text-muted">{new Date(v.savedAt).toLocaleString('de-DE')}</span>
              <Tooltip label="Wiederherstellen (aktueller Stand wird vorher gesichert)">
                <Button size="icon-sm" variant="ghost" onClick={() => void restore(v.id)}>
                  <RotateCcw />
                </Button>
              </Tooltip>
            </div>
          ))}
        </div>
      </Section>
    </div>
  );
}

function TemplatesPanel() {
  const project = useEditor((s) => s.project)!;
  const update = useEditor((s) => s.update);
  const hasWordTiming = project.lyrics.some((l) => l.words.some((w) => w.endMs > w.startMs && w.source !== 'interpolated'));
  const apply = (id: TemplateId) => update((p) => ({ ...p, template: templateConfig(id, p.template) }));
  return (
    <div className="h-full overflow-y-auto p-2.5">
      <p className="mb-2 text-[11px] text-subtle">Vorlage wählen setzt Schrift, Layout und Hintergrund-Effekte auf die Startwerte der Vorlage. Intro und Outro bleiben. Rückgängig mit ⌘Z.</p>
      <div className="space-y-1.5">
        {(Object.keys(TEMPLATE_INFO) as TemplateId[]).map((id) => {
          const info = TEMPLATE_INFO[id];
          const active = project.template.templateId === id;
          return (
            <button
              key={id}
              onClick={() => apply(id)}
              className={cn('w-full rounded border p-2.5 text-left transition-colors', active ? 'border-accent/60 bg-accent/10' : 'border-line hover:border-line-strong hover:bg-raised/60')}
            >
              <div className="flex items-center gap-2">
                <LayoutTemplate className={cn('size-3.5', active ? 'text-accent' : 'text-muted')} />
                <span className="text-[12.5px] font-medium">{info.name}</span>
                {id === 'cinematic-soul' && <Badge tone="accent">Standard</Badge>}
                {active && <Badge tone="ok">aktiv</Badge>}
              </div>
              <p className="mt-1 text-[11px] leading-snug text-muted">{info.description}</p>
              {info.requiresWordTiming && !hasWordTiming && <p className="mt-1 text-[10.5px] text-warn">Wortzeiten fehlen noch: erst automatisch synchronisieren.</p>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function PresetsPanel() {
  const project = useEditor((s) => s.project)!;
  const update = useEditor((s) => s.update);
  const [presets, setPresets] = useState<Preset[]>([]);
  const [name, setName] = useState('');
  const refresh = useCallback(() => {
    api<{ presets: Preset[] }>('/api/presets').then((r) => setPresets(r.presets)).catch(() => undefined);
  }, []);
  useEffect(refresh, [refresh]);
  const saveAs = async (id?: string) => {
    const n = id ? presets.find((p) => p.id === id)?.name : name.trim();
    if (!n) return;
    const { presetId: _p, ...template } = project.template;
    await api('/api/presets', { method: 'POST', json: { name: n, template, ...(id ? { id } : {}) } });
    setName('');
    refresh();
  };
  const apply = (preset: Preset) => update((p) => ({ ...p, template: { ...structuredClone(preset.template), presetId: preset.id } as TemplateConfig }));
  return (
    <div className="h-full overflow-y-auto">
      <Section title="Aktuelles Design sichern">
        <div className="flex gap-1.5">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="z. B. Bee Tween Night" onKeyDown={(e) => e.key === 'Enter' && void saveAs()} />
          <Button onClick={() => void saveAs()} disabled={!name.trim()}>
            <Save />
          </Button>
        </div>
        <p className="mt-1.5 text-[10.5px] text-subtle">Presets enthalten Vorlage, Typografie, Layout, Effekte, Intro und Outro, aber keine Medien.</p>
      </Section>
      <Section title="Presets">
        {presets.length === 0 && <p className="text-[11.5px] text-muted">Noch keine Presets.</p>}
        <div className="space-y-1">
          {presets.map((p) => (
            <div key={p.id} className={cn('flex items-center gap-1.5 rounded border px-2 py-1.5', project.template.presetId === p.id ? 'border-accent/50 bg-accent/10' : 'border-line')}>
              <Layers className="size-3.5 text-muted" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[12px]">{p.name}</div>
                <div className="text-[10.5px] text-subtle">{TEMPLATE_INFO[p.template.templateId].name}</div>
              </div>
              <Button size="sm" onClick={() => apply(p)}>
                Anwenden
              </Button>
              <Tooltip label="Mit aktuellem Design überschreiben">
                <Button size="icon-sm" variant="ghost" onClick={() => void saveAs(p.id)}>
                  <SlidersHorizontal />
                </Button>
              </Tooltip>
              <Tooltip label="Löschen">
                <Button size="icon-sm" variant="ghost" onClick={() => void api(`/api/presets/${p.id}`, { method: 'DELETE' }).then(refresh)}>
                  <Trash2 />
                </Button>
              </Tooltip>
            </div>
          ))}
        </div>
      </Section>
    </div>
  );
}

const TABS: { id: SidebarTab; label: string }[] = [
  { id: 'lyrics', label: 'Lyrics' },
  { id: 'media', label: 'Medien' },
  { id: 'templates', label: 'Vorlagen' },
  { id: 'presets', label: 'Presets' },
  { id: 'projects', label: 'Projekte' },
];

export function Sidebar({ jobs }: { jobs: Job[] }) {
  const tab = useUi((s) => s.sidebar);
  const set = useUi((s) => s.set);
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-8 shrink-0 items-stretch gap-0.5 border-b border-line px-1">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => set({ sidebar: t.id })}
            className={cn(
              'relative px-2 text-[11.5px] text-muted transition-colors hover:text-fg',
              tab === t.id && 'text-fg after:absolute after:inset-x-1 after:-bottom-px after:h-[2px] after:bg-accent',
            )}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1">
        {tab === 'lyrics' && <LyricsPanel jobs={jobs} />}
        {tab === 'media' && <MediaPanel />}
        {tab === 'templates' && <TemplatesPanel />}
        {tab === 'presets' && <PresetsPanel />}
        {tab === 'projects' && <ProjectsPanel />}
      </div>
    </div>
  );
}
