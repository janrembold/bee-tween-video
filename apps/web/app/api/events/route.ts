import { listJobs } from '@bee/server';

export const dynamic = 'force-dynamic';

/** Server-Sent Events: pushes the job list whenever it changes (polls the job folder). */
export async function GET(req: Request) {
  const project = new URL(req.url).searchParams.get('project') ?? undefined;
  const encoder = new TextEncoder();
  let timer: ReturnType<typeof setInterval> | undefined;
  const stream = new ReadableStream({
    start(controller) {
      let last = '';
      const send = async () => {
        try {
          const jobs = await listJobs({ ...(project ? { projectSlug: project } : {}), limit: 60 });
          const payload = JSON.stringify(jobs);
          if (payload !== last) {
            last = payload;
            controller.enqueue(encoder.encode(`event: jobs\ndata: ${payload}\n\n`));
          } else controller.enqueue(encoder.encode(`: ping\n\n`));
        } catch {
          // ignore transient read errors
        }
      };
      void send();
      timer = setInterval(send, 800);
      req.signal.addEventListener('abort', () => {
        clearInterval(timer);
        try {
          controller.close();
        } catch {
          // already closed
        }
      });
    },
    cancel() {
      clearInterval(timer);
    },
  });
  return new Response(stream, { headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive' } });
}
