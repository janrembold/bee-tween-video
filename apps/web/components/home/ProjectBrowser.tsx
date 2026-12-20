'use client';
import type { ProjectSummary } from '@bee/server/projects-types';
import { AlertTriangle, FolderOpen, Loader2, Music2, Plus, Sparkles, Upload } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge, Dialog } from '@/components/ui/misc';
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

  const refresh = useCallback(() => {
    api<{ projects: ProjectSummary[] }>('/api/projects').then((r) => setProjects(r.projects)).catch((e) => setError(e.message));
  }, []);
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
