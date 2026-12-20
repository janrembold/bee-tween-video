import type { TemplateConfig } from '@bee/core';
import { listPresets, savePreset } from '@bee/server';
import { readBody, route } from '@/lib/route';

export const dynamic = 'force-dynamic';

export const GET = route(async () => ({ presets: await listPresets() }));

export const POST = route(async (req) => {
  const body = await readBody<{ name: string; template: TemplateConfig; id?: string }>(req);
  return { preset: await savePreset(body.name, body.template, body.id) };
});
