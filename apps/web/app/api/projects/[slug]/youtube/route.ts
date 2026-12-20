import { youtubeChapters, youtubeDescription, youtubeSubtitles } from '@bee/core';
import { HttpError, loadProject } from '@bee/server';
import { route, type SlugCtx } from '@/lib/route';

export const dynamic = 'force-dynamic';

/** YouTube upload helpers. ?download=srt|description returns a file, otherwise JSON. */
export const GET = route(async (req, { params }: SlugCtx) => {
  const { slug } = await params;
  const { project } = await loadProject(slug);
  const download = new URL(req.url).searchParams.get('download');
  if (!download) return { chapters: youtubeChapters(project), description: youtubeDescription(project) };
  const base = `${project.artist} - ${project.title}`;
  let body: string;
  let name: string;
  if (download === 'srt') {
    body = youtubeSubtitles(project);
    name = `${base}.srt`;
  } else if (download === 'description') {
    body = youtubeDescription(project);
    name = `${base} - YouTube.txt`;
  } else throw new HttpError(400, 'Unbekannter Download');
  return new Response(body, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(name)}` },
  });
});
