import { createProject, listProjects } from '@bee/server';
import { readBody, route } from '@/lib/route';

export const dynamic = 'force-dynamic';

export const GET = route(async () => ({ projects: await listProjects() }));

export const POST = route(async (req) => {
  const body = await readBody<{ title?: string; artist?: string }>(req);
  return { project: await createProject({ title: body.title ?? 'Untitled', ...(body.artist ? { artist: body.artist } : {}) }) };
});
