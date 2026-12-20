import path from 'node:path';
import { detectActivity, loadProject, measureLoudness, projectDir, saveProject, writeJsonAtomic, writeWaveform } from '@bee/server';
import type { JobContext } from '../context';
import { runPythonAnalysis, pythonAvailable } from '../python';

/** Waveform, loudness, rough activity regions and (if Python is set up) BPM and beats. */
export async function runAnalyzeAudio(ctx: JobContext): Promise<Record<string, unknown>> {
  const slug = ctx.job.projectSlug!;
  const { project } = await loadProject(slug);
  if (!project.audio) throw new Error('Keine Audiodatei im Projekt');
  const dir = projectDir(slug);
  const audio = path.join(dir, project.audio.path);
  ctx.progress(0.1, 'Waveform');
  const wf = await writeWaveform(audio, path.join(dir, 'analysis', 'waveform.json'), ctx.signal);
  const activity = detectActivity(wf.loudness);
  await writeJsonAtomic(path.join(dir, 'analysis', 'activity.json'), { source: 'mix', regions: activity });
  ctx.log(`Waveform: ${wf.peaks.length / 2} Peaks, ${activity.length} aktive Bereiche`);
  ctx.progress(0.3, 'Lautheit (EBU R128)');
  const loudness = await measureLoudness(audio, ctx.signal).catch((e: Error) => {
    ctx.log(`Lautheitsmessung übersprungen: ${e.message}`);
    return null;
  });
  if (loudness) ctx.log(`Lautheit: ${loudness.integratedLufs} LUFS, True Peak ${loudness.truePeakDbtp ?? '?'} dBTP`);
  let bpm: number | undefined;
  if (await pythonAvailable()) {
    ctx.progress(0.5, 'Tempo und Beats');
    try {
      const r = (await runPythonAnalysis(['beats', '--audio', audio, '--out', path.join(dir, 'analysis', 'beats.json')], ctx)) as { bpm?: number };
      bpm = r.bpm;
    } catch (e) {
      ctx.log(`BPM-Erkennung übersprungen: ${(e as Error).message}`);
    }
  } else ctx.log('Python-Analyse nicht installiert: BPM/Beats übersprungen');
  const fresh = (await loadProject(slug)).project;
  fresh.analysis = { ...fresh.analysis, waveform: 'analysis/waveform.json', ...(loudness ? { loudness } : {}), ...(bpm ? { bpm, beatsPath: 'analysis/beats.json' } : {}) };
  await saveProject(slug, fresh);
  ctx.progress(1, 'Fertig');
  return { peaks: wf.peaks.length / 2, regions: activity.length, ...(loudness ? { loudness } : {}), ...(bpm ? { bpm } : {}) };
}
