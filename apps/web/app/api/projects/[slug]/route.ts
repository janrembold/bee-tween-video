import { loadProject, saveProject, trashProject, writeSettings } from '@bee/server';
import { readBody, route, type SlugCtx } from '@/lib/route';

export const dynamic = 'force-dynamic';

export const GET = route(async (_req, { params }: SlugCtx) => {
  const { slug } = await params;
  return loadProject(slug);
});

/** Save (autosave or explicit). ?snapshot=1 creates a history entry. */
export const PUT = route(async (req, { params }: SlugCtx) => {
  const { slug } = await params;
  const snapshot = new URL(req.url).searchParams.get('snapshot') === '1';
  const project = await saveProject(slug, await readBody(req), { snapshot });
  // Remember the design for Quick Create.
  await writeSettings({ lastTemplate: project.template });
  return { project };
});

export const DELETE = route(async (_req, { params }: SlugCtx) => {
  const { slug } = await params;
  await trashProject(slug);
  return { ok: true };
});
