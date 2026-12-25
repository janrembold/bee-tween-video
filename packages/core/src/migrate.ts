import { z } from 'zod';
import { wordOnset } from './align';
import { SCHEMA_VERSION, SongSchema, type Song } from './song';

/** The parts of the old studio format (schema 1) that still exist. */
const V1 = z.object({
  slug: z.string(),
  title: z.string(),
  artist: z.string(),
  durationMs: z.number(),
  audio: z.object({ path: z.string(), sha256: z.string(), codec: z.string().optional() }).nullable(),
  backgrounds: z.array(z.object({ kind: z.string(), path: z.string().optional() })),
  lyricsText: z.string(),
  lyrics: z.array(
    z.object({
      id: z.string(),
      text: z.string(),
      startMs: z.number(),
      endMs: z.number(),
      source: z.string(),
      hidden: z.boolean().optional(),
      words: z.array(z.object({ text: z.string(), startMs: z.number(), endMs: z.number(), source: z.string() })),
    }),
  ),
  timing: z.object({ globalOffsetMs: z.number() }).optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

function fromV1(raw: unknown): Song {
  const p = V1.parse(raw);
  const offset = p.timing?.globalOffsetMs ?? 0;
  return {
    schemaVersion: SCHEMA_VERSION,
    slug: p.slug,
    title: p.title,
    artist: p.artist,
    durationMs: p.durationMs,
    audio: p.audio,
    image: p.backgrounds.find((b) => b.kind === 'image')?.path ?? null,
    lyricsText: p.lyricsText,
    lines: p.lyrics
      .filter((l) => !l.hidden)
      .map((l) => {
        const timed = l.endMs > l.startMs;
        const first = l.words[0];
        // Automatic times had the line start in the pause before it. Times set by hand are kept.
        const automatic = l.source === 'alignment' || l.source === 'transcription';
        const start = automatic && first && first.endMs > first.startMs ? Math.max(l.startMs, wordOnset(first)) : l.startMs;
        return {
          id: l.id,
          text: l.text,
          startMs: timed ? Math.max(0, Math.round(start + offset)) : 0,
          endMs: timed ? Math.max(0, Math.round(l.endMs + offset)) : 0,
          ...(timed && (l.source === 'manual' || l.source === 'tap') ? { fixed: true } : {}),
        };
      }),
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
  };
}

/** Validates a parsed project.json and converts files of the old studio. */
export function readSong(raw: unknown): { song: Song; migrated: boolean } {
  const version = (raw as { schemaVersion?: unknown } | null)?.schemaVersion;
  if (version === 1) return { song: SongSchema.parse(fromV1(raw)), migrated: true };
  if (typeof version === 'number' && version > SCHEMA_VERSION) throw new Error('Der Song wurde mit einer neueren Version der App erstellt.');
  return { song: SongSchema.parse(raw), migrated: false };
}
