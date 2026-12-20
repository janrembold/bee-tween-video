import type { Job } from '@bee/server';
import { clearCancel, isCancelRequested, writeJob } from '@bee/server';

export type JobContext = {
  job: Job;
  signal: AbortSignal;
  log: (line: string) => void;
  progress: (p: number, message?: string) => void;
  flush: () => Promise<void>;
};

/** Wraps a job with throttled progress writes, ETA estimation and cancellation polling. */
export function createContext(job: Job): JobContext & { dispose: () => Promise<void> } {
  const controller = new AbortController();
  const started = Date.now();
  let dirty = true;
  let writing: Promise<void> = Promise.resolve();
  const flush = () => {
    if (!dirty) return writing;
    dirty = false;
    writing = writing.then(() => writeJob(job)).catch(() => undefined);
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
      const elapsed = Date.now() - started;
      if (p > 0.02) job.etaMs = Math.round((elapsed / p) * (1 - p));
      dirty = true;
    },
    flush,
    dispose: async () => {
      clearInterval(timer);
      await flush();
      await clearCancel(job.id);
    },
  };
}
