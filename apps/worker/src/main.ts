import { listJobs, pruneJobs, writeJob, type Job, type JobType } from '@bee/server';
import { createContext, type JobContext } from './context';
import { getServeUrl, runRender } from './render';
import { runSync } from './sync';

const HANDLERS: Record<JobType, (ctx: JobContext) => Promise<void>> = { sync: runSync, render: runRender };
/** One job per type at a time: a long render never blocks a synchronisation. */
const running = new Set<JobType>();

async function execute(job: Job) {
  Object.assign(job, { status: 'running', startedAt: new Date().toISOString() });
  await writeJob(job);
  const ctx = createContext(job);
  try {
    await HANDLERS[job.type](ctx);
    Object.assign(job, { status: 'done', progress: 1 });
  } catch (err) {
    job.status = ctx.signal.aborted ? 'canceled' : 'failed';
    if (!ctx.signal.aborted) {
      job.error = (err as Error).message;
      ctx.log((err as Error).stack ?? String(err));
      console.error(`[worker] ${job.type} ${job.slug}: ${job.error}`);
    }
  } finally {
    job.finishedAt = new Date().toISOString();
    await ctx.dispose();
    await writeJob(job);
  }
}

async function tick() {
  const queued = (await listJobs()).filter((j) => j.status === 'queued').reverse(); // oldest first
  for (const job of queued) {
    if (running.has(job.type)) continue;
    running.add(job.type);
    void execute(job)
      .catch((e) => console.error('[worker]', e))
      .finally(() => running.delete(job.type));
  }
}

// Jobs that were running when the worker stopped can be started again from the app.
for (const job of await listJobs()) {
  if (job.status === 'running') await writeJob({ ...job, status: 'failed', error: 'Die App wurde währenddessen beendet. Bitte noch einmal starten.', finishedAt: new Date().toISOString() });
}
await pruneJobs();
console.log('[worker] bereit');
getServeUrl().catch((e) => console.error('[worker] Vorbereiten der Videovorlage fehlgeschlagen', e));
for (;;) {
  await tick().catch((e) => console.error('[worker]', e));
  await new Promise((r) => setTimeout(r, 700));
}
