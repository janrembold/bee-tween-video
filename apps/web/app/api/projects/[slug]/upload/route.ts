import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { HttpError, importIntoProject } from '@bee/server';
import { route, type SlugCtx } from '@/lib/route';

export const dynamic = 'force-dynamic';

/** Multipart upload of one or more files. Each file is copied into the project unchanged. */
export const POST = route(async (req, { params }: SlugCtx) => {
  const { slug } = await params;
  const form = await req.formData();
  const files = form.getAll('file').filter((f): f is File => f instanceof File);
  if (!files.length) throw new HttpError(400, 'Keine Datei');
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'bee-upload-'));
  const results = [];
  try {
    // Audio first so that later imports (lyrics) know the duration.
    const order = (f: File) => (/\.(wav|flac|mp3|m4a|aac|aiff?)$/i.test(f.name) ? 0 : /\.(txt|srt|lrc|vtt|json)$/i.test(f.name) ? 2 : 1);
    for (const file of [...files].sort((a, b) => order(a) - order(b))) {
      const tmp = path.join(tmpDir, path.basename(file.name));
      await fs.writeFile(tmp, Buffer.from(await file.arrayBuffer()));
      const r = await importIntoProject(slug, tmp, file.name);
      results.push({ name: file.name, kind: r.kind, warnings: r.warnings });
    }
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
  return { results };
});
