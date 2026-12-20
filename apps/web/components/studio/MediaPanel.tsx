'use client';
import type { BackgroundAsset } from '@bee/core';
import { createId, formatClock, youtubeLoudness } from '@bee/core';
import { ArrowUp, Film, Image as ImageIcon, Music2, Palette, Plus, Trash2, Type, Upload } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { ColorField, NumberField } from '@/components/ui/number-field';
import { Badge, Section, Tooltip } from '@/components/ui/misc';
import { api, cn, fileUrl, formatBytes } from '@/lib/utils';
import { useEditor } from '@/stores/editor';
import { uploadFiles } from './project-io';

function DropZone({ onFiles, children, className }: { onFiles: (f: File[]) => void; children: React.ReactNode; className?: string }) {
  const [over, setOver] = useState(false);
  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        onFiles([...e.dataTransfer.files]);
      }}
      className={cn('rounded border border-dashed border-line-strong transition-colors', over && 'border-accent bg-accent/10', className)}
    >
      {children}
    </div>
  );
}

function BackgroundItem({ bg, index }: { bg: BackgroundAsset; index: number }) {
  const project = useEditor((s) => s.project)!;
  const mutate = useEditor((s) => s.mutate);
  const [open, setOpen] = useState(false);
  const set = (fn: (b: BackgroundAsset) => void) =>
    mutate((p) => {
      const b = p.backgrounds.find((x) => x.id === bg.id);
      if (b) fn(b);
    });
  const label = bg.kind === 'image' || bg.kind === 'video' ? bg.path.split('/').pop() : bg.kind === 'color' ? `Farbe ${bg.color}` : 'Verlauf';
  const assigned = bg.sectionIds ?? [];
  return (
    <div className="rounded border border-line bg-bg/40">
      <div className="flex items-center gap-2 p-1.5">
        <div className="size-10 shrink-0 overflow-hidden rounded bg-raised">
          {bg.kind === 'image' && <img src={fileUrl(project.slug, bg.path)} alt="" className="size-full object-cover" />}
          {bg.kind === 'video' && <Film className="m-3 size-4 text-muted" />}
          {bg.kind === 'color' && <div className="size-full" style={{ background: bg.color }} />}
          {bg.kind === 'gradient' && <div className="size-full" style={{ background: `linear-gradient(${bg.angle}deg, ${bg.stops.map((s) => `${s.color} ${s.at * 100}%`).join(', ')})` }} />}
        </div>
        <button className="min-w-0 flex-1 text-left" onClick={() => setOpen(!open)}>
          <div className="truncate text-[12px]">{label}</div>
          <div className="text-[10.5px] text-subtle">
            {index === 0 && !assigned.length ? 'Haupthintergrund' : assigned.length ? `${assigned.length} Abschnitt${assigned.length > 1 ? 'e' : ''}` : 'nicht zugewiesen'}
            {bg.kind === 'image' && bg.width ? ` · ${bg.width}×${bg.height}` : ''}
          </div>
        </button>
        {index > 0 && (
          <Tooltip label="Als Haupthintergrund">
            <Button
              size="icon-sm"
              variant="ghost"
              onClick={() =>
                mutate((p) => {
                  const i = p.backgrounds.findIndex((b) => b.id === bg.id);
                  const [b] = p.backgrounds.splice(i, 1);
                  p.backgrounds.unshift(b!);
                })
              }
            >
              <ArrowUp />
            </Button>
          </Tooltip>
        )}
        <Tooltip label="Entfernen (Datei bleibt im Projektordner)">
          <Button size="icon-sm" variant="ghost" onClick={() => mutate((p) => void (p.backgrounds = p.backgrounds.filter((b) => b.id !== bg.id)))}>
            <Trash2 />
          </Button>
        </Tooltip>
      </div>
      {open && (
        <div className="space-y-1 border-t border-line p-2">
          {bg.kind === 'color' && <ColorField value={bg.color} onChange={(v) => set((b) => b.kind === 'color' && (b.color = v))} />}
          {bg.kind === 'gradient' && (
            <>
              {bg.stops.map((s, i) => (
                <ColorField key={i} value={s.color} onChange={(v) => set((b) => b.kind === 'gradient' && (b.stops[i]!.color = v))} />
              ))}
              <NumberField value={bg.angle} min={0} max={360} unit="°" onChange={(v) => set((b) => b.kind === 'gradient' && (b.angle = v))} />
            </>
          )}
          {bg.kind === 'video' && (
            <label className="flex items-center gap-2 text-[11.5px] text-muted">
              <input type="checkbox" checked={bg.loop} onChange={(e) => set((b) => b.kind === 'video' && (b.loop = e.target.checked))} /> Wiederholen
            </label>
          )}
          {project.sections.length > 0 && (
            <div>
              <div className="mb-1 text-[10.5px] uppercase tracking-wider text-subtle">Für Abschnitte</div>
              <div className="flex flex-wrap gap-1">
                {project.sections.map((s) => {
                  const on = assigned.includes(s.id);
                  return (
                    <button
                      key={s.id}
                      onClick={() =>
                        set((b) => {
                          const cur = new Set(b.sectionIds ?? []);
                          if (on) cur.delete(s.id);
                          else cur.add(s.id);
                          if (cur.size) b.sectionIds = [...cur];
                          else delete b.sectionIds;
                        })
                      }
                      className={cn('rounded border px-1.5 py-0.5 text-[10.5px]', on ? 'border-accent/50 bg-accent/15 text-accent' : 'border-line-strong text-muted hover:text-fg')}
                    >
                      {s.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function LoudnessInfo({ integratedLufs, truePeakDbtp, rangeLu }: { integratedLufs: number; truePeakDbtp?: number; rangeLu?: number }) {
  const { reductionDb } = youtubeLoudness(integratedLufs);
  return (
    <div className="mt-1.5 rounded border border-line p-2">
      <div className="flex items-baseline gap-2">
        <span className="tabular text-[13px] font-medium text-fg">{integratedLufs.toFixed(1)} LUFS</span>
        {truePeakDbtp !== undefined && <span className={cn('tabular text-[11px]', truePeakDbtp > -1 ? 'text-warn' : 'text-muted')}>Peak {truePeakDbtp.toFixed(1)} dBTP</span>}
        {rangeLu !== undefined && <span className="tabular text-[11px] text-muted">LRA {rangeLu.toFixed(1)} LU</span>}
      </div>
      <p className={cn('mt-0.5 text-[10.5px]', reductionDb >= 1 ? 'text-warn' : 'text-subtle')}>
        {reductionDb >= 1
          ? `YouTube spielt den Song etwa ${reductionDb.toFixed(1)} dB leiser ab (Referenz −14 LUFS). Nur Messung, das Audio bleibt unverändert.`
          : 'Liegt nicht über der YouTube-Referenz von −14 LUFS. Nur Messung, das Audio bleibt unverändert.'}
      </p>
    </div>
  );
}

export function MediaPanel() {
  const project = useEditor((s) => s.project)!;
  const mutate = useEditor((s) => s.mutate);
  const [fonts, setFonts] = useState<{ family: string; path: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'bad' | 'info'; text: string } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    api<{ fonts: { family: string; path: string }[] }>(`/api/projects/${project.slug}/fonts`)
      .then((r) => setFonts(r.fonts))
      .catch(() => undefined);
  }, [project.slug, project.updatedAt]);

  const onFiles = async (files: File[]) => {
    if (!files.length) return;
    setBusy(true);
    setNotice(null);
    try {
      const r = await uploadFiles(files);
      const warn = r.flatMap((x) => x.warnings);
      setNotice({ tone: 'info', text: `${r.length} Datei${r.length > 1 ? 'en' : ''} importiert.${warn.length ? ` ${warn.join(' ')}` : ''}` });
    } catch (e) {
      setNotice({ tone: 'bad', text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const projectAction = async (action: string) => {
    setNotice(null);
    try {
      const r = await api<{ file?: string; freedBytes?: number }>(`/api/projects/${project.slug}/actions`, { method: 'POST', json: { action } });
      if (r.file) window.open(fileUrl(project.slug, r.file));
      if (r.freedBytes !== undefined) setNotice({ tone: 'info', text: `${formatBytes(r.freedBytes)} Cache gelöscht.` });
    } catch (e) {
      setNotice({ tone: 'bad', text: (e as Error).message });
    }
  };

  const a = project.audio;
  return (
    <div className="h-full overflow-y-auto">
      <Section title="Import">
        <DropZone onFiles={(f) => void onFiles(f)} className="p-3 text-center">
          <Upload className="mx-auto mb-1 size-4 text-muted" />
          <div className="text-[11.5px] text-muted">Audio, Bilder, Video, Fonts oder Lyrics hier ablegen</div>
          <Button size="sm" className="mt-2" disabled={busy} onClick={() => inputRef.current?.click()}>
            {busy ? 'Importiert…' : 'Dateien wählen'}
          </Button>
          <input
            ref={inputRef}
            type="file"
            multiple
            hidden
            onChange={(e) => {
              const files = [...(e.target.files ?? [])];
              e.target.value = '';
              void onFiles(files);
            }}
          />
        </DropZone>
        {notice && <div className={cn('mt-1.5 text-[11px]', notice.tone === 'bad' ? 'text-bad' : 'text-info')}>{notice.text}</div>}
      </Section>

      <Section title="Audio">
        {a ? (
          <div className="space-y-1 text-[11.5px]">
            <div className="flex items-center gap-2">
              <Music2 className="size-3.5 text-accent" />
              <span className="truncate">{a.originalName}</span>
            </div>
            <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-muted">
              <span>Dauer</span>
              <span className="tabular text-fg">{formatClock(a.durationMs)}</span>
              <span>Format</span>
              <span className="text-fg">
                {a.format.toUpperCase()}
                {a.codec ? ` · ${a.codec}` : ''}
              </span>
              <span>Abtastrate</span>
              <span className="tabular text-fg">{(a.sampleRate / 1000).toFixed(1)} kHz</span>
              <span>Kanäle</span>
              <span className="text-fg">{a.channels === 2 ? 'Stereo' : a.channels === 1 ? 'Mono' : a.channels}</span>
              {a.bitrate && (
                <>
                  <span>Bitrate</span>
                  <span className="tabular text-fg">{Math.round(a.bitrate / 1000)} kbit/s</span>
                </>
              )}
              <span>SHA-256</span>
              <span className="truncate font-mono text-[10px] text-fg" title={a.sha256}>
                {a.sha256.slice(0, 12)}…
              </span>
            </div>
            {project.analysis?.bpm && <Badge tone="info">{Math.round(project.analysis.bpm)} BPM</Badge>}
            {project.analysis?.loudness && <LoudnessInfo {...project.analysis.loudness} />}
            <p className="pt-1 text-[10.5px] text-subtle">Das Original wird nie verändert. Das Video bekommt genau diese Audiospur.</p>
          </div>
        ) : (
          <p className="text-[11.5px] text-muted">Noch keine Audiodatei. WAV, FLAC, MP3, M4A, AAC oder AIFF importieren.</p>
        )}
        <div className="mt-2 grid grid-cols-2 gap-1.5">
          <input className="h-6 rounded border border-line bg-bg px-1.5 text-[11.5px]" value={project.title} onChange={(e) => mutate((p) => void (p.title = e.target.value))} placeholder="Titel" />
          <input className="h-6 rounded border border-line bg-bg px-1.5 text-[11.5px]" value={project.artist} onChange={(e) => mutate((p) => void (p.artist = e.target.value))} placeholder="Künstler" />
          <input
            className="col-span-2 h-6 rounded border border-line bg-bg px-1.5 text-[11.5px]"
            value={project.album ?? ''}
            onChange={(e) =>
              mutate((p) => {
                if (e.target.value) p.album = e.target.value;
                else delete p.album;
              })
            }
            placeholder="Album (optional)"
          />
        </div>
      </Section>

      <Section
        title="Hintergründe"
        actions={
          <div className="flex gap-0.5">
            <Tooltip label="Farbfläche hinzufügen">
              <Button size="icon-sm" variant="ghost" onClick={() => mutate((p) => void p.backgrounds.push({ id: createId('bg'), kind: 'color', color: '#14110F' }))}>
                <Palette />
              </Button>
            </Tooltip>
            <Tooltip label="Verlauf hinzufügen">
              <Button
                size="icon-sm"
                variant="ghost"
                onClick={() =>
                  mutate(
                    (p) =>
                      void p.backgrounds.push({
                        id: createId('bg'),
                        kind: 'gradient',
                        angle: 160,
                        stops: [
                          { color: '#2A1E14', at: 0 },
                          { color: '#0B0908', at: 1 },
                        ],
                      }),
                  )
                }
              >
                <Plus />
              </Button>
            </Tooltip>
          </div>
        }
      >
        <div className="space-y-1.5">
          {project.backgrounds.length === 0 && (
            <p className="flex items-center gap-1.5 text-[11.5px] text-muted">
              <ImageIcon className="size-3.5" /> Kein Hintergrund. Bild oder Video importieren.
            </p>
          )}
          {project.backgrounds.map((bg, i) => (
            <BackgroundItem key={bg.id} bg={bg} index={i} />
          ))}
        </div>
      </Section>

      <Section title="Eigene Fonts">
        {fonts.length ? (
          <ul className="space-y-0.5">
            {fonts.map((f) => (
              <li key={f.path} className="flex items-center gap-1.5 text-[11.5px]">
                <Type className="size-3 text-muted" /> {f.family}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[11.5px] text-muted">TTF, OTF, WOFF oder WOFF2 importieren. Nur Fonts verwenden, deren Lizenz Videos erlaubt.</p>
        )}
      </Section>

      <Section title="Projektordner">
        <div className="flex flex-wrap gap-1.5">
          <Button size="sm" onClick={() => void projectAction('archive')}>
            Projekt archivieren
          </Button>
          <Button size="sm" variant="ghost" onClick={() => void projectAction('clean-cache')}>
            Cache leeren
          </Button>
        </div>
      </Section>
    </div>
  );
}
