import type { BackgroundAsset, LyricProject, VideoProps } from '@bee/core';
import { projectFonts } from './imports';

/**
 * Builds composition props with URLs for a host. `fileUrl` maps a project-relative path to a URL
 * the browser (player or headless renderer) can load.
 */
export async function buildVideoProps(
  project: LyricProject,
  fileUrl: (relPath: string) => string,
  extra: Partial<Pick<VideoProps, 'showSafeArea' | 'output' | 'highQuality'>> = {},
): Promise<VideoProps> {
  const assetUrls: Record<string, string> = {};
  for (const bg of project.backgrounds) if (bg.kind === 'image' || bg.kind === 'video') assetUrls[bg.id] = fileUrl(bg.path);
  const firstImage = project.backgrounds.find((b): b is Extract<BackgroundAsset, { kind: 'image' }> => b.kind === 'image');
  const cover = project.audio?.coverPath ?? firstImage?.path;
  if (cover) assetUrls.cover = fileUrl(cover);
  const fontUrls: Record<string, string> = {};
  for (const f of await projectFonts(project.slug)) fontUrls[f.family] = fileUrl(f.path);
  return {
    project,
    audioSrc: project.audio ? fileUrl(project.audio.path) : null,
    assetUrls,
    fontUrls,
    showSafeArea: extra.showSafeArea ?? false,
    ...(extra.output ? { output: extra.output } : {}),
    ...(extra.highQuality !== undefined ? { highQuality: extra.highQuality } : {}),
  };
}
