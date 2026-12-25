import { z } from 'zod';

export const SCHEMA_VERSION = 2;
export const DEFAULT_ARTIST = 'Bee Tween';

/** The one output format. */
export const VIDEO = { width: 1920, height: 1080, fps: 30 } as const;

const ms = z.number().int().min(0);

export const LineSchema = z.object({
  id: z.string().min(1),
  text: z.string(),
  /** Sung start and end. Both 0 = no timing yet. */
  startMs: ms,
  endMs: ms,
  /** The recogniser did not hear this line; its time is only an estimate between its neighbours. */
  guessed: z.boolean().optional(),
  /** The user set the start by hand; synchronising again keeps it. */
  fixed: z.boolean().optional(),
});
export type Line = z.infer<typeof LineSchema>;

export const SongSchema = z.object({
  schemaVersion: z.literal(SCHEMA_VERSION),
  slug: z.string().regex(/^[a-z0-9][a-z0-9-]*$/),
  title: z.string(),
  artist: z.string(),
  durationMs: ms,
  /** Paths are relative to the song folder. */
  audio: z.object({ path: z.string().min(1), sha256: z.string(), codec: z.string().optional() }).nullable(),
  image: z.string().min(1).nullable(),
  /** Lyrics exactly as the user entered them. */
  lyricsText: z.string(),
  lines: z.array(LineSchema),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Song = z.infer<typeof SongSchema>;

export const isTimed = (l: Pick<Line, 'startMs' | 'endMs'>): boolean => l.endMs > l.startMs;

/** Everything the composition needs. URLs are resolved by the host (player or renderer). */
export const VideoPropsSchema = z.object({
  title: z.string(),
  artist: z.string(),
  durationMs: ms,
  lines: z.array(LineSchema),
  audioUrl: z.string().nullable(),
  imageUrl: z.string().nullable(),
});
export type VideoProps = z.infer<typeof VideoPropsSchema>;

export function videoProps(song: Song, urls: Pick<VideoProps, 'audioUrl' | 'imageUrl'>): VideoProps {
  return { title: song.title, artist: song.artist, durationMs: song.durationMs, lines: song.lines, ...urls };
}

export const durationInFrames = (durationMs: number): number => Math.max(VIDEO.fps, Math.ceil((durationMs * VIDEO.fps) / 1000));
