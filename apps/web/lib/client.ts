import type { Song } from '@bee/core';
import type { Job } from '@bee/server';

export type SongState = { song: Song; audio: string | null; sync: Job | null; render: Job | null };

export const isActive = (job: Job | null) => job?.status === 'queued' || job?.status === 'running';

export const fileUrl = (slug: string, rel: string) => `/api/songs/${slug}/files/${rel.split('/').map(encodeURIComponent).join('/')}`;

export function clock(ms: number): string {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Calls the API. Files are sent as a form, everything else as JSON. */
export async function api<T>(url: string, method = 'GET', body?: unknown): Promise<T> {
  let payload: BodyInit | undefined;
  if (Array.isArray(body)) {
    const form = new FormData();
    for (const f of body as File[]) form.append('file', f);
    payload = form;
  } else if (body !== undefined) payload = JSON.stringify(body);
  const res = await fetch(url, { method, body: payload });
  const data = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || !data) throw new Error(data?.error ?? `Die App antwortet nicht richtig (${res.status}).`);
  return data;
}
