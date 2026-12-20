import { TEMPLATE_INFO } from './defaults';
import { buildCues } from './cues';
import type { ExportProfile, LyricProject } from './schema';
import { ExportProfileSchema } from './schema';
import { isTimed } from './timing';

export type IssueLevel = 'error' | 'warning';

export type PreflightIssue = {
  level: IssueLevel;
  code:
    | 'missing-audio'
    | 'missing-file'
    | 'missing-font'
    | 'no-lyrics'
    | 'untimed-line'
    | 'invalid-time'
    | 'overlap'
    | 'outside-duration'
    | 'short-display'
    | 'reading-speed'
    | 'unreviewed'
    | 'needs-review'
    | 'text-overflow'
    | 'text-shrunk'
    | 'word-timing-required'
    | 'invalid-export'
    | 'disk-space'
    | 'duration-mismatch'
    | 'intro-overlap'
    | 'outro-overlap'
    | 'loudness';
  message: string;
  lineId?: string;
};

export type PreflightEnvironment = {
  /** Relative paths that exist on disk. */
  existingFiles: ReadonlySet<string>;
  /** Font families available locally. */
  availableFonts: ReadonlySet<string>;
  /** Free bytes in the export folder (if known). */
  freeBytes?: number;
  /** Layout measurement per line id: overflow = cannot fit even at min size; shrunk = needed smaller font. */
  layout?: ReadonlyMap<string, { overflow: boolean; shrunk: boolean }>;
  /** Actual audio duration from ffprobe (ms), to compare with the project duration. */
  probedAudioMs?: number;
};

/** Rough bitrate based size estimate in bytes. */
export function estimateExportBytes(profile: ExportProfile, durationMs: number): number {
  const v = parseFloat(profile.videoBitrate) * (/m$/i.test(profile.videoBitrate) ? 1e6 : 1e3);
  const a = parseFloat(profile.audioBitrate) * 1e3;
  return Math.ceil(((v + a) / 8) * (durationMs / 1000) * 1.05);
}

export function runPreflight(project: LyricProject, env: PreflightEnvironment, profiles: ExportProfile[]): PreflightIssue[] {
  const issues: PreflightIssue[] = [];
  const add = (level: IssueLevel, code: PreflightIssue['code'], message: string, lineId?: string) =>
    issues.push({ level, code, message, ...(lineId ? { lineId } : {}) });

  // Media
  if (!project.audio) add('error', 'missing-audio', 'Keine Audiodatei importiert.');
  else if (!env.existingFiles.has(project.audio.path)) add('error', 'missing-file', `Audiodatei fehlt: ${project.audio.path}`);
  for (const bg of project.backgrounds) {
    if ((bg.kind === 'image' || bg.kind === 'video') && !env.existingFiles.has(bg.path))
      add('error', 'missing-file', `Hintergrund fehlt: ${bg.path}`);
  }

  // Loudness (information only: the original audio is never normalised)
  const loud = project.analysis?.loudness;
  if (loud) {
    const r = youtubeLoudness(loud.integratedLufs);
    if (r.reductionDb >= 1)
      add('warning', 'loudness', `Der Song misst ${loud.integratedLufs.toFixed(1)} LUFS. YouTube spielt ihn etwa ${r.reductionDb.toFixed(1)} dB leiser ab (Referenz −14 LUFS). Das Video übernimmt das Original unverändert.`);
    if (loud.truePeakDbtp !== undefined && loud.truePeakDbtp > -1)
      add('warning', 'loudness', `True Peak ${loud.truePeakDbtp.toFixed(1)} dBTP: über −1 dBTP kann es bei der AAC-Kodierung zu Verzerrungen kommen.`);
  }

  // Fonts
  const families = new Set<string>([project.template.text.fontFamily]);
  for (const l of project.lyrics) if (l.styleOverride?.fontFamily) families.add(l.styleOverride.fontFamily);
  for (const s of project.sections) if (s.styleOverride?.fontFamily) families.add(s.styleOverride.fontFamily);
  for (const f of families) if (!env.availableFonts.has(f)) add('error', 'missing-font', `Schrift nicht lokal verfügbar: ${f}`);

  // Duration
  if (env.probedAudioMs !== undefined && Math.abs(env.probedAudioMs - project.durationMs) > 100) {
    add('error', 'duration-mismatch', `Projektdauer (${project.durationMs} ms) weicht von der Audiodatei (${env.probedAudioMs} ms) ab.`);
  }

  // Lyrics timing
  const visible = project.lyrics.filter((l) => !l.hidden);
  if (!visible.length) add('warning', 'no-lyrics', 'Keine Lyrics vorhanden. Das Video enthält nur Hintergrund und Audio.');
  const timed = visible.filter(isTimed).sort((a, b) => a.startMs - b.startMs);
  for (const l of visible) {
    if (!isTimed(l)) add('error', 'untimed-line', `Zeile ohne Zeitstempel: "${l.text}"`, l.id);
    if (l.startMs < 0 || l.endMs < l.startMs) add('error', 'invalid-time', `Ungültige Zeit in "${l.text}"`, l.id);
    if (project.durationMs && l.endMs + project.timing.globalOffsetMs > project.durationMs)
      add('warning', 'outside-duration', `Zeile endet nach dem Song: "${l.text}"`, l.id);
    if (l.status === 'needs-review') add('warning', 'needs-review', `Unsichere Synchronisation: "${l.text}"`, l.id);
    for (const w of l.words) {
      if (w.endMs < w.startMs) add('error', 'invalid-time', `Ungültige Wortzeit "${w.text}" in "${l.text}"`, l.id);
    }
  }
  for (let i = 1; i < timed.length; i++) {
    const a = timed[i - 1]!;
    const b = timed[i]!;
    if (b.startMs < a.endMs - 50) add('warning', 'overlap', `Zeilen überlappen: "${a.text}" / "${b.text}"`, b.id);
  }
  const unreviewedTranscribed = visible.filter((l) => l.source === 'transcription' && l.status !== 'reviewed');
  if (unreviewedTranscribed.length)
    add('warning', 'unreviewed', `${unreviewedTranscribed.length} transkribierte Zeilen sind noch nicht geprüft.`);

  // Display duration and reading speed (based on the cues that will actually be shown)
  const cues = buildCues(project.lyrics, {
    leadInMs: project.timing.leadInMs,
    globalOffsetMs: project.timing.globalOffsetMs,
    fadeOutMs: project.template.text.fadeOutMs,
    durationMs: project.durationMs || Number.MAX_SAFE_INTEGER,
    layout: project.template.layout,
  });
  for (const c of cues) {
    const dur = c.hideMs - c.showMs;
    if (dur < 700) add('warning', 'short-display', `Nur ${dur} ms sichtbar: "${c.line.text}"`, c.lineId);
    const cps = c.line.text.length / Math.max(0.1, dur / 1000);
    if (cps > project.template.layout.maxCharsPerSecond)
      add('warning', 'reading-speed', `Lesegeschwindigkeit ${cps.toFixed(0)} Zeichen/s: "${c.line.text}"`, c.lineId);
  }

  // Layout
  if (env.layout) {
    for (const l of visible) {
      const m = env.layout.get(l.id);
      if (m?.overflow) add('error', 'text-overflow', `Text passt nicht in die Safe Area: "${l.text}"`, l.id);
      else if (m?.shrunk) add('warning', 'text-shrunk', `Schrift wurde verkleinert: "${l.text}"`, l.id);
    }
  }

  // Template requirements
  if (TEMPLATE_INFO[project.template.templateId].requiresWordTiming) {
    const interpolated = visible.filter((l) => l.words.length > 1 && l.words.every((w) => w.source === 'interpolated' || w.source === 'tap'));
    if (interpolated.length)
      add('warning', 'word-timing-required', `${interpolated.length} Zeilen haben nur geschätzte Wortzeiten (Word Highlight).`);
  }

  // Intro / outro collisions
  const first = timed[0];
  const last = timed[timed.length - 1];
  const intro = project.template.intro;
  if (intro.enabled && first && first.startMs - project.timing.leadInMs < intro.durationMs)
    add('warning', 'intro-overlap', `Intro (${intro.durationMs} ms) überschneidet sich mit der ersten Zeile; es wird automatisch gekürzt.`);
  const outro = project.template.outro;
  if (outro.enabled && last && project.durationMs - last.endMs < outro.durationMs)
    add('warning', 'outro-overlap', 'Outro überschneidet sich mit der letzten Zeile; es beginnt erst danach und wird gekürzt.');

  // Export
  let needBytes = 0;
  for (const p of profiles) {
    const r = ExportProfileSchema.safeParse(p);
    if (!r.success) add('error', 'invalid-export', `Exportprofil ungültig: ${p.name}`);
    if (p.codec !== 'prores' && (p.width % 2 || p.height % 2)) add('error', 'invalid-export', `${p.name}: H.264/H.265 brauchen gerade Abmessungen.`);
    needBytes += estimateExportBytes(p, project.durationMs);
  }
  if (env.freeBytes !== undefined && env.freeBytes < needBytes * 1.5)
    add('error', 'disk-space', `Zu wenig Speicherplatz: ${(env.freeBytes / 1e9).toFixed(1)} GB frei, ca. ${((needBytes * 1.5) / 1e9).toFixed(1)} GB benötigt.`);

  return issues;
}

/** YouTube turns tracks louder than about −14 LUFS down; quieter tracks are not turned up. */
export const YOUTUBE_REFERENCE_LUFS = -14;
export function youtubeLoudness(integratedLufs: number): { reductionDb: number } {
  return { reductionDb: Math.max(0, Math.round((integratedLufs - YOUTUBE_REFERENCE_LUFS) * 10) / 10) };
}

export const hasBlockingIssues = (issues: PreflightIssue[]) => issues.some((i) => i.level === 'error');
