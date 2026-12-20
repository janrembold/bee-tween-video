import { enqueueJob, HttpError, readJob, requestCancel } from '@bee/server';
import { route } from '@/lib/route';

export const dynamic = 'force-dynamic';
type Ctx = { params: Promise<{ id: string }> };

export const GET = route(async (_req, { params }: Ctx) => {
  const job = await readJob((await params).id);
  if (!job) throw new HttpError(404, 'Job nicht gefunden');
  return { job };
});

/** Cancel */
export const DELETE = route(async (_req, { params }: Ctx) => {
  await requestCancel((await params).id);
  return { ok: true };
});

/** Retry: enqueues a copy of a finished job. */
export const POST = route(async (_req, { params }: Ctx) => {
  const job = await readJob((await params).id);
  if (!job) throw new HttpError(404, 'Job nicht gefunden');
  return { job: await enqueueJob({ type: job.type, ...(job.projectSlug ? { projectSlug: job.projectSlug } : {}), label: job.label, params: job.params }) };
});
