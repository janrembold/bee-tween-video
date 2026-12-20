import { NextResponse, type NextRequest } from 'next/server';

/**
 * The studio is a local tool: only requests addressed to localhost are served.
 * This blocks DNS-rebinding attempts from web pages even though the server binds to 127.0.0.1.
 */
export function proxy(req: NextRequest) {
  const host = (req.headers.get('host') ?? '').split(':')[0];
  if (host !== '127.0.0.1' && host !== 'localhost' && host !== '[::1]') {
    return new NextResponse('Forbidden', { status: 403 });
  }
  if (req.nextUrl.pathname.startsWith('/api/') && req.method !== 'GET' && req.method !== 'HEAD') {
    const origin = req.headers.get('origin');
    if (origin && !/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin)) return new NextResponse('Forbidden origin', { status: 403 });
  }
  return NextResponse.next();
}

export const config = { matcher: '/:path*' };
