import fs from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import type { LyricProject, TemplateConfig } from '@bee/core';
import {
  createProject as newProject,
  createId,
  exportLyrics,
  loadProject as migrateAndValidate,
  LyricProjectSchema,
  slugify,
  TemplateConfigSchema,
} from '@bee/core';
import { dirSize, exists, listFiles, readJson, writeFileAtomic, writeJsonAtomic } from './fs-utils';
import { assertSlug, dataDir, HttpError, presetsDir, projectDir, projectsDir, settingsPath } from './paths';
import { run } from './proc';

export const PROJECT_SUBDIRS = ['assets/audio', 'assets/images', 'assets/fonts', 'assets/video', 'lyrics', 'analysis', 'cache', 'exports', '.history'];

export type ProjectSummary = {
  slug: string;
  title: string;
  artist: string;
  durationMs: number;
  updatedAt: string;
  templateId: string;
  needsReview: boolean;
  hasAudio: boolean;
  coverPath?: string;
  error?: string;
};

const projectFile = (slug: string) => path.join(projectDir(slug), 'project.json');

export async function listProjects(): Promise<ProjectSummary[]> {
  await fs.mkdir(projectsDir(), { recursive: true });
  const out: ProjectSummary[] = [];
  for (const e of await fs.readdir(projectsDir(), { withFileTypes: true })) {
    if (!e.isDirectory() || e.name.startsWith('.')) continue;
    try {
      const p = (await readJson<LyricProject>(path.join(projectsDir(), e.name, 'project.json'))) as LyricProject;
      out.push({
        slug: e.name,
        title: p.title,
        artist: p.artist,
        durationMs: p.durationMs ?? 0,
        updatedAt: p.updatedAt,
        templateId: p.template?.templateId ?? 'cinematic-soul',
        needsReview: !!p.flags?.needsReview,
        hasAudio: !!p.audio,
        ...(p.audio?.coverPath ? { coverPath: p.audio.coverPath } : {}),
      });
    } catch (err) {
      out.push({ slug: e.name, title: e.name, artist: '', durationMs: 0, updatedAt: '', templateId: '', needsReview: false, hasAudio: false, error: String(err) });
    }
  }
  return out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

async function uniqueSlug(base: string): Promise<string> {
  let slug = slugify(base);
  let n = 2;
  while (await exists(path.join(projectsDir(), slug))) slug = `${slugify(base)}-${n++}`;
  return slug;
}

export async function createProject(input: { title: string; artist?: string; template?: TemplateConfig }): Promise<LyricProject> {
  const title = input.title.trim() || 'Untitled';
  const slug = await uniqueSlug(title);
  const settings = await readSettings();
  const project = newProject({ title, ...(input.artist ? { artist: input.artist } : {}) });
  project.slug = slug;
  const template = input.template ?? settings.lastTemplate;
  if (template) project.template = TemplateConfigSchema.parse(template);
  const dir = projectDir(slug);
  for (const sub of PROJECT_SUBDIRS) await fs.mkdir(path.join(/*turbopackIgnore: true*/ dir, sub), { recursive: true });
  await writeJsonAtomic(projectFile(slug), project);
  return project;
}

export async function loadProject(slug: string): Promise<{ project: LyricProject; migratedFrom: number | null }> {
  const file = projectFile(slug);
  if (!(await exists(file))) throw new HttpError(404, `Projekt nicht gefunden: ${slug}`);
  const raw = await readJson(file);
  const result = migrateAndValidate(raw);
  if (result.migratedFrom !== null) {
    await fs.copyFile(file, `${file}.v${result.migratedFrom}.bak`);
    await writeJsonAtomic(file, result.project);
  }
  if (result.project.slug !== slug) result.project.slug = slug;
  return result;
}

const SNAPSHOT_INTERVAL_MS = 5 * 60_000;
const MAX_SNAPSHOTS = 30;

/**
 * Saves the project atomically and writes the derived lyric files. History snapshots are taken
 * on explicit saves and at most every 5 minutes during autosave.
 */
export async function saveProject(slug: string, input: unknown, opts: { snapshot?: boolean } = {}): Promise<LyricProject> {
  const parsed = LyricProjectSchema.safeParse(input);
  if (!parsed.success) {
    const i = parsed.error.issues[0];
    throw new HttpError(400, `Ungültiges Projekt: ${i?.path.join('.')} ${i?.message}`);
  }
  const project: LyricProject = { ...parsed.data, slug, updatedAt: new Date().toISOString() };
  const dir = projectDir(slug);
  if (!(await exists(dir))) throw new HttpError(404, `Projekt nicht gefunden: ${slug}`);
  await writeJsonAtomic(projectFile(slug), project);
  await writeLyricFiles(project);
  const histDir = path.join(dir, '.history');
  await fs.mkdir(histDir, { recursive: true });
  const snaps = (await fs.readdir(histDir)).filter((f) => f.endsWith('.json')).sort();
  const lastTime = snaps.length ? Date.parse(snaps[snaps.length - 1]!.replace('.json', '').replace(/_/g, ':')) : 0;
  if (opts.snapshot || Date.now() - lastTime > SNAPSHOT_INTERVAL_MS) {
    const name = new Date().toISOString().replace(/:/g, '_') + '.json';
    await writeJsonAtomic(path.join(histDir, name), project);
    const all = [...snaps, name];
    for (const old of all.slice(0, Math.max(0, all.length - MAX_SNAPSHOTS))) await fs.rm(path.join(histDir, old), { force: true });
  }
  return project;
}

export async function listHistory(slug: string): Promise<{ id: string; savedAt: string }[]> {
  const histDir = path.join(projectDir(slug), '.history');
  if (!(await exists(histDir))) return [];
  return (await fs.readdir(histDir))
    .filter((f) => f.endsWith('.json'))
    .sort()
    .reverse()
    .map((f) => ({ id: f, savedAt: f.replace('.json', '').replace(/_/g, ':') }));
}

export async function restoreHistory(slug: string, id: string): Promise<LyricProject> {
  if (!/^[\w.:-]+\.json$/.test(id)) throw new HttpError(400, 'Ungültige Version');
  const raw = await readJson(path.join(projectDir(slug), '.history', id));
  const { project } = migrateAndValidate(raw);
  return saveProject(slug, project, { snapshot: true });
}

/** Keeps lyrics/ in sync: original text and the exchange formats. */
async function writeLyricFiles(p: LyricProject) {
  const dir = path.join(projectDir(p.slug), 'lyrics');
  const meta = { title: p.title, artist: p.artist, ...(p.album ? { album: p.album } : {}) };
  await writeFileAtomic(path.join(dir, 'original.txt'), p.lyricsText);
  await writeFileAtomic(path.join(dir, 'aligned.json'), exportLyrics('json', p.lyrics, p.sections, meta));
  if (p.lyrics.some((l) => l.endMs > l.startMs)) {
    await writeFileAtomic(path.join(dir, 'lyrics.srt'), exportLyrics('srt', p.lyrics, p.sections, meta));
    await writeFileAtomic(path.join(dir, 'lyrics.lrc'), exportLyrics('lrc', p.lyrics, p.sections, meta));
    await writeFileAtomic(path.join(dir, 'lyrics.vtt'), exportLyrics('vtt', p.lyrics, p.sections, meta));
  }
}

export async function duplicateProject(slug: string, title?: string): Promise<LyricProject> {
  const { project } = await loadProject(slug);
  const newTitle = title?.trim() || `${project.title} (Kopie)`;
  const newSlug = await uniqueSlug(newTitle);
  const src = projectDir(slug);
  const dst = projectDir(newSlug);
  await fs.cp(src, dst, {
    recursive: true,
    filter: (f) => {
      const rel = path.relative(src, f);
      return !(rel.startsWith('cache') || rel.startsWith('exports') || rel.startsWith('.history'));
    },
  });
  for (const sub of PROJECT_SUBDIRS) await fs.mkdir(path.join(/*turbopackIgnore: true*/ dst, sub), { recursive: true });
  const copy: LyricProject = { ...project, id: createId('p'), slug: newSlug, title: newTitle, createdAt: new Date().toISOString() };
  return saveProject(newSlug, copy, { snapshot: true });
}

export async function renameProject(slug: string, title: string): Promise<LyricProject> {
  const { project } = await loadProject(slug);
  const t = title.trim();
  if (!t) throw new HttpError(400, 'Titel darf nicht leer sein.');
  let target = slug;
  const wanted = slugify(t);
  if (wanted !== slug) {
    target = await uniqueSlug(t);
    await fs.rename(projectDir(slug), projectDir(target));
  }
  return saveProject(target, { ...project, title: t, slug: target });
}

/** Moves the project into a .trash folder (non-destructive). */
export async function trashProject(slug: string): Promise<void> {
  const trash = path.join(projectsDir(), '.trash');
  await fs.mkdir(trash, { recursive: true });
  await fs.rename(projectDir(slug), path.join(trash, `${assertSlug(slug)}-${Date.now()}`));
}

/** Packs the project (without cache) into exports/<slug>.tar.gz. */
export async function exportArchive(slug: string): Promise<string> {
  const dir = projectDir(slug);
  const out = path.join(dir, 'exports', `${slug}-project.tar.gz`);
  await fs.mkdir(path.dirname(out), { recursive: true });
  await run('tar', ['-czf', out, '--exclude', './cache', '--exclude', './exports', '-C', dir, '.']);
  return out;
}

export async function cleanCache(slug: string): Promise<{ freedBytes: number }> {
  const dir = path.join(projectDir(slug), 'cache');
  const freed = await dirSize(dir);
  await fs.rm(dir, { recursive: true, force: true });
  await fs.mkdir(dir, { recursive: true });
  return { freedBytes: freed };
}

export async function projectFiles(slug: string): Promise<Set<string>> {
  return new Set(await listFiles(projectDir(slug)));
}

// ---------- presets & settings ----------

export const PresetSchema = z.object({ id: z.string(), name: z.string().min(1), createdAt: z.string(), template: TemplateConfigSchema });
export type Preset = z.infer<typeof PresetSchema>;

export async function listPresets(): Promise<Preset[]> {
  await fs.mkdir(presetsDir(), { recursive: true });
  const out: Preset[] = [];
  for (const f of await fs.readdir(presetsDir())) {
    if (!f.endsWith('.json')) continue;
    const r = PresetSchema.safeParse(await readJson(path.join(presetsDir(), f)).catch(() => null));
    if (r.success) out.push(r.data);
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

export async function savePreset(name: string, template: TemplateConfig, id?: string): Promise<Preset> {
  const preset: Preset = { id: id && /^[\w-]+$/.test(id) ? id : createId('preset'), name, createdAt: new Date().toISOString(), template: TemplateConfigSchema.parse(template) };
  await writeJsonAtomic(path.join(presetsDir(), `${preset.id}.json`), preset);
  return preset;
}

export async function deletePreset(id: string): Promise<void> {
  if (!/^[\w-]+$/.test(id)) throw new HttpError(400, 'Ungültige Preset-ID');
  await fs.rm(path.join(presetsDir(), `${id}.json`), { force: true });
}

export const SettingsSchema = z.object({
  lastTemplate: TemplateConfigSchema.optional(),
  defaultPresetId: z.string().optional(),
  maxParallelRenders: z.number().int().min(1).max(8).default(1),
  maxParallelAnalyses: z.number().int().min(1).max(8).default(2),
  renderConcurrency: z.number().int().min(1).max(64).optional(),
  transcriptionProvider: z.enum(['auto', 'mlx-whisper', 'whisper-cpp', 'none']).default('auto'),
  whisperModel: z.string().default('large-v3-turbo'),
  useVocalSeparation: z.boolean().default(false),
});
export type Settings = z.infer<typeof SettingsSchema>;

export async function readSettings(): Promise<Settings> {
  const raw = await readJson(settingsPath()).catch(() => ({}));
  const r = SettingsSchema.safeParse(raw);
  return r.success ? r.data : SettingsSchema.parse({});
}

export async function writeSettings(patch: Partial<Settings>): Promise<Settings> {
  const next = SettingsSchema.parse({ ...(await readSettings()), ...patch });
  await fs.mkdir(dataDir(), { recursive: true });
  await writeJsonAtomic(settingsPath(), next);
  return next;
}
