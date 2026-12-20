'use client';
import type { Job } from '@bee/server/jobs-types';
import { useEffect, useRef, useState } from 'react';

/** Live job list via Server-Sent Events. Calls onFinished once per job that finishes while watching. */
export function useJobs(projectSlug?: string, onFinished?: (job: Job) => void): Job[] {
  const [jobs, setJobs] = useState<Job[]>([]);
  const seen = useRef<Map<string, string>>(new Map());
  const cb = useRef(onFinished);
  cb.current = onFinished;
  useEffect(() => {
    const es = new EventSource(`/api/events${projectSlug ? `?project=${encodeURIComponent(projectSlug)}` : ''}`);
    let first = true;
    es.addEventListener('jobs', (e) => {
      const list = JSON.parse((e as MessageEvent).data) as Job[];
      for (const j of list) {
        const prev = seen.current.get(j.id);
        if (!first && prev && prev !== j.status && (j.status === 'done' || j.status === 'failed')) cb.current?.(j);
        seen.current.set(j.id, j.status);
      }
      first = false;
      setJobs(list);
    });
    return () => es.close();
  }, [projectSlug]);
  return jobs;
}
