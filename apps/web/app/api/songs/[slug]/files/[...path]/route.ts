import { createReadStream } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { songDir, resolveInside } from '@bee/server';
import { route } from '@/lib/route';

export const dynamic = 'force-dynamic';

const MIME: Record<string, string> = {
  '.wav': 'audio/wav',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp',
  '.mp4': 'video/mp4',
};

/** Serves song files with HTTP Range support (needed for audio seeking in the player). */
export const GET = route(async (req, { params }: { params: Promise<{ slug: string; path: string[] }> }) => {
  const { slug, path: parts } = await params;
  const base = songDir(slug);
  const file = resolveInside(base, parts.map(decodeURIComponent).join('/'));
  const stat = await fs.stat(file).catch(() => null);
  if (!stat?.isFile()) return new Response('Not found', { status: 404 });
  const type = MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream';
  const download = new URL(req.url).searchParams.get('download') === '1';
  const headers: Record<string, string> = { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-cache' };
  if (download) headers['Content-Disposition'] = `attachment; filename*=UTF-8''${encodeURIComponent(path.basename(file))}`;
  const range = req.headers.get('range');
  const m = range && /bytes=(\d*)-(\d*)/.exec(range);
  if (m) {
    const start = m[1] ? Number(m[1]) : Math.max(0, stat.size - Number(m[2]));
    const end = m[1] && m[2] ? Math.min(Number(m[2]), stat.size - 1) : stat.size - 1;
    const stream = Readable.toWeb(createReadStream(file, { start, end })) as ReadableStream;
    return new Response(stream, { status: 206, headers: { ...headers, 'Content-Range': `bytes ${start}-${end}/${stat.size}`, 'Content-Length': String(end - start + 1) } });
  }
  const stream = Readable.toWeb(createReadStream(file)) as ReadableStream;
  return new Response(stream, { headers: { ...headers, 'Content-Length': String(stat.size) } });
});
