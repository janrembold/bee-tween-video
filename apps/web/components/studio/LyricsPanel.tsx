'use client';
import type { LyricLine, LyricProject, Section } from '@bee/core';
import { editLineText, FORMAT_LOSSES, formatClock, isTimed, linesToPlainText, parsePlainLyrics, type LyricsFormat } from '@bee/core';
import type { Job } from '@bee/server/jobs-types';
import { AlertTriangle, CheckCheck, Download, EyeOff, FileUp, Hand, Loader2, ListChecks, Pencil, Sparkles, Wand2 } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { NativeSelect, Textarea } from '@/components/ui/input';
import { Badge, Switch, Tooltip } from '@/components/ui/misc';
import { cn } from '@/lib/utils';
import { useEditor } from '@/stores/editor';
import { usePlayback } from '@/stores/playback';
import { useUi } from '@/stores/ui';
import { markReviewed } from './actions';
import { LYRICS_RE, startJob, uploadFiles } from './project-io';

/**
 * Takes over edited plain text. Lines whose text did not change keep their timing; a changed
 * line keeps its slot and matching words keep their times. Section ids are reused by label so
 * that section backgrounds stay attached. Words are stored exactly as typed.
 */
export function applyLyricsText(p: LyricProject, text: string): LyricProject {
  const parsed = parsePlainLyrics(text);
  const oldSections = [...p.sections];
  const sectionMap = new Map<string, string>();
  const sections: Section[] = parsed.sections.map((s) => {
    const i = oldSections.findIndex((o) => o.label === s.label);
    if (i < 0) return s;
    const [o] = oldSections.splice(i, 1);
    sectionMap.set(s.id, o!.id);
    return { ...o!, label: s.label, kind: s.kind };
  });
  const old = p.lyrics;
  let ptr = 0;
  const lines: LyricLine[] = parsed.lines.map((nl, ni) => {
    const sectionId = nl.sectionId ? (sectionMap.get(nl.sectionId) ?? nl.sectionId) : undefined;
    const withSection = (l: LyricLine): LyricLine => {
      const { sectionId: _s, ...rest } = l;
      return sectionId ? { ...rest, sectionId } : rest;
    };
    for (let k = ptr; k < Math.min(old.length, ptr + 8); k++) {
      if (old[k]!.text === nl.text) {
        ptr = k + 1;
        return withSection(old[k]!);
      }
    }
    const o = old[ptr];
    const upcoming = parsed.lines.slice(ni + 1, ni + 4).map((l) => l.text);
    if (o && !upcoming.includes(o.text)) {
      ptr++;
      return withSection({ ...editLineText(o, nl.text), status: 'unreviewed' });
    }
    return withSection(nl);
  });
  return { ...p, lyricsText: text, sections, lyrics: lines, flags: { needsReview: lines.some((l) => l.status === 'needs-review') } };
}

const SOURCE_LABEL: Record<string, string> = {
  manual: 'manuell',
  tap: 'Tap',
  transcription: 'Transkription',
  alignment: 'Abgleich',
  interpolated: 'interpoliert',
  import: 'Import',
};

function LineRow({ line, index, selected, active, section }: { line: LyricLine; index: number; selected: boolean; active: boolean; section?: Section }) {
  const { toggleLine, mutate } = useEditor();
  const seek = usePlayback((s) => s.seek);
  const [editing, setEditing] = useState(false);
  const timed = isTimed(line);
  const problems = line.words.filter((w) => w.issue);
  return (
    <div
      data-line-id={line.id}
      onClick={(e) => {
        toggleLine(line.id, e.metaKey || e.ctrlKey || e.shiftKey);
        if (timed && !e.metaKey && !e.ctrlKey) seek(line.startMs);
      }}
      onDoubleClick={() => setEditing(true)}
      className={cn(
        'group relative cursor-default border-b border-line/60 px-2.5 py-1.5',
        selected ? 'bg-accent/12' : 'hover:bg-raised/60',
        line.hidden && 'opacity-45',
      )}
    >
      {active && <span className="absolute inset-y-0 left-0 w-[2px] bg-accent" />}
      {section && <div className="mb-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-subtle">{section.label}</div>}
      <div className="flex items-baseline gap-2">
        <span className="tabular w-[52px] shrink-0 font-mono text-[10.5px] text-subtle">{timed ? formatClock(line.startMs) : `#${index + 1}`}</span>
        {editing ? (
          <input
            autoFocus
            defaultValue={line.text}
            onClick={(e) => e.stopPropagation()}
            onBlur={(e) => {
              setEditing(false);
              const text = e.target.value.trim();
              if (!text || text === line.text) return;
              mutate((p) => {
                const i = p.lyrics.findIndex((l) => l.id === line.id);
                p.lyrics[i] = { ...editLineText(p.lyrics[i]!, text), source: 'manual', status: 'unreviewed' };
                p.lyricsText = linesToPlainText(p.lyrics, p.sections);
              });
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
              if (e.key === 'Escape') setEditing(false);
              e.stopPropagation();
            }}
            className="h-6 flex-1 rounded border border-accent/60 bg-bg px-1.5 text-[12px] focus:outline-none"
          />
        ) : (
          <span className={cn('flex-1 text-[12.5px] leading-snug', !timed && 'text-muted')}>
            {line.words.length
              ? line.words.map((w, i) => (
                  <span key={w.id}>
                    {i > 0 && ' '}
                    <span className={cn(w.issue && 'underline decoration-warn decoration-dotted underline-offset-[3px]')} title={w.issue ? `${w.issue.kind}${w.issue.heard ? `: gehört „${w.issue.heard}“` : ''}` : undefined}>
                      {w.text}
                    </span>
                  </span>
                ))
              : line.text}
          </span>
        )}
      </div>
      <div className="mt-0.5 flex items-center gap-1 pl-[60px]">
        {line.status === 'needs-review' && <Badge tone="warn">prüfen</Badge>}
        {line.status === 'reviewed' && <Badge tone="ok">geprüft</Badge>}
        {!timed && <Badge tone="muted">ohne Zeit</Badge>}
        {timed && <span className="text-[10px] text-subtle">{SOURCE_LABEL[line.source] ?? line.source}</span>}
        {line.confidence !== undefined && timed && <span className="tabular text-[10px] text-subtle">· {Math.round(line.confidence * 100)} %</span>}
        {problems.length > 0 && <span className="text-[10px] text-warn">· {problems.length} Wort-Hinweis{problems.length > 1 ? 'e' : ''}</span>}
        {line.hidden && <EyeOff className="size-3 text-subtle" />}
        <div className="ml-auto hidden gap-0.5 group-hover:flex">
          <Tooltip label="Text bearbeiten (Doppelklick)">
            <button className="rounded p-0.5 text-subtle hover:text-fg" onClick={(e) => (e.stopPropagation(), setEditing(true))}>
              <Pencil className="size-3" />
            </button>
          </Tooltip>
          <Tooltip label={line.status === 'reviewed' ? 'Als ungeprüft markieren' : 'Als geprüft markieren'}>
            <button className="rounded p-0.5 text-subtle hover:text-ok" onClick={(e) => (e.stopPropagation(), markReviewed([line.id], line.status !== 'reviewed'))}>
              <CheckCheck className="size-3" />
            </button>
          </Tooltip>
          <Tooltip label={line.hidden ? 'Einblenden' : 'Im Video ausblenden'}>
            <button
              className="rounded p-0.5 text-subtle hover:text-fg"
              onClick={(e) => {
                e.stopPropagation();
                mutate((p) => {
                  const l = p.lyrics.find((x) => x.id === line.id)!;
                  if (l.hidden) delete l.hidden;
                  else l.hidden = true;
                });
              }}
            >
              <EyeOff className="size-3" />
            </button>
          </Tooltip>
        </div>
      </div>
    </div>
  );
}

const EXPORT_FORMATS: { id: LyricsFormat; label: string }[] = [
  { id: 'json', label: 'JSON (vollständig)' },
  { id: 'srt', label: 'SRT' },
  { id: 'vtt', label: 'WebVTT' },
  { id: 'lrc', label: 'LRC' },
  { id: 'elrc', label: 'Enhanced LRC' },
  { id: 'txt', label: 'Text' },
];

export function LyricsPanel({ jobs }: { jobs: Job[] }) {
  const project = useEditor((s) => s.project)!;
  const selection = useEditor((s) => s.selection);
  const update = useEditor((s) => s.update);
  const currentMs = usePlayback((s) => s.currentMs);
  const ui = useUi();
  const [mode, setMode] = useState<'list' | 'text'>(project.lyrics.length ? 'list' : 'text');
  const [draft, setDraft] = useState(project.lyricsText);
  const [separate, setSeparate] = useState(false);
  const [message, setMessage] = useState<{ tone: 'bad' | 'info'; text: string } | null>(null);
  const [confirmTranscribe, setConfirmTranscribe] = useState(false);
  const [exportFormat, setExportFormat] = useState<LyricsFormat>('srt');
  const fileRef = useRef<HTMLInputElement>(null);

  const syncJob = jobs.find((j) => (j.type === 'align' || j.type === 'transcribe') && (j.status === 'running' || j.status === 'queued'));
  const lastSync = jobs.find((j) => j.type === 'align' || j.type === 'transcribe');
  const activeId = useMemo(() => project.lyrics.find((l) => isTimed(l) && currentMs >= l.startMs && currentMs < l.endMs)?.id, [project.lyrics, currentMs]);
  const sectionStarts = useMemo(() => {
    const m = new Map<string, Section>();
    let prev: string | undefined;
    for (const l of project.lyrics) {
      if (l.sectionId && l.sectionId !== prev) {
        const s = project.sections.find((x) => x.id === l.sectionId);
        if (s) m.set(l.id, s);
      }
      prev = l.sectionId;
    }
    return m;
  }, [project.lyrics, project.sections]);
  const review = project.lyrics.filter((l) => l.status === 'needs-review');
  const shown = ui.reviewFilter ? project.lyrics.filter((l) => l.status !== 'reviewed') : project.lyrics;
  const stats = project.analysis?.alignment?.stats;

  const run = async (type: 'align' | 'transcribe') => {
    setMessage(null);
    if (!project.audio) return setMessage({ tone: 'bad', text: 'Zuerst eine Audiodatei importieren.' });
    try {
      await startJob(type, { mode: type === 'align' ? 'align' : 'transcribe', separate });
      setMessage({ tone: 'info', text: type === 'align' ? 'Synchronisation gestartet. Geprüfte Zeilen bleiben unverändert.' : 'Transkription gestartet.' });
    } catch (e) {
      setMessage({ tone: 'bad', text: (e as Error).message });
    }
  };

  const applyText = () => {
    update((p) => applyLyricsText(p, draft));
    setMode('list');
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-1 border-b border-line px-2 py-1.5">
        <Button size="sm" variant={mode === 'list' ? 'active' : 'ghost'} onClick={() => setMode('list')}>
          <ListChecks /> Zeilen
        </Button>
        <Button
          size="sm"
          variant={mode === 'text' ? 'active' : 'ghost'}
          onClick={() => {
            setDraft(project.lyricsText || linesToPlainText(project.lyrics, project.sections));
            setMode('text');
          }}
        >
          <Pencil /> Text
        </Button>
        <div className="flex-1" />
        <Tooltip label="Lyrics-Datei importieren (TXT, SRT, LRC, VTT, JSON)">
          <Button size="icon-sm" variant="ghost" onClick={() => fileRef.current?.click()}>
            <FileUp />
          </Button>
        </Tooltip>
        <input
          ref={fileRef}
          type="file"
          accept=".txt,.srt,.lrc,.vtt,.json"
          hidden
          onChange={async (e) => {
            const files = [...(e.target.files ?? [])].filter((f) => LYRICS_RE.test(f.name));
            e.target.value = '';
            try {
              const r = await uploadFiles(files);
              const warnings = r.flatMap((x) => x.warnings);
              setMessage(warnings.length ? { tone: 'info', text: warnings.join(' ') } : null);
              setMode('list');
            } catch (err) {
              setMessage({ tone: 'bad', text: (err as Error).message });
            }
          }}
        />
      </div>

      {mode === 'text' ? (
        <div className="flex min-h-0 flex-1 flex-col gap-2 p-2.5">
          <Textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            spellCheck={false}
            placeholder={'[Verse 1]\nErste Zeile\nZweite Zeile\n\n[Chorus]\n…'}
            className="min-h-0 flex-1 resize-none font-[inherit] text-[12.5px]"
          />
          <p className="text-[11px] leading-relaxed text-subtle">Eine Zeile pro Videozeile. Abschnitte mit [Verse], [Chorus], [Bridge] … markieren. Wörter werden exakt so übernommen; vorhandene Zeiten unveränderter Zeilen bleiben erhalten.</p>
          <div className="flex gap-2">
            <Button variant="primary" onClick={applyText} disabled={draft === project.lyricsText && project.lyrics.length > 0}>
              Übernehmen
            </Button>
            <Button variant="ghost" onClick={() => setMode('list')}>
              Abbrechen
            </Button>
          </div>
        </div>
      ) : (
        <>
          <div className="space-y-2 border-b border-line p-2.5">
            <div className="flex gap-1.5">
              <Tooltip label="Modus A: vorhandenen Text mit der Stimme abgleichen (lokal)">
                <Button className="flex-1" variant="primary" disabled={!!syncJob || !project.lyrics.length} onClick={() => void run('align')}>
                  {syncJob ? <Loader2 className="animate-spin" /> : <Wand2 />} Automatisch synchronisieren
                </Button>
              </Tooltip>
              <Tooltip label="Tap-Sync: Zeilenstarts im Takt antippen">
                <Button variant={ui.tapMode ? 'active' : 'outline'} onClick={() => ui.set({ tapMode: !ui.tapMode })} disabled={!project.lyrics.length}>
                  <Hand /> Tap
                </Button>
              </Tooltip>
            </div>
            <div className="flex items-center gap-2">
              <label className="flex items-center gap-1.5 text-[11px] text-muted">
                <Switch checked={separate} onCheckedChange={setSeparate} /> Gesangstrennung
              </label>
              <div className="flex-1" />
              <Button size="sm" variant="ghost" disabled={!!syncJob} onClick={() => (project.lyrics.length ? setConfirmTranscribe(true) : void run('transcribe'))}>
                <Sparkles /> Transkribieren
              </Button>
            </div>
            {confirmTranscribe && (
              <div className="rounded border border-warn/30 bg-warn/10 p-2 text-[11px] text-warn">
                Modus B ersetzt die vorhandenen Zeilen durch die Transkription. Der jetzige Stand bleibt über Rückgängig und den Versionsverlauf erreichbar.
                <div className="mt-1.5 flex gap-1.5">
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => {
                      setConfirmTranscribe(false);
                      void useEditor.getState().save({ snapshot: true }).then(() => run('transcribe'));
                    }}
                  >
                    Ersetzen
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setConfirmTranscribe(false)}>
                    Abbrechen
                  </Button>
                </div>
              </div>
            )}
            {syncJob && (
              <div className="text-[11px] text-muted">
                {syncJob.message ?? 'Wartet…'} · {Math.round(syncJob.progress * 100)} %
                <div className="mt-1 h-1 overflow-hidden rounded bg-line-strong">
                  <div className="h-full bg-accent transition-[width]" style={{ width: `${syncJob.progress * 100}%` }} />
                </div>
              </div>
            )}
            {!syncJob && lastSync?.status === 'failed' && <div className="text-[11px] text-bad">{lastSync.error}</div>}
            {message && <div className={cn('text-[11px]', message.tone === 'bad' ? 'text-bad' : 'text-info')}>{message.text}</div>}
            {stats && (
              <div className="text-[11px] text-subtle">
                {stats.matchedWords}/{stats.totalWords} Wörter erkannt · {stats.linesNeedingReview} Zeilen prüfen
              </div>
            )}
          </div>
          <div className="flex items-center gap-2 border-b border-line px-2.5 py-1">
            <label className="flex items-center gap-1.5 text-[11px] text-muted">
              <Switch checked={ui.reviewFilter} onCheckedChange={(v) => ui.set({ reviewFilter: v })} /> Nur ungeprüfte
            </label>
            {review.length > 0 && (
              <button
                className="flex items-center gap-1 text-[11px] text-warn hover:underline"
                onClick={() => {
                  const cur = project.lyrics.findIndex((l) => l.id === selection.lineIds[0]);
                  const next = review.find((l) => project.lyrics.indexOf(l) > cur) ?? review[0]!;
                  useEditor.getState().select({ lineIds: [next.id], wordId: null });
                  if (isTimed(next)) usePlayback.getState().seek(next.startMs);
                  document.querySelector(`[data-line-id="${next.id}"]`)?.scrollIntoView({ block: 'center' });
                }}
              >
                <AlertTriangle className="size-3" /> {review.length} prüfen
              </button>
            )}
            <div className="flex-1" />
            {selection.lineIds.length > 0 && (
              <Button size="sm" variant="ghost" onClick={() => markReviewed(selection.lineIds)}>
                <CheckCheck /> Geprüft
              </Button>
            )}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {shown.length === 0 && (
              <div className="p-4 text-[12px] text-muted">
                {project.lyrics.length ? 'Alle Zeilen sind geprüft.' : 'Noch keine Lyrics. Text einfügen, Datei importieren oder transkribieren.'}
                {!project.lyrics.length && (
                  <Button className="mt-2" size="sm" onClick={() => setMode('text')}>
                    Text einfügen
                  </Button>
                )}
              </div>
            )}
            {shown.map((l) => (
              <LineRow key={l.id} line={l} index={project.lyrics.indexOf(l)} selected={selection.lineIds.includes(l.id)} active={l.id === activeId} {...(sectionStarts.get(l.id) ? { section: sectionStarts.get(l.id)! } : {})} />
            ))}
          </div>
          <div className="flex items-center gap-1.5 border-t border-line p-2">
            <NativeSelect value={exportFormat} onChange={(e) => setExportFormat(e.target.value as LyricsFormat)} className="h-6 flex-1 text-[11.5px]">
              {EXPORT_FORMATS.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label}
                </option>
              ))}
            </NativeSelect>
            <Tooltip label={FORMAT_LOSSES[exportFormat]}>
              <Button size="sm" asChild>
                <a href={`/api/projects/${project.slug}/lyrics?format=${exportFormat}`} download>
                  <Download /> Export
                </a>
              </Button>
            </Tooltip>
          </div>
        </>
      )}
    </div>
  );
}
