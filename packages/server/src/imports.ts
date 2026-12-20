import fs from 'node:fs/promises';
import path from 'node:path';
import type { BackgroundAsset, LyricProject } from '@bee/core';
import { createId, importLyrics, linesToPlainText, safeFileName } from '@bee/core';
import { enqueueJob } from './jobs';
import { analyzeAudioFile, classifyUpload, probeImage, saveCover } from './media';
import { HttpError, projectDir } from './paths';
import { loadProject, saveProject } from './projects';

async function placeFile(slug: string, sub: string, srcFile: string, originalName: string): Promise<string> {
  const dir = path.join(projectDir(slug), sub);
  await fs.mkdir(dir, { recursive: true });
  const ext = path.extname(originalName).toLowerCase();
  const stem = safeFileName(path.basename(originalName, path.extname(originalName))).replace(/\s+/g, '-').slice(0, 80) || 'file';
  let name = `${stem}${ext}`;
  let n = 2;
  while (await fs.access(path.join(dir, name)).then(() => true, () => false)) name = `${stem}-${n++}${ext}`;
  await fs.copyFile(srcFile, path.join(dir, name));
  return path.posix.join(sub, name);
}

/** Placeholder titles that the audio's own title tag may replace (incl. a title derived from the file name). */
const fileTitle = (name: string) => name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim();
const isDefaultTitle = (t: string, originalName?: string) => !t || t === 'Untitled' || t === 'Neues Projekt' || (!!originalName && t === fileTitle(originalName));

/**
 * Imports any supported file into a project. The original upload is copied unchanged;
 * analysis works on derived copies.
 */
export async function importIntoProject(slug: string, srcFile: string, originalName: string): Promise<{ project: LyricProject; kind: string; warnings: string[] }> {
  const kind = classifyUpload(originalName);
  if (!kind) throw new HttpError(400, `Dateityp nicht unterstützt: ${originalName}`);
  const { project } = await loadProject(slug);
  const warnings: string[] = [];
  const dir = projectDir(slug);

  if (kind === 'audio') {
    const info = await analyzeAudioFile(srcFile);
    const rel = await placeFile(slug, 'assets/audio', srcFile, originalName);
    let coverPath: string | undefined;
    if (info.cover) coverPath = path.relative(dir, await saveCover(info.cover, path.join(dir, 'assets/images')));
    const { cover: _c, ...rest } = info;
    project.audio = { ...rest, path: rel, originalName, ...(coverPath ? { coverPath } : {}) };
    project.durationMs = info.durationMs;
    if (info.tags.title && isDefaultTitle(project.title, originalName)) project.title = info.tags.title;
    if (info.tags.artist && (project.artist === 'Bee Tween' || !project.artist)) project.artist = info.tags.artist;
    if (info.tags.album) project.album = info.tags.album;
    if (coverPath && !project.backgrounds.length) project.backgrounds.push({ id: createId('bg'), kind: 'image', path: coverPath });
    project.analysis = { ...project.analysis };
    await saveProject(slug, project);
    await enqueueJob({ type: 'analyze-audio', projectSlug: slug, label: `Audioanalyse: ${project.title}` });
  } else if (kind === 'image') {
    const rel = await placeFile(slug, 'assets/images', srcFile, originalName);
    const dims = await probeImage(path.join(dir, rel));
    const bg: BackgroundAsset = { id: createId('bg'), kind: 'image', path: rel, width: dims.width, height: dims.height };
    // A newly imported image replaces an auto-added embedded cover as the main background.
    const auto = project.backgrounds.findIndex((b) => b.kind === 'image' && b.path.includes('embedded-cover'));
    if (auto >= 0 && project.backgrounds.length === 1) project.backgrounds.splice(auto, 1);
    project.backgrounds.unshift(bg);
    await saveProject(slug, project);
  } else if (kind === 'video') {
    const rel = await placeFile(slug, 'assets/video', srcFile, originalName);
    project.backgrounds.unshift({ id: createId('bg'), kind: 'video', path: rel, loop: true });
    await saveProject(slug, project);
  } else if (kind === 'font') {
    await placeFile(slug, 'assets/fonts', srcFile, originalName);
  } else {
    const content = await fs.readFile(srcFile, 'utf8');
    const r = importLyrics(originalName, content, { durationMs: project.durationMs || undefined });
    warnings.push(...r.warnings);
    project.lyrics = r.lines;
    project.sections = r.sections;
    project.lyricsText = r.format === 'txt' ? content : linesToPlainText(r.lines, r.sections);
    await saveProject(slug, project);
  }
  const { project: fresh } = await loadProject(slug);
  return { project: fresh, kind, warnings };
}

/** Custom fonts in assets/fonts: family name = file stem. */
export async function projectFonts(slug: string): Promise<{ family: string; path: string }[]> {
  const dir = path.join(projectDir(slug), 'assets/fonts');
  try {
    return (await fs.readdir(dir))
      .filter((f) => /\.(ttf|otf|woff2?)$/i.test(f))
      .map((f) => ({ family: path.basename(f, path.extname(f)).replace(/[-_]+/g, ' '), path: path.posix.join('assets/fonts', f) }));
  } catch {
    return [];
  }
}
