import fs from 'node:fs/promises';
import path from 'node:path';
import { makeCancelSignal, renderMedia, renderStill, selectComposition } from '@remotion/renderer';
import type { ExportProfile } from '@bee/core';
import { EXPORT_PRESETS, exportFileName, frameToMs, hasBlockingIssues, msToFrame, runPreflight, safeFileName, uniqueName, youtubeDescription, youtubeSubtitles } from '@bee/core';
import { buildVideoProps, ffmpegPath, freeBytes, writeFileAtomic, loadProject, projectDir, projectFiles, projectFonts, readSettings, run } from '@bee/server';
import { BUNDLED_FAMILIES } from '@bee/compositions/fonts-list';
import type { JobContext } from '../context';
import { startFileServer } from '../file-server';
import { browserExecutable, defaultConcurrency, getServeUrl, hardwareFor } from '../remotion';

type RenderParams = {
  profileId?: string;
  profile?: ExportProfile;
  range?: { startMs: number; endMs: number };
  /** Preview: half resolution, lower bitrate, saved to cache/previews. */
  preview?: boolean;
};

export async function runRender(ctx: JobContext): Promise<Record<string, unknown>> {
  const params = ctx.job.params as RenderParams;
  const slug = ctx.job.projectSlug!;
  const { project } = await loadProject(slug);
  const base = params.profile ?? project.exports.find((p) => p.id === params.profileId) ?? EXPORT_PRESETS[0]!;
  const profile: ExportProfile = params.preview
    ? { ...base, width: Math.round(base.width / 4) * 2, height: Math.round(base.height / 4) * 2, videoBitrate: '4M', codec: 'h264' }
    : base;
  const dir = projectDir(slug);

  // Preflight: technical errors block the render, warnings are logged.
  const fonts = new Set([...BUNDLED_FAMILIES, ...(await projectFonts(slug)).map((f) => f.family)]);
  const issues = runPreflight(project, { existingFiles: await projectFiles(slug), availableFonts: fonts, freeBytes: await freeBytes(dir) }, [profile]);
  for (const i of issues) ctx.log(`[${i.level}] ${i.message}`);
  if (hasBlockingIssues(issues)) throw new Error(`Preflight: ${issues.filter((i) => i.level === 'error').map((i) => i.message).join('; ')}`);

  ctx.progress(0.01, 'Bundle wird vorbereitet');
  const serveUrl = await getServeUrl(ctx.log);
  const server = await startFileServer(dir);
  const settings = await readSettings();
  try {
    const inputProps = await buildVideoProps(project, (rel) => `${server.url}/${rel.split('/').map(encodeURIComponent).join('/')}`, {
      output: { width: profile.width, height: profile.height, fps: profile.fps },
    });
    const browser = browserExecutable();
    const composition = await selectComposition({ serveUrl, id: 'LyricVideo', inputProps, ...(browser ? { browserExecutable: browser } : {}) });
    const total = composition.durationInFrames;
    const frameRange: [number, number] | null = params.range
      ? [Math.max(0, msToFrame(params.range.startMs, profile.fps)), Math.min(total - 1, msToFrame(params.range.endMs, profile.fps) - 1)]
      : null;
    const tmpDir = path.join(dir, 'cache', 'render');
    await fs.mkdir(tmpDir, { recursive: true });
    const isProRes = profile.codec === 'prores';
    const videoOnly = path.join(tmpDir, `${ctx.job.id}.video.${isProRes ? 'mov' : 'mp4'}`);
    const { cancelSignal, cancel } = makeCancelSignal();
    ctx.signal.addEventListener('abort', () => cancel(), { once: true });
    const hardwareAcceleration = hardwareFor(profile.hardwareAcceleration);
    ctx.log(`Rendering ${profile.width}x${profile.height} ${profile.codec}, ${frameRange ? frameRange[1] - frameRange[0] + 1 : total} frames, hardware=${hardwareAcceleration}`);
    ctx.progress(0.02, 'Frames werden gerendert');
    await renderMedia({
      serveUrl,
      composition,
      inputProps,
      codec: profile.codec,
      outputLocation: videoOnly,
      muted: true,
      ...(isProRes ? { proResProfile: 'hq' as const } : { videoBitrate: profile.videoBitrate }),
      hardwareAcceleration,
      concurrency: settings.renderConcurrency ?? defaultConcurrency(),
      frameRange,
      cancelSignal,
      overwrite: true,
      ...(browser ? { browserExecutable: browser } : {}),
      onProgress: ({ progress }) => ctx.progress(0.02 + progress * 0.93, `Rendering ${(progress * 100).toFixed(0)} %`),
    });

    // Mux the untouched original audio. One conversion at most; AAC sources are copied as-is.
    ctx.progress(0.96, 'Audio wird hinzugefügt');
    const startMs = frameRange ? frameToMs(frameRange[0], profile.fps) : 0;
    const durMs = frameRange ? frameToMs(frameRange[1] - frameRange[0] + 1, profile.fps) : frameToMs(total, profile.fps);
    const exportsDir = params.preview ? path.join(dir, 'cache', 'previews') : path.join(dir, 'exports');
    await fs.mkdir(exportsDir, { recursive: true });
    const existing = new Set(await fs.readdir(exportsDir));
    const fileName = params.preview ? `preview-${profile.id}.mp4` : uniqueName(exportFileName(project, profile, params.range), (n) => existing.has(n));
    const out = path.join(exportsDir, fileName);
    if (project.audio) {
      const audioIn = path.join(dir, project.audio.path);
      const canCopy = !isProRes && project.audio.codec === 'aac' && !frameRange;
      const audioArgs = isProRes ? ['-c:a', 'pcm_s24le'] : canCopy ? ['-c:a', 'copy'] : ['-c:a', 'aac', '-b:a', profile.audioBitrate, '-ar', '48000'];
      await run(
        ffmpegPath(),
        [
          '-v', 'error', '-y',
          '-i', videoOnly,
          ...(startMs ? ['-ss', (startMs / 1000).toFixed(3)] : []),
          '-t', (durMs / 1000).toFixed(3),
          '-i', audioIn,
          '-map', '0:v:0', '-map', '1:a:0',
          '-c:v', 'copy', ...audioArgs,
          ...(isProRes ? [] : ['-movflags', '+faststart']),
          out,
        ],
        { signal: ctx.signal },
      );
      ctx.log(canCopy ? 'Audio: AAC-Stream unverändert übernommen' : `Audio: einmalig kodiert (${isProRes ? 'PCM 24 bit' : `AAC ${profile.audioBitrate}, 48 kHz`})`);
    } else {
      await fs.rename(videoOnly, out);
    }
    await fs.rm(videoOnly, { force: true });
    const stat = await fs.stat(out);
    // Upload companions for a full-length video: subtitles matching the video and a description with chapters.
    if (!params.preview && !frameRange) {
      const base = out.replace(/\.(mp4|mov)$/i, '');
      await writeFileAtomic(`${base}.srt`, youtubeSubtitles(project));
      await writeFileAtomic(`${base} - YouTube.txt`, youtubeDescription(project));
      ctx.log('YouTube-Untertitel (.srt) und Beschreibung mit Kapiteln gespeichert');
    }
    ctx.progress(1, 'Fertig');
    return { file: path.relative(dir, out), sizeBytes: stat.size, profile: profile.id, preview: !!params.preview };
  } finally {
    await server.close();
  }
}

export async function runThumbnail(ctx: JobContext): Promise<Record<string, unknown>> {
  const slug = ctx.job.projectSlug!;
  const atMs = Number(ctx.job.params.atMs ?? 0);
  const { project } = await loadProject(slug);
  const youtube = ctx.job.params.mode === 'youtube';
  const base = project.exports.find((p) => p.id === ctx.job.params.profileId) ?? EXPORT_PRESETS[0]!;
  // YouTube thumbnails are 1280x720 (16:9) regardless of the video profile.
  const profile = youtube ? { ...base, width: 1280, height: 720 } : base;
  const dir = projectDir(slug);
  const serveUrl = await getServeUrl(ctx.log);
  const server = await startFileServer(dir);
  try {
    const inputProps = await buildVideoProps(project, (rel) => `${server.url}/${rel.split('/').map(encodeURIComponent).join('/')}`, {
      output: { width: profile.width, height: profile.height, fps: profile.fps },
    });
    if (youtube) {
      inputProps.thumbnail = {
        title: String(ctx.job.params.title ?? project.title),
        subtitle: String(ctx.job.params.subtitle ?? project.artist),
      };
      inputProps.audioSrc = null;
    }
    const browser = browserExecutable();
    const composition = await selectComposition({ serveUrl, id: 'LyricVideo', inputProps, ...(browser ? { browserExecutable: browser } : {}) });
    const frame = Math.min(composition.durationInFrames - 1, msToFrame(atMs, profile.fps));
    const outDir = path.join(dir, 'exports', 'thumbnails');
    await fs.mkdir(outDir, { recursive: true });
    const out = youtube
      ? path.join(outDir, `${safeFileName(`${project.artist} - ${project.title}`)} - YouTube Thumbnail.jpg`)
      : path.join(outDir, `${project.slug}-${profile.id}-${Math.round(atMs)}ms.jpg`);
    await renderStill({ serveUrl, composition, inputProps, frame, output: out, imageFormat: 'jpeg', jpegQuality: 92, overwrite: true, ...(browser ? { browserExecutable: browser } : {}) });
    ctx.progress(1, 'Fertig');
    return { file: path.relative(dir, out) };
  } finally {
    await server.close();
  }
}
