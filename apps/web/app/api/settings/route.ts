import { readSettings, writeSettings, type Settings } from '@bee/server';
import { readBody, route } from '@/lib/route';

export const dynamic = 'force-dynamic';

export const GET = route(async () => ({ settings: await readSettings() }));
export const PUT = route(async (req) => ({ settings: await writeSettings(await readBody<Partial<Settings>>(req)) }));
