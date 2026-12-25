import { clearCancel, isCancelRequested, writeJob, type Job } from '@bee/server';

export type JobContext = {
  job: Job;
  signal: AbortSignal;
  log: (line: string) => void;
  progress: (p: number, message?: string) => void;
};

/** Wraps a job with throttled progress writes and cancellation polling. */
export function createContext(job: Job): JobContext & { dispose: () => Promise<void> } {
  const controller = new AbortController();
  let dirty = false;
  let writing: Promise<void> = Promise.resolve();
  const flush = () => {
    if (dirty) writing = writing.then(() => writeJob(job)).catch(() => undefined);
    dirty = false;
    return writing;
  };
  const timer = setInterval(async () => {
    if (await isCancelRequested(job.id)) controller.abort();
    void flush();
  }, 500);
  return {
    job,
    signal: controller.signal,
    log: (line) => {
      job.log.push(`${new Date().toISOString().slice(11, 19)} ${line}`);
      dirty = true;
    },
    progress: (p, message) => {
      job.progress = Math.max(0, Math.min(1, p));
      if (message) job.message = message;
      dirty = true;
    },
    dispose: async () => {
      clearInterval(timer);
      await flush();
      await clearCancel(job.id);
    },
  };
}
