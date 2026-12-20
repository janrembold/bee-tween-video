import { listHistory, restoreHistory } from '@bee/server';
import { readBody, route, type SlugCtx } from '@/lib/route';

export const dynamic = 'force-dynamic';

export const GET = route(async (_req, { params }: SlugCtx) => ({ versions: await listHistory((await params).slug) }));

export const POST = route(async (req, { params }: SlugCtx) => {
  const { id } = await readBody<{ id: string }>(req);
  return { project: await restoreHistory((await params).slug, id) };
});
