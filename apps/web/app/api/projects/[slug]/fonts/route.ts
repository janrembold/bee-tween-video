import { projectFonts } from '@bee/server';
import { route, type SlugCtx } from '@/lib/route';

export const dynamic = 'force-dynamic';

export const GET = route(async (_req, { params }: SlugCtx) => ({ fonts: await projectFonts((await params).slug) }));
