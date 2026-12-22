'use client';
import type { ExportProfile, LyricProject, PreflightIssue } from '@bee/core';
import { estimateExportBytes, exportFileName, formatClock, hasBlockingIssues, isTimed, parseTimestamp, resolveTextStyle, youtubeChapters, youtubeDescription } from '@bee/core';
import { placeText, styleForFormat } from '@bee/compositions';
import { AlertTriangle, Check, CircleX, Clapperboard, Copy, Download, Image as ImageIcon, Loader2, Play, MonitorPlay } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input, NativeSelect } from '@/components/ui/input';
import { Badge, Dialog, Switch } from '@/components/ui/misc';
import { api, cn, formatBytes } from '@/lib/utils';
import { useEditor } from '@/stores/editor';
import { usePlayback } from '@/stores/playback';
import { useUi } from '@/stores/ui';
import { startJob } from './project-io';

type RangeMode = 'full' | 'loop' | 'selection' | 'custom';

/**
 * Layout check in the browser: the same layout code as the renderer, measured with the real
 * fonts. Returns, per line, whether the text had to shrink or still overflows.
 */
async function measureLayout(project: LyricProject, profiles: ExportProfile[]) {
  await document.fonts.ready;
  const out: Record<string, { overflow: boolean; shrunk: boolean }> = {};
  for (const line of project.lyrics) {
    if (line.hidden || !line.text.trim()) continue;
    const section = project.sections.find((s) => s.id === line.sectionId);
    const style = resolveTextStyle(project.template.text, section?.styleOverride, line.styleOverride);
    let overflow = false;
    let shrunk = false;
    for (const p of profiles) {
      const r = placeText(line.text, styleForFormat(project, style, p.width, p.height), project.template.layout, p.width, p.height);
      overflow ||= r.layout.overflow;
      shrunk ||= r.layout.shrunk;
    }
    out[line.id] = { overflow, shrunk };
  }
  return out;
}

function ProfileRow({ profile, onChange }: { profile: ExportProfile; onChange: (p: ExportProfile) => void }) {
  const project = useEditor((s) => s.project)!;
  const [open, setOpen] = useState(false);
  return (
    <div className={cn('rounded border', profile.enabled ? 'border-accent/40 bg-accent/5' : 'border-line')}>
      <div className="flex items-center gap-2 px-2.5 py-2">
        <Switch checked={profile.enabled} onCheckedChange={(v) => onChange({ ...profile, enabled: v })} />
        <button className="min-w-0 flex-1 text-left" onClick={() => setOpen(!open)}>
          <div className="text-[12.5px]">{profile.name}</div>
          <div className="text-[10.5px] text-subtle">
            {profile.width}×{profile.height} · {profile.fps} fps · {profile.codec.toUpperCase()} · {profile.videoBitrate}bit/s · ca. {formatBytes(estimateExportBytes(profile, project.durationMs))}
          </div>
        </button>
        <span className="hidden max-w-[220px] truncate text-[10.5px] text-subtle lg:block" title={exportFileName(project, profile)}>
          {exportFileName(project, profile)}
        </span>
      </div>
      {open && (
        <div className="grid grid-cols-4 gap-2 border-t border-line p-2.5 text-[11px]">
          <label className="col-span-2">
            <span className="text-subtle">Name</span>
            <Input value={profile.name} onChange={(e) => onChange({ ...profile, name: e.target.value })} />
          </label>
          <label>
            <span className="text-subtle">Breite</span>
            <Input type="number" value={profile.width} onChange={(e) => onChange({ ...profile, width: Number(e.target.value) || profile.width })} />
          </label>
          <label>
            <span className="text-subtle">Höhe</span>
            <Input type="number" value={profile.height} onChange={(e) => onChange({ ...profile, height: Number(e.target.value) || profile.height })} />
          </label>
          <label>
            <span className="text-subtle">FPS</span>
            <NativeSelect value={String(profile.fps)} onChange={(e) => onChange({ ...profile, fps: Number(e.target.value) })}>
              {[24, 25, 30, 50, 60].map((f) => (
                <option key={f}>{f}</option>
              ))}
            </NativeSelect>
          </label>
          <label>
            <span className="text-subtle">Codec</span>
            <NativeSelect value={profile.codec} onChange={(e) => onChange({ ...profile, codec: e.target.value as ExportProfile['codec'] })}>
              <option value="h264">H.264</option>
              <option value="h265">H.265</option>
              <option value="prores">ProRes 422 HQ</option>
            </NativeSelect>
          </label>
          <label>
            <span className="text-subtle">Videobitrate</span>
            <Input value={profile.videoBitrate} onChange={(e) => onChange({ ...profile, videoBitrate: e.target.value })} />
          </label>
          <label>
            <span className="text-subtle">Hardware</span>
            <NativeSelect value={profile.hardwareAcceleration} onChange={(e) => onChange({ ...profile, hardwareAcceleration: e.target.value as ExportProfile['hardwareAcceleration'] })}>
              <option value="if-possible">VideoToolbox, falls möglich</option>
              <option value="disable">Software</option>
            </NativeSelect>
          </label>
        </div>
      )}
    </div>
  );
}

function YouTubeSection() {
  const project = useEditor((s) => s.project)!;
  const [copied, setCopied] = useState(false);
  const chapters = youtubeChapters(project);
  const description = youtubeDescription(project);
  return (
    <div>
      <h4 className="mb-1.5 flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-subtle">
        <MonitorPlay className="size-3.5" /> YouTube-Paket
      </h4>
      <div className="grid grid-cols-[1fr_auto] gap-3 rounded border border-line p-2.5">
        <div className="min-w-0">
          <div className="mb-1 text-[11px] text-muted">Kapitel für die Beschreibung (aus den Abschnitten)</div>
          {chapters.text ? <pre className="max-h-[110px] overflow-auto whitespace-pre-wrap font-mono text-[11px] leading-relaxed text-fg">{chapters.text}</pre> : null}
          {!chapters.valid && <div className="mt-1 text-[11px] text-warn">{chapters.reason}</div>}
        </div>
        <div className="flex flex-col gap-1.5">
          <Button
            size="sm"
            onClick={() => {
              void navigator.clipboard.writeText(description).then(() => {
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              });
            }}
          >
            {copied ? <Check /> : <Copy />} Beschreibung kopieren
          </Button>
          <Button size="sm" variant="ghost" asChild>
            <a href={`/api/projects/${project.slug}/youtube?download=srt`} download>
              <Download /> Untertitel (.srt)
            </a>
          </Button>
        </div>
      </div>
      <p className="mt-1.5 text-[10.5px] text-subtle">Die Untertitel entsprechen genau dem Video (inkl. globalem Offset). Bei jedem vollständigen Render werden .srt und Beschreibung zusätzlich neben das Video gelegt. Hochgeladen wird nichts automatisch.</p>
    </div>
  );
}

export function ExportDialog() {
  const open = useUi((s) => s.exportOpen);
  const setUi = useUi((s) => s.set);
  const project = useEditor((s) => s.project)!;
  const mutate = useEditor((s) => s.mutate);
  const selection = useEditor((s) => s.selection);
  const pb = usePlayback();
  const [issues, setIssues] = useState<PreflightIssue[] | null>(null);
  const [checking, setChecking] = useState(false);
  const [rangeMode, setRangeMode] = useState<RangeMode>('full');
  const [custom, setCustom] = useState({ start: '0:00', end: formatClock(project.durationMs) });
  const [thumbAt, setThumbAt] = useState(formatClock(pb.currentMs));
  const [busy, setBusy] = useState(false);
  const [thumbTitle, setThumbTitle] = useState('');
  const [thumbSubtitle, setThumbSubtitle] = useState('');
  const [notice, setNotice] = useState<{ tone: 'bad' | 'info'; text: string } | null>(null);

  const enabled = project.exports.filter((p) => p.enabled);

  const check = useCallback(async () => {
    setChecking(true);
    try {
      const { dirty, save } = useEditor.getState();
      if (dirty) await save();
      const p = useEditor.getState().project!;
      const layout = await measureLayout(p, p.exports.filter((e) => e.enabled));
      const r = await api<{ issues: PreflightIssue[] }>(`/api/projects/${p.slug}/preflight`, { method: 'POST', json: { layout } });
      setIssues(r.issues);
    } catch (e) {
      setNotice({ tone: 'bad', text: (e as Error).message });
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    if (open) {
      setNotice(null);
      setThumbAt(formatClock(usePlayback.getState().currentMs));
      void check();
    }
  }, [open, check]);

  const range = (): { startMs: number; endMs: number } | undefined => {
    if (rangeMode === 'loop' && pb.loop) return { startMs: Math.round(pb.loop.startMs), endMs: Math.round(pb.loop.endMs) };
    if (rangeMode === 'selection') {
      const sel = project.lyrics.filter((l) => selection.lineIds.includes(l.id) && isTimed(l));
      if (!sel.length) return undefined;
      return { startMs: Math.max(0, Math.min(...sel.map((l) => l.startMs)) - 1000), endMs: Math.min(project.durationMs, Math.max(...sel.map((l) => l.endMs)) + 1000) };
    }
    if (rangeMode === 'custom') {
      const s = parseTimestamp(custom.start);
      const e = parseTimestamp(custom.end);
      if (s === null || e === null || e <= s) return undefined;
      return { startMs: s, endMs: Math.min(e, project.durationMs) };
    }
    return undefined;
  };

  const render = async (preview: boolean) => {
    setNotice(null);
    const r = range();
    if (rangeMode !== 'full' && !r) return setNotice({ tone: 'bad', text: 'Ausschnitt ungültig.' });
    const profiles = preview ? [enabled[0] ?? project.exports[0]!] : enabled;
    if (!profiles.length) return setNotice({ tone: 'bad', text: 'Mindestens ein Profil aktivieren.' });
    setBusy(true);
    try {
      for (const p of profiles) await startJob('render', { profileId: p.id, ...(r ? { range: r } : {}), ...(preview ? { preview: true } : {}) });
      setUi({ exportOpen: false, queueOpen: true });
    } catch (e) {
      setNotice({ tone: 'bad', text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const thumbnail = async (youtube: boolean) => {
    const at = parseTimestamp(thumbAt);
    if (at === null) return setNotice({ tone: 'bad', text: 'Zeitpunkt ungültig.' });
    await startJob('thumbnail', {
      atMs: at,
      profileId: enabled[0]?.id ?? project.exports[0]?.id,
      ...(youtube ? { mode: 'youtube', title: thumbTitle || project.title, subtitle: thumbSubtitle || project.artist } : {}),
    });
    setUi({ exportOpen: false, queueOpen: true });
  };

  const errors = issues?.filter((i) => i.level === 'error') ?? [];
  const warnings = issues?.filter((i) => i.level === 'warning') ?? [];
  const blocked = issues ? hasBlockingIssues(issues) : true;

  const jumpTo = (lineId?: string) => {
    if (!lineId) return;
    const l = project.lyrics.find((x) => x.id === lineId);
    if (!l) return;
    useEditor.getState().select({ lineIds: [l.id], wordId: null });
    if (isTimed(l)) pb.seek(l.startMs);
    setUi({ exportOpen: false, sidebar: 'lyrics' });
  };

  return (
    <Dialog open={open} onOpenChange={(o) => setUi({ exportOpen: o })} title="Export" width={720}>
      <div className="space-y-4">
        <div>
          <h4 className="mb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-subtle">Profile</h4>
          <div className="space-y-1.5">
            {project.exports.map((p) => (
              <ProfileRow
                key={p.id}
                profile={p}
                onChange={(next) =>
                  mutate((d) => {
                    const i = d.exports.findIndex((x) => x.id === p.id);
                    d.exports[i] = next;
                  })
                }
              />
            ))}
          </div>
          <p className="mt-1.5 text-[10.5px] text-subtle">Exporte landen im Projektordner unter exports/. Die Audiospur ist das unveränderte Original (AAC wird kopiert, sonst einmal als AAC 320 kbit/s bzw. PCM für ProRes kodiert).</p>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <h4 className="mb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-subtle">Bereich</h4>
            <NativeSelect value={rangeMode} onChange={(e) => setRangeMode(e.target.value as RangeMode)}>
              <option value="full">Ganzer Song ({formatClock(project.durationMs)})</option>
              <option value="loop" disabled={!pb.loop}>
                Loop-Bereich{pb.loop ? ` (${formatClock(pb.loop.startMs)}–${formatClock(pb.loop.endMs)})` : ''}
              </option>
              <option value="selection" disabled={!selection.lineIds.length}>
                Ausgewählte Zeilen
              </option>
              <option value="custom">Eigener Ausschnitt</option>
            </NativeSelect>
            {rangeMode === 'custom' && (
              <div className="mt-1.5 flex gap-1.5">
                <Input value={custom.start} onChange={(e) => setCustom({ ...custom, start: e.target.value })} placeholder="Start" />
                <Input value={custom.end} onChange={(e) => setCustom({ ...custom, end: e.target.value })} placeholder="Ende" />
              </div>
            )}
          </div>
          <div>
            <h4 className="mb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-subtle">Thumbnail</h4>
            <div className="space-y-1.5">
              <div className="flex gap-1.5">
                <Input value={thumbAt} onChange={(e) => setThumbAt(e.target.value)} title="Zeitpunkt des Hintergrunds" className="w-[80px]" />
                <Button variant="ghost" onClick={() => void thumbnail(false)} title="Standbild des Videos an dieser Stelle">
                  <ImageIcon /> Standbild
                </Button>
              </div>
              <div className="flex gap-1.5">
                <Input value={thumbTitle} onChange={(e) => setThumbTitle(e.target.value)} placeholder={project.title} />
                <Input value={thumbSubtitle} onChange={(e) => setThumbSubtitle(e.target.value)} placeholder={project.artist} className="w-[110px]" />
              </div>
              <Button className="w-full" onClick={() => void thumbnail(true)}>
                <ImageIcon /> YouTube-Thumbnail 1280×720
              </Button>
            </div>
          </div>
        </div>

        <YouTubeSection />

        <div>
          <div className="mb-1.5 flex items-center gap-2">
            <h4 className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-subtle">Prüfung</h4>
            {checking && <Loader2 className="size-3 animate-spin text-muted" />}
            {issues && (
              <span className="text-[11px] text-muted">
                {errors.length} Fehler · {warnings.length} Hinweise
              </span>
            )}
            <button className="ml-auto text-[11px] text-muted hover:text-fg" onClick={() => void check()}>
              Erneut prüfen
            </button>
          </div>
          <div className="max-h-[200px] space-y-0.5 overflow-y-auto rounded border border-line p-1.5">
            {issues?.length === 0 && <div className="p-1 text-[11.5px] text-ok">Alles in Ordnung.</div>}
            {[...errors, ...warnings].map((i, n) => (
              <button
                key={n}
                onClick={() => jumpTo(i.lineId)}
                className={cn('flex w-full items-start gap-1.5 rounded px-1 py-0.5 text-left text-[11.5px]', i.lineId && 'hover:bg-raised')}
              >
                {i.level === 'error' ? <CircleX className="mt-0.5 size-3 shrink-0 text-bad" /> : <AlertTriangle className="mt-0.5 size-3 shrink-0 text-warn" />}
                <span className={i.level === 'error' ? 'text-bad' : 'text-fg'}>{i.message}</span>
              </button>
            ))}
          </div>
        </div>

        {notice && <div className={cn('text-[11.5px]', notice.tone === 'bad' ? 'text-bad' : 'text-info')}>{notice.text}</div>}

        <div className="flex items-center gap-2 border-t border-line pt-3">
          {project.flags.needsReview && <Badge tone="warn">Einige Zeilen sind noch zu prüfen</Badge>}
          <div className="flex-1" />
          <Button variant="outline" disabled={busy || !project.audio} onClick={() => void render(true)}>
            <Play /> Schnelle Vorschau
          </Button>
          <Button variant="primary" disabled={busy || blocked || !enabled.length} onClick={() => void render(false)}>
            <Clapperboard /> {enabled.length > 1 ? `${enabled.length} Videos rendern` : 'Video rendern'}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
