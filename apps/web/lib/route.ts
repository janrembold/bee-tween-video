import { NextResponse } from 'next/server';
import { HttpError } from '@bee/server';

type Handler<C> = (req: Request, ctx: C) => Promise<Response | unknown>;

/** Wraps a route handler: JSON responses, HttpError -> status code, everything else -> 500. */
export function route<C>(fn: Handler<C>) {
  return async (req: Request, ctx: C): Promise<Response> => {
    try {
      const out = await fn(req, ctx);
      if (out instanceof Response) return out;
      return NextResponse.json(out ?? { ok: true });
    } catch (err) {
      const status = err instanceof HttpError ? err.status : 500;
      if (status >= 500) console.error(err);
      return NextResponse.json({ error: (err as Error).message }, { status });
    }
  };
}

export async function readBody<T = Record<string, unknown>>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    throw new HttpError(400, 'Ungültiger JSON-Body');
  }
}

export type SlugCtx = { params: Promise<{ slug: string }> };
