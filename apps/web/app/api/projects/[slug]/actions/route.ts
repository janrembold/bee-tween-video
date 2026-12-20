import { cleanCache, duplicateProject, exportArchive, projectDir, renameProject } from '@bee/server';
import path from 'node:path';
import { HttpError } from '@bee/server';
import { readBody, route, type SlugCtx } from '@/lib/route';

export const dynamic = 'force-dynamic';

export const POST = route(async (req, { params }: SlugCtx) => {
  const { slug } = await params;
  const body = await readBody<{ action: string; title?: string }>(req);
  switch (body.action) {
    case 'duplicate':
      return { project: await duplicateProject(slug, body.title) };
    case 'rename':
      return { project: await renameProject(slug, body.title ?? '') };
    case 'archive': {
      const file = await exportArchive(slug);
      return { file: path.relative(projectDir(slug), file) };
    }
    case 'clean-cache':
      return cleanCache(slug);
    default:
      throw new HttpError(400, `Unbekannte Aktion: ${body.action}`);
  }
});
