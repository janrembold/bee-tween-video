'use client';
import type { ProjectSummary } from '@bee/server/projects-types';
import { AlertTriangle, FolderOpen, Layers, Loader2, Music2, Plus, Settings2, Sparkles, Upload } from 'lucide-react';
import type { Settings } from '@bee/server/projects-types';
import { useJobs } from '@/lib/jobs';
import { NativeSelect } from '@/components/ui/input';
import { Switch } from '@/components/ui/misc';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge, Dialog } from '@/components/ui/misc';
import { NumberField } from '@/components/ui/number-field';
import { api, fileUrl, formatDuration } from '@/lib/utils';

type System = { dataDir: string; ffmpeg: string | null; python: string | null; platform: string; workerAlive: boolean; freeBytes?: number };

export function ProjectBrowser() {
  const router = useRouter();
  const [projects, setProjects] = useState<ProjectSummary[] | null>(null);
  const [system, setSystem] = useState<System | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const refresh = useCallback(() => {
    api<{ projects: ProjectSummary[] }>('/api/projects').then((r) => setProjects(r.projects)).catch((e) => setError(e.message));
  }, []);
  const jobs = useJobs(undefined, (j) => {
    if (j.type === 'batch') refresh();
  });
  const batchJob = jobs.find((j) => j.type === 'batch' && (j.status === 'running' || j.status === 'queued'));
  const lastBatch = jobs.find((j) => j.type === 'batch');
  useEffect(() => {
    refresh();
    api<System>('/api/system').then(setSystem).catch(() => undefined);
  }, [refresh]);

  const create = async () => {
    const r = await api<{ project: { slug: string } }>('/api/projects', { method: 'POST', json: { title: title || 'Untitled' } });
    router.push(`/studio/${r.project.slug}`);
  };

  /**
   * Quick Create: drop audio (+ image, + lyrics). Uses the last design, imports everything,
   * starts analysis and, if lyrics are present, automatic synchronisation, then opens the studio.
   */
  const quickCreate = async (files: File[]) => {
    setError(null);
    const audio = files.find((f) => /\.(wav|flac|mp3|m4a|aac|aiff?)$/i.test(f.name));
    if (!audio) return setError('Bitte mindestens eine Audiodatei ablegen (WAV, FLAC, MP3, M4A, AAC, AIFF).');
    try {
      setBusy('Projekt wird angelegt…');
      const name = audio.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ');
      const r = await api<{ project: { slug: string } }>('/api/projects', { method: 'POST', json: { title: name } });
      const slug = r.project.slug;
      setBusy('Dateien werden importiert…');
      const form = new FormData();
      for (const f of files) form.append('file', f);
      await api(`/api/projects/${slug}/upload`, { method: 'POST', body: form });
      const hasLyrics = files.some((f) => /\.(txt|srt|lrc|vtt|json)$/i.test(f.name));
      if (hasLyrics) await api('/api/jobs', { method: 'POST', json: { type: 'align', projectSlug: slug, params: { mode: 'align' } } });
      router.push(`/studio/${slug}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(null);
    }
  };

  return (
    <div
      className="min-h-full bg-bg"
      onDragOver={(e) => {
        e.preventDefault();
        setDrag(true);
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDrag(false);
        void quickCreate([...e.dataTransfer.files]);
      }}
    >
      <header className="flex h-12 items-center justify-between border-b border-line px-6">
        <div className="flex items-baseline gap-3">
          <span className="font-serif text-[17px] tracking-wide text-fg" style={{ fontFamily: 'Georgia, serif' }}>
            Bee Tween
          </span>
          <span className="text-[11.5px] uppercase tracking-[0.14em] text-subtle">Lyric Video Studio</span>
        </div>
        <div className="flex items-center gap-2">
          {system && !system.ffmpeg && <Badge tone="bad">FFmpeg fehlt</Badge>}
          {system && !system.python && <Badge tone="muted">Python-Analyse nicht installiert</Badge>}
          <Button variant="ghost" size="icon" onClick={() => setSettingsOpen(true)} title="Einstellungen">
            <Settings2 />
          </Button>
          <Button variant="primary" onClick={() => setNewOpen(true)}>
            <Plus /> Neues Projekt
          </Button>
        </div>
      </header>

      <main className="mx-auto max-w-[1180px] px-6 py-8">
        <label className={`mb-8 flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed px-6 py-10 text-center transition-colors ${drag ? 'border-accent bg-accent/5' : 'border-line-strong hover:border-accent/50'}`}>
          <input type="file" multiple className="hidden" onChange={(e) => e.target.files && void quickCreate([...e.target.files])} />
          {busy ? <Loader2 className="size-6 animate-spin text-accent" /> : <Sparkles className="size-6 text-accent" />}
          <div className="text-[14px] font-medium">{busy ?? 'Quick Create'}</div>
          <div className="max-w-[520px] text-[12px] text-muted">
            Song, Coverbild und optional <code>lyrics.txt</code> hier ablegen. Das Projekt wird mit den zuletzt verwendeten Einstellungen angelegt, analysiert und bei vorhandenem Text automatisch synchronisiert.
          </div>
          <div className="mt-1 flex items-center gap-1.5 text-[11.5px] text-subtle">
            <Upload className="size-3.5" /> WAV · FLAC · MP3 · M4A · AAC · AIFF · JPG · PNG · WebP · TXT · LRC · SRT
          </div>
        </label>
        {error && (
          <div className="mb-6 flex items-center gap-2 rounded border border-bad/30 bg-bad/10 px-3 py-2 text-[12px] text-bad">
            <AlertTriangle className="size-4" /> {error}
          </div>
        )}

        <div className="mb-8 flex items-center gap-4 rounded-lg border border-line bg-panel px-4 py-3">
          <Layers className="size-5 shrink-0 text-accent" />
          <div className="min-w-0 flex-1">
            <div className="text-[13px] font-medium">Batch-Modus</div>
            <div className="text-[11.5px] text-muted">
              Jeder Unterordner in <code className="text-fg">{system ? `${system.dataDir}/input` : 'input/'}</code> mit einer Audiodatei (plus optional Bild und lyrics.txt) wird zum Projekt: Import, Analyse, Synchronisation, letztes Design, Vorschau-Render und Prüfung. Finale Videos renderst du selbst.
            </div>
            {batchJob && (
              <div className="mt-1 text-[11.5px] text-accent">
                {batchJob.message ?? 'Wartet…'} · {Math.round(batchJob.progress * 100)} %
              </div>
            )}
            {!batchJob && lastBatch?.status === 'done' && <div className="mt-1 text-[11.5px] text-ok">Letzter Batch: {String((lastBatch.result as { summary?: string } | undefined)?.summary ?? 'fertig')}</div>}
            {!batchJob && lastBatch?.status === 'failed' && <div className="mt-1 text-[11.5px] text-bad">{lastBatch.error}</div>}
          </div>
          <Button disabled={!!batchJob} onClick={() => void api('/api/jobs', { method: 'POST', json: { type: 'batch', params: {} } }).catch((e) => setError(e.message))}>
            {batchJob ? <Loader2 className="animate-spin" /> : <Layers />} Batch starten
          </Button>
        </div>

        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.1em] text-subtle">Projekte</h2>
          {system && <span className="text-[11px] text-subtle">{system.dataDir}</span>}
        </div>
        {!projects ? (
          <Loader2 className="size-5 animate-spin text-muted" />
        ) : projects.length === 0 ? (
          <p className="text-muted">Noch keine Projekte.</p>
        ) : (
          <div className="overflow-hidden rounded-lg border border-line">
            {projects.map((p) => (
              <Link key={p.slug} href={`/studio/${p.slug}`} className="grid grid-cols-[48px_1fr_120px_110px_150px] items-center gap-4 border-b border-line bg-panel px-3 py-2 last:border-b-0 hover:bg-panel-2">
                <div className="flex h-10 w-10 items-center justify-center overflow-hidden rounded bg-raised">
                  {p.coverPath ? <img src={fileUrl(p.slug, p.coverPath)} alt="" className="h-full w-full object-cover" /> : <Music2 className="size-4 text-subtle" />}
                </div>
                <div className="min-w-0">
                  <div className="truncate text-[13px] font-medium">{p.title}</div>
                  <div className="truncate text-[11.5px] text-muted">{p.artist}</div>
                </div>
                <div className="tabular text-[12px] text-muted">{p.durationMs ? formatDuration(p.durationMs) : '–'}</div>
                <div>{p.error ? <Badge tone="bad">Fehler</Badge> : p.needsReview ? <Badge tone="warn">Zu prüfen</Badge> : p.hasAudio ? <Badge tone="ok">Bereit</Badge> : <Badge>Leer</Badge>}</div>
                <div className="tabular text-right text-[11.5px] text-subtle">{p.updatedAt ? new Date(p.updatedAt).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' }) : ''}</div>
              </Link>
            ))}
          </div>
        )}
      </main>

      <SettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} />

      <Dialog open={newOpen} onOpenChange={setNewOpen} title="Neues Projekt" width={420}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void create();
          }}
          className="space-y-3"
        >
          <Input autoFocus placeholder="Songtitel, z. B. Ten Days To Live" value={title} onChange={(e) => setTitle(e.target.value)} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setNewOpen(false)}>
              Abbrechen
            </Button>
            <Button type="submit" variant="primary">
              <FolderOpen /> Anlegen
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}

function SettingsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const [s, setS] = useState<Settings | null>(null);
  useEffect(() => {
    if (open) api<{ settings: Settings }>('/api/settings').then((r) => setS(r.settings)).catch(() => undefined);
  }, [open]);
  const patch = (p: Partial<Settings>) => {
    setS((cur) => (cur ? { ...cur, ...p } : cur));
    void api('/api/settings', { method: 'PUT', json: p });
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Einstellungen" width={480}>
      {!s ? (
        <Loader2 className="size-4 animate-spin" />
      ) : (
        <div className="space-y-3 text-[12px]">
          <label className="grid grid-cols-[180px_1fr] items-center gap-2">
            <span className="text-muted">Transkription</span>
            <NativeSelect value={s.transcriptionProvider} onChange={(e) => patch({ transcriptionProvider: e.target.value as Settings['transcriptionProvider'] })}>
              <option value="auto">Automatisch (MLX auf Apple Silicon, sonst whisper.cpp)</option>
              <option value="mlx-whisper">mlx-whisper</option>
              <option value="whisper-cpp">whisper.cpp</option>
            </NativeSelect>
          </label>
          <label className="grid grid-cols-[180px_1fr] items-center gap-2">
            <span className="text-muted">Whisper-Modell</span>
            <NativeSelect value={s.whisperModel} onChange={(e) => patch({ whisperModel: e.target.value })}>
              {['large-v3-turbo', 'large-v3', 'medium', 'small', 'base'].map((m) => (
                <option key={m}>{m}</option>
              ))}
            </NativeSelect>
          </label>
          <label className="grid grid-cols-[180px_1fr] items-center gap-2">
            <span className="text-muted">Gesangstrennung standardmäßig</span>
            <Switch checked={s.useVocalSeparation} onCheckedChange={(v) => patch({ useVocalSeparation: v })} />
          </label>
          <label className="grid grid-cols-[180px_1fr] items-center gap-2">
            <span className="text-muted">Parallele Renders</span>
            <NumberField value={s.maxParallelRenders} min={1} max={4} slider={false} onChange={(v) => patch({ maxParallelRenders: v })} />
          </label>
          <label className="grid grid-cols-[180px_1fr] items-center gap-2">
            <span className="text-muted">Parallele Analysen</span>
            <NumberField value={s.maxParallelAnalyses} min={1} max={4} slider={false} onChange={(v) => patch({ maxParallelAnalyses: v })} />
          </label>
          <p className="text-[11px] text-subtle">Modelle werden beim ersten Gebrauch einmalig heruntergeladen und danach offline genutzt.</p>
        </div>
      )}
    </Dialog>
  );
}
