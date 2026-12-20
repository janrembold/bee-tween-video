import { runPreflight } from '@bee/core';
import { BUNDLED_FAMILIES } from '@bee/compositions/fonts-list';
import { ffprobe, freeBytes, loadProject, projectDir, projectFiles, projectFonts } from '@bee/server';
import path from 'node:path';
import { readBody, route, type SlugCtx } from '@/lib/route';

export const dynamic = 'force-dynamic';

/**
 * Server side checks (files, fonts, disk, durations). The client adds layout measurements
 * (text overflow), which need the browser's font engine.
 */
export const POST = route(async (req, { params }: SlugCtx) => {
  const { slug } = await params;
  const body = await readBody<{ profileIds?: string[]; layout?: Record<string, { overflow: boolean; shrunk: boolean }> }>(req);
  const { project } = await loadProject(slug);
  let probedAudioMs: number | undefined;
  if (project.audio) {
    try {
      const p = await ffprobe(path.join(projectDir(slug), project.audio.path));
      probedAudioMs = Math.round(Number(p.format.duration ?? 0) * 1000);
    } catch {
      probedAudioMs = undefined;
    }
  }
  const profiles = project.exports.filter((e) => (body.profileIds ? body.profileIds.includes(e.id) : e.enabled));
  const issues = runPreflight(
    project,
    {
      existingFiles: await projectFiles(slug),
      availableFonts: new Set([...BUNDLED_FAMILIES, ...(await projectFonts(slug)).map((f) => f.family)]),
      freeBytes: await freeBytes(projectDir(slug)),
      ...(body.layout ? { layout: new Map(Object.entries(body.layout)) } : {}),
      ...(probedAudioMs !== undefined ? { probedAudioMs } : {}),
    },
    profiles,
  );
  return { issues };
});
