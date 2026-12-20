'use client';
import type { Job } from '@bee/server/jobs-types';
import { CheckCircle2, ChevronDown, ChevronRight, CircleX, Clock, Download, Loader2, RotateCcw, Square, X } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Tooltip } from '@/components/ui/misc';
import { api, cn, fileUrl, formatBytes, formatDuration } from '@/lib/utils';

function StatusIcon({ status }: { status: Job['status'] }) {
  if (status === 'running') return <Loader2 className="size-3.5 animate-spin text-accent" />;
  if (status === 'queued') return <Clock className="size-3.5 text-muted" />;
  if (status === 'done') return <CheckCircle2 className="size-3.5 text-ok" />;
  if (status === 'failed') return <CircleX className="size-3.5 text-bad" />;
  return <Square className="size-3.5 text-subtle" />;
}

const STATUS_LABEL: Record<Job['status'], string> = { queued: 'wartet', running: 'läuft', done: 'fertig', failed: 'fehlgeschlagen', canceled: 'abgebrochen' };

function JobRow({ job }: { job: Job }) {
  const [open, setOpen] = useState(job.status === 'failed');
  const file = typeof job.result?.file === 'string' ? job.result.file : undefined;
  const size = typeof job.result?.sizeBytes === 'number' ? job.result.sizeBytes : undefined;
  const active = job.status === 'running' || job.status === 'queued';
  const elapsed = job.startedAt ? (job.finishedAt ? Date.parse(job.finishedAt) : Date.now()) - Date.parse(job.startedAt) : 0;
  return (
    <div className="border-b border-line px-3 py-2">
      <div className="flex items-center gap-2">
        <button className="text-subtle hover:text-fg" onClick={() => setOpen(!open)}>
          {open ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
        </button>
        <StatusIcon status={job.status} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[12px]">{job.label}</div>
          <div className="text-[10.5px] text-subtle">
            {STATUS_LABEL[job.status]}
            {job.status === 'running' && job.message ? ` · ${job.message}` : ''}
            {job.status === 'running' && job.etaMs ? ` · noch ca. ${formatDuration(job.etaMs)}` : ''}
            {job.status === 'done' && elapsed ? ` · ${formatDuration(elapsed)}` : ''}
            {size ? ` · ${formatBytes(size)}` : ''}
          </div>
        </div>
        {active && (
          <Tooltip label="Abbrechen">
            <Button size="icon-sm" variant="ghost" onClick={() => void api(`/api/jobs/${job.id}`, { method: 'DELETE' })}>
              <X />
            </Button>
          </Tooltip>
        )}
        {(job.status === 'failed' || job.status === 'canceled') && (
          <Tooltip label="Erneut versuchen">
            <Button size="icon-sm" variant="ghost" onClick={() => void api(`/api/jobs/${job.id}`, { method: 'POST' })}>
              <RotateCcw />
            </Button>
          </Tooltip>
        )}
        {job.status === 'done' && file && job.projectSlug && (
          <Tooltip label="Öffnen / herunterladen">
            <Button size="icon-sm" variant="ghost" asChild>
              <a href={fileUrl(job.projectSlug, file)} target="_blank" rel="noreferrer">
                <Download />
              </a>
            </Button>
          </Tooltip>
        )}
      </div>
      {job.status === 'running' && (
        <div className="mt-1.5 h-1 overflow-hidden rounded bg-line-strong">
          <div className="h-full bg-accent transition-[width] duration-500" style={{ width: `${Math.round(job.progress * 100)}%` }} />
        </div>
      )}
      {open && (
        <div className="mt-1.5 space-y-1">
          {job.error && <div className="rounded bg-bad/10 p-1.5 text-[11px] text-bad">{job.error}</div>}
          {file && <div className="truncate font-mono text-[10.5px] text-muted">{file}</div>}
          {job.log.length > 0 && (
            <pre className={cn('max-h-[160px] overflow-auto whitespace-pre-wrap rounded bg-bg p-1.5 font-mono text-[10px] leading-relaxed text-muted')}>{job.log.slice(-60).join('\n')}</pre>
          )}
        </div>
      )}
    </div>
  );
}

export function QueuePanel({ jobs, onClose }: { jobs: Job[]; onClose: () => void }) {
  const active = jobs.filter((j) => j.status === 'running' || j.status === 'queued');
  const done = jobs.filter((j) => !(j.status === 'running' || j.status === 'queued'));
  return (
    <div className="fixed bottom-3 right-3 top-14 z-30 flex w-[400px] flex-col overflow-hidden rounded-lg border border-line-strong bg-panel shadow-2xl">
      <div className="flex h-10 shrink-0 items-center border-b border-line px-3">
        <span className="text-[13px] font-semibold">Warteschlange</span>
        <span className="ml-2 text-[11px] text-muted">{active.length} aktiv</span>
        <Button size="icon-sm" variant="ghost" className="ml-auto" onClick={onClose}>
          <X />
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {jobs.length === 0 && <p className="p-4 text-[12px] text-muted">Keine Aufträge. Renders, Analysen und Transkriptionen laufen hier im Hintergrund, auch wenn der Browser geschlossen wird.</p>}
        {active.map((j) => (
          <JobRow key={j.id} job={j} />
        ))}
        {done.length > 0 && <div className="px-3 pb-1 pt-3 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-subtle">Erledigt</div>}
        {done.map((j) => (
          <JobRow key={j.id} job={j} />
        ))}
      </div>
    </div>
  );
}
