import { deletePreset } from '@bee/server';
import { route } from '@/lib/route';

export const dynamic = 'force-dynamic';

export const DELETE = route(async (_req, { params }: { params: Promise<{ id: string }> }) => {
  await deletePreset((await params).id);
  return { ok: true };
});
