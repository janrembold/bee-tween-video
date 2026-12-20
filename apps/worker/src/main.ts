import { listJobs, readSettings, writeJob, pruneJobs, type Job, type JobType } from '@bee/server';
import { createContext } from './context';
import { runAnalyzeAudio } from './handlers/analyze';
import { runBatch } from './handlers/batch';
import { runRender, runThumbnail } from './handlers/render';
import { runTranscribe } from './handlers/transcribe';
import type { JobContext } from './context';
import { getServeUrl } from './remotion';

const HANDLERS: Record<JobType, (ctx: JobContext) => Promise<Record<string, unknown>>> = {
  'analyze-audio': runAnalyzeAudio,
  transcribe: runTranscribe,
  align: runTranscribe,
  render: runRender,
  thumbnail: runThumbnail,
  batch: runBatch,
};

/** Jobs are grouped into resource classes with separate concurrency limits. */
const resourceClass = (t: JobType) => (t === 'render' || t === 'thumbnail' ? 'render' : t === 'batch' ? 'batch' : 'analysis');

const running = new Map<string, Promise<void>>();
const runningClass = new Map<string, string>();

async function execute(job: Job) {
  job.status = 'running';
  job.startedAt = new Date().toISOString();
  job.progress = 0;
  await writeJob(job);
  const ctx = createContext(job);
  ctx.log(`Start: ${job.label}`);
  try {
    const result = await HANDLERS[job.type](ctx);
    job.status = 'done';
    job.result = result;
    job.progress = 1;
    job.message = 'Fertig';
  } catch (err) {
    const canceled = ctx.signal.aborted;
    job.status = canceled ? 'canceled' : 'failed';
    job.error = canceled ? undefined : (err as Error).message;
    job.message = canceled ? 'Abgebrochen' : 'Fehler';
    ctx.log(canceled ? 'Abgebrochen' : `Fehler: ${(err as Error).stack ?? err}`);
  } finally {
    job.finishedAt = new Date().toISOString();
    delete job.etaMs;
    await ctx.dispose();
    await writeJob(job);
  }
}

async function tick() {
  const settings = await readSettings();
  const limits: Record<string, number> = { render: settings.maxParallelRenders, analysis: settings.maxParallelAnalyses, batch: 1 };
  const queued = (await listJobs()).filter((j) => j.status === 'queued').reverse(); // oldest first
  for (const job of queued) {
    if (running.has(job.id)) continue;
    const cls = resourceClass(job.type);
    const inUse = [...runningClass.values()].filter((c) => c === cls).length;
    if (inUse >= (limits[cls] ?? 1)) continue;
    runningClass.set(job.id, cls);
    running.set(
      job.id,
      execute(job).finally(() => {
        running.delete(job.id);
        runningClass.delete(job.id);
      }),
    );
  }
}

/** Jobs that were running when the worker stopped are marked failed (they can be re-queued from the UI). */
async function recover() {
  for (const j of await listJobs()) {
    if (j.status === 'running') {
      await writeJob({ ...j, status: 'failed', error: 'Worker wurde während des Jobs beendet.', finishedAt: new Date().toISOString() });
    }
  }
  await pruneJobs(30);
}

export async function startWorker() {
  await recover();
  console.log('[worker] ready');
  // Warm the Remotion bundle so the first render starts quickly.
  getServeUrl((s) => console.log(`[worker] ${s}`)).catch((e) => console.error('[worker] bundle failed', e));
  let busy = false;
  setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      await tick();
    } catch (e) {
      console.error('[worker] tick failed', e);
    } finally {
      busy = false;
    }
  }, 700);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  void startWorker();
}
