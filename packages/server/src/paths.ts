import os from 'node:os';
import path from 'node:path';

/** Root folder for all projects, presets, jobs and caches. Override with BEE_DATA_DIR. */
export function dataDir(): string {
  return path.resolve(/*turbopackIgnore: true*/ process.env.BEE_DATA_DIR ?? path.join(os.homedir(), 'BeeTween'));
}

export const projectsDir = () => path.join(dataDir(), 'projects');
export const presetsDir = () => path.join(dataDir(), 'presets');
export const jobsDir = () => path.join(dataDir(), 'jobs');
export const cacheDir = () => path.join(dataDir(), 'cache');
export const inputDir = () => path.join(dataDir(), 'input');
export const settingsPath = () => path.join(dataDir(), 'settings.json');

export const projectDir = (slug: string) => path.join(projectsDir(), assertSlug(slug));

export function assertSlug(slug: string): string {
  if (!/^[a-z0-9][a-z0-9-]{0,80}$/.test(slug)) throw new HttpError(400, `Ungültiger Projektname: ${slug}`);
  return slug;
}

/**
 * Resolves a project-relative path and refuses anything that escapes the project folder
 * (path traversal protection for all file routes).
 */
export function resolveInside(base: string, rel: string): string {
  const full = path.resolve(base, rel);
  const relative = path.relative(base, full);
  if (relative.startsWith('..') || path.isAbsolute(relative)) throw new HttpError(400, 'Pfad außerhalb des Projekts');
  return full;
}

export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}
