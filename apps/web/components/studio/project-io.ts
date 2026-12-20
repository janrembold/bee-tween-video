'use client';
import type { LyricProject } from '@bee/core';
import type { Job } from '@bee/server/jobs-types';
import { api } from '@/lib/utils';
import { useEditor } from '@/stores/editor';

export type UploadResult = { name: string; kind: string; warnings: string[] };

/**
 * Uploads files into the current project. Pending edits are saved first, because the server
 * writes the project during the import; afterwards the server version is taken over.
 */
export async function uploadFiles(files: File[]): Promise<UploadResult[]> {
  const { project, save, replaceFromServer } = useEditor.getState();
  if (!project || !files.length) return [];
  if (useEditor.getState().dirty) await save();
  const form = new FormData();
  for (const f of files) form.append('file', f);
  const r = await api<{ results: UploadResult[] }>(`/api/projects/${project.slug}/upload`, { method: 'POST', body: form });
  const fresh = await api<{ project: LyricProject }>(`/api/projects/${project.slug}`);
  replaceFromServer(fresh.project);
  return r.results;
}

/** Starts a job for the current project after saving pending edits, so the worker sees them. */
export async function startJob(type: Job['type'], params: Record<string, unknown> = {}): Promise<Job> {
  const { project, save, dirty } = useEditor.getState();
  if (!project) throw new Error('Kein Projekt geladen');
  if (dirty) await save();
  const r = await api<{ job: Job }>('/api/jobs', { method: 'POST', json: { type, projectSlug: project.slug, params } });
  return r.job;
}

export const AUDIO_RE = /\.(wav|flac|mp3|m4a|aac|aiff?)$/i;
export const LYRICS_RE = /\.(txt|srt|lrc|vtt|json)$/i;
