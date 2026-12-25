import path from 'node:path';
import { alignLyrics, guessLanguage, keepFixed, parseLyrics, transcriptToLines, type TranscriptWord } from '@bee/core';
import { cacheDir, convertAudio, exists, loadSong, readJson, run, songDir, updateSong, writeJsonAtomic } from '@bee/server';
import type { JobContext } from './context';
import { repoRoot } from './render';

const MODEL = 'large-v3-turbo';

async function transcribe(wav: string, language: string | null, ctx: JobContext): Promise<TranscriptWord[]> {
  const python = process.env.BEE_PYTHON ?? path.join(repoRoot, 'analysis/.venv/bin/python');
  if (!(await exists(python))) {
    throw new Error('Die Spracherkennung ist noch nicht eingerichtet: im Projektordner „brew install uv“ und danach „pnpm setup“ ausführen (nur Macs mit Apple-Chip). Alternativ eine .lrc- oder .srt-Datei mit Zeiten laden.');
  }
  const out = path.join(cacheDir(), 'analysis-wav', `${ctx.job.id}.json`);
  await run(python, ['-I', path.join(repoRoot, 'analysis/transcribe.py'), wav, out, MODEL, language ?? 'auto'], { signal: ctx.signal, onStderr: (s) => ctx.log(s.trim().slice(0, 300)) });
  return (await readJson<{ words: TranscriptWord[] }>(out)).words;
}

/** Finds out when each line is sung. Without lyrics the recognised words become the lyrics. */
export async function runSync(ctx: JobContext): Promise<void> {
  const song = await loadSong(ctx.job.slug);
  if (!song.audio) throw new Error('Es fehlt noch die Audiodatei.');
  ctx.progress(0.05, 'Song wird angehört');
  const language = guessLanguage(song.lyricsText);
  const sha = song.audio.sha256.slice(0, 16);
  // The transcript belongs to the audio: changed lyrics are synchronised again within a moment.
  const cache = path.join(cacheDir(), 'transcripts', `${sha}-mlx-whisper-${MODEL}-mix-${language ?? 'auto'}.json`);
  if (!(await exists(cache))) {
    const wav = await convertAudio(path.join(songDir(song.slug), song.audio.path), path.join(cacheDir(), 'analysis-wav', `${sha}.wav`), ['-ac', '1', '-ar', '16000'], ctx.signal);
    await writeJsonAtomic(cache, { words: await transcribe(wav, language, ctx) });
  }
  const { words } = await readJson<{ words: TranscriptWord[] }>(cache);
  if (!words.length) throw new Error('In dem Song wurde kein Gesang erkannt.');

  ctx.progress(0.95, 'Zeiten werden zugeordnet');
  await updateSong(song.slug, (s) => {
    if (!s.lyricsText.trim()) {
      const lines = transcriptToLines(words);
      return { lines, lyricsText: lines.map((l) => l.text).join('\n') };
    }
    return { lines: keepFixed(alignLyrics(parseLyrics(s.lyricsText), words, s.durationMs), s.lines) };
  });
}
