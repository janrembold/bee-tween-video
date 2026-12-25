import { enqueueJob, HttpError, JobTypeSchema, listJobs, loadSong, requestCancel } from '@bee/server';
import { readBody, route, type SlugCtx } from '@/lib/route';
import { songState } from '@/lib/state';

export const dynamic = 'force-dynamic';

export const POST = route(async (req, { params }: SlugCtx) => {
  const { slug } = await params;
  const type = JobTypeSchema.safeParse((await readBody<{ type?: string }>(req)).type);
  if (!type.success) throw new HttpError(400, 'Unbekannter Auftrag');
  await loadSong(slug);
  await enqueueJob(type.data, slug);
  return songState(slug);
});

/** Cancels whatever is waiting or running for this song. */
export const DELETE = route(async (_req, { params }: SlugCtx) => {
  const { slug } = await params;
  for (const j of await listJobs(slug)) if (j.status === 'queued' || j.status === 'running') await requestCancel(j.id);
  return songState(slug);
});
