import { enqueueJob, HttpError, JobTypeSchema, listJobs, loadProject } from '@bee/server';
import { readBody, route } from '@/lib/route';

export const dynamic = 'force-dynamic';

export const GET = route(async (req) => {
  const project = new URL(req.url).searchParams.get('project') ?? undefined;
  return { jobs: await listJobs({ ...(project ? { projectSlug: project } : {}), limit: 100 }) };
});

const LABELS: Record<string, string> = {
  'analyze-audio': 'Audioanalyse',
  transcribe: 'Transkription',
  align: 'Synchronisation',
  render: 'Render',
  thumbnail: 'Thumbnail',
  batch: 'Batch-Import',
};

export const POST = route(async (req) => {
  const body = await readBody<{ type: string; projectSlug?: string; params?: Record<string, unknown> }>(req);
  const type = JobTypeSchema.safeParse(body.type);
  if (!type.success) throw new HttpError(400, 'Unbekannter Jobtyp');
  let label = LABELS[type.data] ?? type.data;
  if (body.projectSlug) {
    const { project } = await loadProject(body.projectSlug);
    label = `${label}: ${project.title}`;
    if (type.data === 'render') {
      const pid = String(body.params?.profileId ?? '');
      const prof = project.exports.find((e) => e.id === pid);
      if (prof) label += ` (${prof.name}${body.params?.range ? ', Ausschnitt' : ''}${body.params?.preview ? ', Vorschau' : ''})`;
    }
  }
  return { job: await enqueueJob({ type: type.data, ...(body.projectSlug ? { projectSlug: body.projectSlug } : {}), label, params: body.params ?? {} }) };
});
