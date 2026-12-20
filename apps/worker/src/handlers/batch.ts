import fs from 'node:fs/promises';
import path from 'node:path';
import { hasBlockingIssues, runPreflight, templateConfig } from '@bee/core';
import {
  classifyUpload,
  createProject,
  exists,
  freeBytes,
  importIntoProject,
  inputDir,
  listPresets,
  loadProject,
  projectDir,
  projectFiles,
  projectFonts,
  readSettings,
  saveProject,
  writeFileAtomic,
  type Job,
} from '@bee/server';
import { BUNDLED_FAMILIES } from '@bee/compositions/fonts-list';
import type { JobContext } from '../context';
import { runAnalyzeAudio } from './analyze';
import { runRender } from './render';
import { runTranscribe } from './transcribe';

const MARKER = '.bee-imported';

type BatchParams = { inputDir?: string; presetId?: string; previewRender?: boolean; separate?: boolean };

/** Runs a handler inline with its own job record, forwarding progress into a slice of the parent. */
async function sub(ctx: JobContext, job: Partial<Job>, range: [number, number], fn: (c: JobContext) => Promise<Record<string, unknown>>) {
  const child: Job = { id: `${ctx.job.id}-sub`, type: 'render', label: '', params: {}, status: 'running', progress: 0, log: [], createdAt: new Date().toISOString(), ...job };
  return fn({
    ...ctx,
    job: child,
    log: (l) => ctx.log(`  ${l}`),
    progress: (p, m) => ctx.progress(range[0] + (range[1] - range[0]) * p, m),
  });
}

/**
 * Batch mode: every sub folder of input/ with an audio file becomes a project:
 * import -> analysis -> sync (align if lyrics exist, otherwise transcribe) -> preset -> preview -> QC.
 * Nothing is published; final renders stay a manual decision.
 */
export async function runBatch(ctx: JobContext): Promise<Record<string, unknown>> {
  const params = ctx.job.params as BatchParams;
  const root = params.inputDir ? path.resolve(params.inputDir) : inputDir();
  await fs.mkdir(root, { recursive: true });
  const folders = (await fs.readdir(root, { withFileTypes: true })).filter((d) => d.isDirectory() && !d.name.startsWith('.'));
  const todo: string[] = [];
  for (const f of folders) if (!(await exists(path.join(root, f.name, MARKER)))) todo.push(f.name);
  ctx.log(`${todo.length} neue Song-Ordner in ${root}`);
  const settings = await readSettings();
  const preset = params.presetId ? (await listPresets()).find((p) => p.id === params.presetId) : undefined;
  const template = preset?.template ?? settings.lastTemplate ?? templateConfig('cinematic-soul');
  const results: { folder: string; slug?: string; status: string; issues?: number; error?: string }[] = [];

  for (let i = 0; i < todo.length; i++) {
    if (ctx.signal.aborted) throw new Error('Abgebrochen');
    const folder = todo[i]!;
    const span = 1 / Math.max(1, todo.length);
    const slice = (a: number, b: number): [number, number] => [i * span + a * span, i * span + b * span];
    ctx.progress(i * span, `${folder}: Import`);
    try {
      const files = await fs.readdir(path.join(root, folder));
      const audio = files.find((f) => classifyUpload(f) === 'audio');
      if (!audio) {
        results.push({ folder, status: 'skipped', error: 'keine Audiodatei' });
        continue;
      }
      const image = files.find((f) => classifyUpload(f) === 'image');
      const lyrics = files.find((f) => /^lyrics\.(txt|lrc|srt|vtt|json)$/i.test(f)) ?? files.find((f) => /\.(txt|lrc)$/i.test(f));
      const project = await createProject({ title: folder.replace(/^\d+[-_ ]*/, '').replace(/[-_]+/g, ' '), template });
      const slug = project.slug;
      await importIntoProject(slug, path.join(root, folder, audio), audio);
      if (image) await importIntoProject(slug, path.join(root, folder, image), image);
      if (lyrics) await importIntoProject(slug, path.join(root, folder, lyrics), lyrics);
      await sub(ctx, { projectSlug: slug, type: 'analyze-audio' }, slice(0.05, 0.2), runAnalyzeAudio);
      const hasLyrics = !!lyrics;
      try {
        await sub(ctx, { projectSlug: slug, type: 'transcribe', params: { mode: hasLyrics ? 'align' : 'transcribe', separate: params.separate ?? settings.useVocalSeparation } }, slice(0.2, 0.7), runTranscribe);
      } catch (e) {
        ctx.log(`${folder}: automatische Synchronisation fehlgeschlagen (${(e as Error).message}); bitte manuell per Tap-Sync`);
        const p = (await loadProject(slug)).project;
        p.flags = { needsReview: true };
        await saveProject(slug, p);
      }
      if (params.previewRender !== false) {
        try {
          await sub(ctx, { projectSlug: slug, type: 'render', params: { preview: true } }, slice(0.7, 0.95), runRender);
        } catch (e) {
          ctx.log(`${folder}: Vorschau nicht erstellt (${(e as Error).message})`);
        }
      }
      // Quality check
      const p = (await loadProject(slug)).project;
      const fonts = new Set([...BUNDLED_FAMILIES, ...(await projectFonts(slug)).map((f) => f.family)]);
      const issues = runPreflight(p, { existingFiles: await projectFiles(slug), availableFonts: fonts, freeBytes: await freeBytes(projectDir(slug)) }, p.exports.filter((e) => e.enabled));
      const needsReview = p.flags.needsReview || hasBlockingIssues(issues) || issues.some((x) => x.code === 'needs-review');
      p.flags = { needsReview };
      await saveProject(slug, p);
      await writeFileAtomic(path.join(root, folder, MARKER), JSON.stringify({ slug, importedAt: new Date().toISOString() }));
      results.push({ folder, slug, status: needsReview ? 'needs-review' : 'ok', issues: issues.length });
      ctx.log(`${folder}: ${needsReview ? 'zur Prüfung markiert' : 'ok'} (${issues.length} Hinweise)`);
    } catch (e) {
      results.push({ folder, status: 'failed', error: (e as Error).message });
      ctx.log(`${folder}: Fehler ${(e as Error).message}`);
    }
  }
  ctx.progress(1, 'Fertig');
  const ok = results.filter((r) => r.status === 'ok').length;
  const review = results.filter((r) => r.status === 'needs-review').length;
  const failed = results.filter((r) => r.status === 'failed').length;
  const summary = results.length ? `${results.length} Songs: ${ok} bereit, ${review} zu prüfen, ${failed} fehlgeschlagen` : 'Keine neuen Song-Ordner gefunden';
  return { processed: results.length, summary, results };
}
