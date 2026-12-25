import { addFile, fileKind, HttpError } from '@bee/server';

export async function readFiles(req: Request): Promise<File[]> {
  const files = (await req.formData()).getAll('file').filter((f): f is File => f instanceof File);
  if (!files.length) throw new HttpError(400, 'Es wurde keine Datei ausgewählt.');
  for (const f of files) fileKind(f.name); // refuse unknown types before anything is stored
  return files;
}

export async function addFiles(slug: string, files: File[]) {
  for (const f of files) await addFile(slug, f.name, new Uint8Array(await f.arrayBuffer()));
}
