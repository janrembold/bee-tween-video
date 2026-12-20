import fs from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { createId } from '@bee/core';
import { exists, readJson, writeJsonAtomic } from './fs-utils';
import { HttpError, jobsDir } from './paths';

export const JobTypeSchema = z.enum(['analyze-audio', 'transcribe', 'align', 'render', 'thumbnail', 'batch']);
export type JobType = z.infer<typeof JobTypeSchema>;

export const JobStatusSchema = z.enum(['queued', 'running', 'done', 'failed', 'canceled']);
export type JobStatus = z.infer<typeof JobStatusSchema>;

export const JobSchema = z.object({
  id: z.string(),
  type: JobTypeSchema,
  projectSlug: z.string().optional(),
  label: z.string(),
  params: z.record(z.string(), z.unknown()),
  status: JobStatusSchema,
  progress: z.number().min(0).max(1),
  etaMs: z.number().optional(),
  message: z.string().optional(),
  log: z.array(z.string()),
  result: z.record(z.string(), z.unknown()).optional(),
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

export async function enqueueJob(input: { type: JobType; projectSlug?: string; label: string; params?: Record<string, unknown> }): Promise<Job> {
  await fs.mkdir(jobsDir(), { recursive: true });
  const job: Job = {
    id: `${Date.now().toString(36)}-${createId()}`,
    type: input.type,
    ...(input.projectSlug ? { projectSlug: input.projectSlug } : {}),
    label: input.label,
    params: input.params ?? {},
    status: 'queued',
    progress: 0,
    log: [],
    createdAt: new Date().toISOString(),
  };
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

export async function listJobs(filter: { projectSlug?: string; limit?: number } = {}): Promise<Job[]> {
  await fs.mkdir(jobsDir(), { recursive: true });
  const files = (await fs.readdir(jobsDir())).filter((f) => f.endsWith('.json')).sort().reverse();
  const out: Job[] = [];
  for (const f of files) {
    const r = JobSchema.safeParse(await readJson(path.join(jobsDir(), f)).catch(() => null));
    if (!r.success) continue;
    if (filter.projectSlug && r.data.projectSlug !== filter.projectSlug) continue;
    out.push(r.data);
    if (filter.limit && out.length >= filter.limit) break;
  }
  return out;
}

/** Cancellation is a separate marker file so it never races with progress writes. */
export async function requestCancel(id: string): Promise<void> {
  const job = await readJob(id);
  if (!job) throw new HttpError(404, 'Job nicht gefunden');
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
