import fs from 'node:fs/promises';
import path from 'node:path';
import { downloadWhisperModel, toCaptions, transcribe, type WhisperModel } from '@remotion/install-whisper-cpp';
import type { LyricLine, TranscriptWord } from '@bee/core';
import { alignLyrics, createId, linesToPlainText, normalizeWord, parsePlainLyrics } from '@bee/core';
import {
  cacheDir,
  decodeMono,
  computeWaveform,
  detectActivity,
  exists,
  loadProject,
  makeAnalysisWav,
  projectDir,
  readJson,
  readSettings,
  saveProject,
  writeJsonAtomic,
} from '@bee/server';
import type { JobContext } from '../context';
import { pythonAvailable, runPythonAnalysis } from '../python';
import { ensureWhisperCpp, WHISPER_CPP_VERSION, withWhisperLock } from '../whisper-cpp';

export type TranscribeParams = {
  /** align = mode A (user lyrics are the source of truth), transcribe = mode B. */
  mode: 'align' | 'transcribe';
  provider?: 'auto' | 'mlx-whisper' | 'whisper-cpp';
  model?: string;
  separate?: boolean;
  language?: string;
  /** Keep manual edits: lines with status "reviewed" are not touched. */
  keepReviewed?: boolean;
};

type Transcript = { provider: string; model: string; separated: boolean; language: string; words: TranscriptWord[] };

const whisperCppDir = () => path.join(cacheDir(), 'whisper.cpp');

async function transcribeWithWhisperCpp(wav: string, model: string, language: string, ctx: JobContext, range: [number, number]): Promise<TranscriptWord[]> {
  const dir = whisperCppDir();
  ctx.log('whisper.cpp wird vorbereitet');
  await ensureWhisperCpp({ dir, signal: ctx.signal, log: ctx.log });
  await downloadWhisperModel({ model: model as WhisperModel, folder: dir, printOutput: false, signal: ctx.signal });
  const out = await transcribe({
    inputPath: wav,
    whisperPath: dir,
    whisperCppVersion: WHISPER_CPP_VERSION,
    model: model as WhisperModel,
    tokenLevelTimestamps: true,
    language: language as never,
    printOutput: false,
    signal: ctx.signal,
    onProgress: (p) => ctx.progress(range[0] + (range[1] - range[0]) * p, 'Transkription (whisper.cpp)'),
  });
  const { captions } = toCaptions({ whisperCppOutput: out });
  // Captions are tokens; a leading space starts a new word.
  const words: TranscriptWord[] = [];
  for (const c of captions) {
    const text = c.text;
    if (!text.trim()) continue;
    const last = words[words.length - 1];
    if (last && !text.startsWith(' ')) {
      last.text += text;
      last.endMs = Math.max(last.endMs, c.endMs);
      last.probability = Math.min(last.probability ?? 1, c.confidence ?? 1);
    } else words.push({ text: text.trim(), startMs: c.startMs, endMs: c.endMs, probability: c.confidence ?? undefined });
  }
  return words.filter((w) => normalizeWord(w.text) && !/^\[.*\]$/.test(w.text));
}

async function pickProvider(wanted: TranscribeParams['provider']): Promise<'mlx-whisper' | 'whisper-cpp'> {
  if (wanted === 'mlx-whisper' || wanted === 'whisper-cpp') return wanted;
  // MLX only runs on Apple Silicon.
  if (process.platform === 'darwin' && process.arch === 'arm64' && (await pythonAvailable())) return 'mlx-whisper';
  return 'whisper-cpp';
}

/** Groups mode-B transcript words into lyric lines at pauses and punctuation. */
export function transcriptToLines(words: TranscriptWord[]): LyricLine[] {
  const lines: LyricLine[] = [];
  let cur: TranscriptWord[] = [];
  const flush = () => {
    if (!cur.length) return;
    const lineWords = cur.map((w) => {
      const p = w.probability ?? 0.7;
      return {
        id: createId('w'),
        text: w.text,
        startMs: Math.round(w.startMs),
        endMs: Math.round(Math.max(w.endMs, w.startMs + 1)),
        confidence: p,
        source: 'transcription' as const,
        reviewed: false,
        ...(p < 0.45 ? { issue: { kind: 'low-confidence' as const } } : {}),
      };
    });
    const conf = lineWords.reduce((s, w) => s + w.confidence, 0) / lineWords.length;
    lines.push({
      id: createId('l'),
      text: lineWords.map((w) => w.text).join(' '),
      startMs: lineWords[0]!.startMs,
      endMs: lineWords[lineWords.length - 1]!.endMs,
      words: lineWords,
      status: conf < 0.7 || lineWords.some((w) => w.issue) ? 'needs-review' : 'unreviewed',
      source: 'transcription',
      confidence: Math.round(conf * 1000) / 1000,
    });
    cur = [];
  };
  for (const w of words) {
    const prev = cur[cur.length - 1];
    if (prev && (w.startMs - prev.endMs > 650 || cur.length >= 9 || /[.!?]$/.test(prev.text))) flush();
    cur.push(w);
  }
  flush();
  return lines;
}

export async function runTranscribe(ctx: JobContext): Promise<Record<string, unknown>> {
  const params = { mode: ctx.job.type === 'transcribe' ? 'transcribe' : 'align', ...(ctx.job.params as Partial<TranscribeParams>) } as TranscribeParams;
  const slug = ctx.job.projectSlug!;
  const settings = await readSettings();
  const { project } = await loadProject(slug);
  if (!project.audio) throw new Error('Keine Audiodatei im Projekt');
  const dir = projectDir(slug);
  const sha = project.audio.sha256.slice(0, 16);
  const language = params.language ?? 'en';
  const separate = params.separate ?? settings.useVocalSeparation;
  const wantedProvider = params.provider ?? (settings.transcriptionProvider === 'none' ? 'auto' : settings.transcriptionProvider);
  const provider = await pickProvider(wantedProvider);
  const model = params.model ?? settings.whisperModel;

  // 1. Working copy (the original is never touched).
  ctx.progress(0.02, 'Arbeitskopie');
  const audio = path.join(dir, project.audio.path);
  let analysisSource = audio;

  // 2. Optional vocal separation (analysis only).
  let activity: { startMs: number; endMs: number }[] | undefined;
  if (separate) {
    if (!(await pythonAvailable())) throw new Error('Gesangstrennung braucht die Python-Analyse (pnpm setup:python).');
    const stemDir = path.join(cacheDir(), 'stems', sha);
    const vocals = path.join(stemDir, 'vocals.wav');
    if (!(await exists(vocals))) {
      await runPythonAnalysis(['separate', '--audio', audio, '--out-dir', stemDir], ctx, [0.03, 0.35]);
    } else ctx.log('Gesangsspur aus Cache');
    analysisSource = vocals;
    const wf = computeWaveform(await decodeMono(vocals, 8000, ctx.signal), 8000);
    activity = detectActivity(wf.loudness, { relativeDb: 30 });
    await writeJsonAtomic(path.join(dir, 'analysis', 'activity.json'), { source: 'vocals', regions: activity });
  } else {
    const a = await readJson<{ regions: { startMs: number; endMs: number }[] }>(path.join(dir, 'analysis', 'activity.json')).catch(() => null);
    activity = a?.regions;
  }
  const wav = await makeAnalysisWav(analysisSource, path.join(cacheDir(), 'analysis-wav', `${sha}${separate ? '-vocals' : ''}.wav`), ctx.signal);

  // 3. Transcription with word timestamps (cached per audio + provider + model + separation).
  const cacheFile = path.join(cacheDir(), 'transcripts', `${sha}-${provider}-${model.replace(/[^\w.-]/g, '_')}-${separate ? 'sep' : 'mix'}-${language}.json`);
  let transcript: Transcript;
  if (await exists(cacheFile)) {
    transcript = await readJson<Transcript>(cacheFile);
    ctx.log('Transkription aus Cache');
  } else {
    const range: [number, number] = separate ? [0.36, 0.85] : [0.05, 0.85];
    let words: TranscriptWord[];
    if (provider === 'mlx-whisper') {
      const r = (await runPythonAnalysis(['transcribe', '--audio', wav, '--model', model, '--language', language], ctx, range)) as { words: TranscriptWord[] };
      words = r.words;
    } else {
      words = await withWhisperLock(() => {
        ctx.signal.throwIfAborted();
        return transcribeWithWhisperCpp(wav, model, language, ctx, range);
      });
    }
    transcript = { provider, model, separated: separate, language, words };
    await fs.mkdir(path.dirname(cacheFile), { recursive: true });
    await writeJsonAtomic(cacheFile, transcript);
  }
  const transcriptRel = `analysis/transcription-${separate ? 'vocals' : 'mix'}.json`;
  await writeJsonAtomic(path.join(dir, transcriptRel), transcript);
  ctx.log(`${transcript.words.length} Wörter erkannt (${provider}, ${model}${separate ? ', Gesangsspur' : ''})`);

  // 4. Mode A: align the user's lyrics. Mode B: build lines from the transcript.
  ctx.progress(0.9, params.mode === 'align' ? 'Abgleich mit dem Originaltext' : 'Zeilen bilden');
  const fresh = (await loadProject(slug)).project;
  let stats: Record<string, unknown> = {};
  if (params.mode === 'align') {
    let lines = fresh.lyrics;
    if (!lines.length && fresh.lyricsText.trim()) {
      const parsed = parsePlainLyrics(fresh.lyricsText);
      lines = parsed.lines;
      fresh.sections = parsed.sections;
    }
    if (!lines.length) throw new Error('Keine Lyrics vorhanden. Text einfügen oder Modus "Transkription" wählen.');
    const keep = params.keepReviewed !== false;
    const result = alignLyrics(lines, transcript.words, { durationMs: fresh.durationMs, ...(activity ? { vocalRegions: activity } : {}), provider });
    fresh.lyrics = result.lines.map((l, i) => (keep && lines[i]!.status === 'reviewed' ? lines[i]! : l));
    stats = { ...result.stats };
    fresh.analysis = {
      ...fresh.analysis,
      transcription: transcriptRel,
      alignment: {
        provider,
        model,
        withSeparation: separate,
        createdAt: new Date().toISOString(),
        stats: { matchedWords: result.stats.matchedWords, totalWords: result.stats.totalWords, linesNeedingReview: result.stats.linesNeedingReview },
      },
    };
    await writeJsonAtomic(path.join(dir, 'analysis', `alignment-${separate ? 'vocals' : 'mix'}.json`), { stats: result.stats, extras: result.extras, lines: result.lines });
  } else {
    fresh.lyrics = transcriptToLines(transcript.words);
    fresh.sections = [];
    fresh.lyricsText = linesToPlainText(fresh.lyrics, []);
    stats = { lines: fresh.lyrics.length, words: transcript.words.length };
    fresh.analysis = { ...fresh.analysis, transcription: transcriptRel };
  }
  fresh.flags = { needsReview: fresh.lyrics.some((l) => l.status === 'needs-review') };
  await saveProject(slug, fresh, { snapshot: true });
  ctx.progress(1, 'Fertig');
  return { provider, model, separated: separate, ...stats };
}
