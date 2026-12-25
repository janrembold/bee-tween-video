import fs from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { createId } from '@bee/core';
import { exists, readJson, writeJsonAtomic } from './fs-utils';
import { HttpError, jobsDir } from './paths';

export const JobTypeSchema = z.enum(['sync', 'render']);
export type JobType = z.infer<typeof JobTypeSchema>;

export const JobStatusSchema = z.enum(['queued', 'running', 'done', 'failed', 'canceled']);
export type JobStatus = z.infer<typeof JobStatusSchema>;

export const JobSchema = z.object({
  id: z.string(),
  type: JobTypeSchema,
  slug: z.string(),
  status: JobStatusSchema,
  progress: z.number().min(0).max(1),
  message: z.string().optional(),
  log: z.array(z.string()),
  /** Rendered video, relative to the song folder. */
  file: z.string().optional(),
  error: z.string().optional(),
  createdAt: z.string(),
  startedAt: z.string().optional(),
  finishedAt: z.string().optional(),
});
export type Job = z.infer<typeof JobSchema>;

const jobFile = (id: string) => {
  if (!/^[\w-]+$/.test(id)) throw new HttpError(400, 'Ungültige Job-ID');
  return path.join(jobsDir(), `${id}.json`);
};
const cancelFile = (id: string) => path.join(jobsDir(), `${id}.cancel`);

/** Queues a job. If the same one is already waiting, that one is returned. */
export async function enqueueJob(type: JobType, slug: string): Promise<Job> {
  const waiting = (await listJobs(slug)).find((j) => j.type === type && j.status === 'queued');
  if (waiting) return waiting;
  const job: Job = { id: `${Date.now().toString(36)}-${createId()}`, type, slug, status: 'queued', progress: 0, log: [], createdAt: new Date().toISOString() };
  await writeJsonAtomic(jobFile(job.id), job);
  return job;
}

export async function readJob(id: string): Promise<Job | null> {
  const f = jobFile(id);
  if (!(await exists(f))) return null;
  const r = JobSchema.safeParse(await readJson(f).catch(() => null));
  return r.success ? r.data : null;
}

export async function writeJob(job: Job): Promise<void> {
  await writeJsonAtomic(jobFile(job.id), { ...job, log: job.log.slice(-300) });
}

/** All jobs, newest first. */
export async function listJobs(slug?: string): Promise<Job[]> {
  await fs.mkdir(jobsDir(), { recursive: true });
  const files = (await fs.readdir(jobsDir())).filter((f) => f.endsWith('.json')).sort().reverse();
  const jobs = await Promise.all(files.map(async (f) => JobSchema.safeParse(await readJson(path.join(jobsDir(), f)).catch(() => null)).data));
  return jobs.filter((j): j is Job => !!j && (!slug || j.slug === slug));
}

/** Cancellation is a separate marker file so it never races with progress writes. */
export async function requestCancel(id: string): Promise<void> {
  const job = await readJob(id);
  if (!job) throw new HttpError(404, 'Auftrag nicht gefunden');
  if (job.status === 'queued') {
    await writeJob({ ...job, status: 'canceled', finishedAt: new Date().toISOString(), message: 'Abgebrochen' });
    return;
  }
  await fs.writeFile(cancelFile(id), new Date().toISOString());
}

export const isCancelRequested = (id: string) => exists(cancelFile(id));
export const clearCancel = (id: string) => fs.rm(cancelFile(id), { force: true });

/** Removes finished jobs older than `days`. */
export async function pruneJobs(days = 14): Promise<number> {
  const cutoff = Date.now() - days * 86_400_000;
  let n = 0;
  for (const j of await listJobs()) {
    if (['done', 'failed', 'canceled'].includes(j.status) && Date.parse(j.finishedAt ?? j.createdAt) < cutoff) {
      await fs.rm(jobFile(j.id), { force: true });
      n++;
    }
  }
  return n;
}
