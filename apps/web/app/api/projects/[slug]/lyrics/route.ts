import { exportLyrics, FORMAT_EXTENSIONS, type LyricsFormat } from '@bee/core';
import { HttpError, loadProject } from '@bee/server';
import { route, type SlugCtx } from '@/lib/route';

export const dynamic = 'force-dynamic';

/** Lyrics export: ?format=json|srt|vtt|lrc|elrc|txt */
export const GET = route(async (req, { params }: SlugCtx) => {
  const { slug } = await params;
  const format = (new URL(req.url).searchParams.get('format') ?? 'json') as LyricsFormat;
  if (!(format in FORMAT_EXTENSIONS)) throw new HttpError(400, 'Unbekanntes Format');
  const { project } = await loadProject(slug);
  const body = exportLyrics(format, project.lyrics, project.sections, { title: project.title, artist: project.artist, ...(project.album ? { album: project.album } : {}) });
  const name = `${project.artist} - ${project.title}${format === 'elrc' ? ' (enhanced)' : ''}.${FORMAT_EXTENSIONS[format]}`;
  return new Response(body, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(name)}` },
  });
});
