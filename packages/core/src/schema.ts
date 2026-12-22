import { z } from 'zod';

/** Current version of the project.json schema. Bump together with a migration in migrate.ts. */
export const CURRENT_SCHEMA_VERSION = 1;

const ms = z.number().int().min(0);
const unit = z.number().min(0).max(1);
const hexColor = z.string().regex(/^#([0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/, 'Expected #RRGGBB or #RRGGBBAA');

export const TimingSourceSchema = z.enum(['manual', 'tap', 'transcription', 'alignment', 'interpolated', 'import']);
export type TimingSource = z.infer<typeof TimingSourceSchema>;

export const ReviewStatusSchema = z.enum(['unreviewed', 'needs-review', 'reviewed']);
export type ReviewStatus = z.infer<typeof ReviewStatusSchema>;

export const WordIssueSchema = z.object({
  kind: z.enum(['missing', 'mismatch', 'low-confidence', 'too-long', 'interpolated']),
  /** What the recogniser heard instead, if anything. Never replaces the original text. */
  heard: z.string().optional(),
});
export type WordIssue = z.infer<typeof WordIssueSchema>;

export const TextStyleSchema = z.object({
  fontFamily: z.string().min(1),
  fontWeight: z.number().int().min(100).max(900),
  fontStyle: z.enum(['normal', 'italic']),
  /** Font size in px relative to a 1080 px short edge. Scaled to the output resolution. */
  fontSize: z.number().min(8).max(400),
  /** Smallest size the layout engine may shrink to before it wraps further. */
  minFontSize: z.number().min(8).max(400),
  color: hexColor,
  opacity: unit,
  letterSpacingEm: z.number().min(-0.2).max(1),
  lineHeight: z.number().min(0.8).max(3),
  align: z.enum(['left', 'center', 'right']),
  /** Anchor of the text block inside the safe area, 0..1 in both axes. */
  position: z.object({ x: unit, y: unit }),
  /** Maximum text width as a fraction of the safe-area width. */
  maxWidth: z.number().min(0.2).max(1),
  textTransform: z.enum(['none', 'uppercase', 'lowercase']),
  shadow: z.object({
    enabled: z.boolean(),
    color: hexColor,
    opacity: unit,
    blur: z.number().min(0).max(200),
    offsetY: z.number().min(-100).max(100),
  }),
  stroke: z.object({ enabled: z.boolean(), color: hexColor, width: z.number().min(0).max(20) }),
  backdrop: z.object({
    enabled: z.boolean(),
    color: hexColor,
    opacity: unit,
    paddingEm: z.number().min(0).max(3),
    radius: z.number().min(0).max(200),
  }),
  animation: z.enum(['fade', 'fade-up', 'fade-blur', 'slide', 'none']),
  /** Travel distance for movement animations, in px at 1080 reference. */
  animationDistance: z.number().min(0).max(400),
  fadeInMs: ms.max(5000),
  fadeOutMs: ms.max(5000),
  /** Colour for the active word (Word Highlight template). */
  highlightColor: hexColor,
});
export type TextStyle = z.infer<typeof TextStyleSchema>;

export const LyricWordSchema = z.object({
  id: z.string().min(1),
  text: z.string(),
  startMs: ms,
  endMs: ms,
  confidence: z.number().min(0).max(1).optional(),
  source: TimingSourceSchema,
  reviewed: z.boolean(),
  issue: WordIssueSchema.optional(),
});
export type LyricWord = z.infer<typeof LyricWordSchema>;

export const LyricLineSchema = z.object({
  id: z.string().min(1),
  text: z.string(),
  startMs: ms,
  endMs: ms,
  words: z.array(LyricWordSchema),
  sectionId: z.string().optional(),
  status: ReviewStatusSchema,
  source: TimingSourceSchema,
  confidence: z.number().min(0).max(1).optional(),
  /** Hidden lines stay in the project but are not rendered. */
  hidden: z.boolean().optional(),
  styleOverride: TextStyleSchema.partial().optional(),
});
export type LyricLine = z.infer<typeof LyricLineSchema>;

export const SectionKindSchema = z.enum(['intro', 'verse', 'pre-chorus', 'chorus', 'bridge', 'hook', 'outro', 'instrumental', 'other']);
export type SectionKind = z.infer<typeof SectionKindSchema>;

export const SectionSchema = z.object({
  id: z.string().min(1),
  label: z.string(),
  kind: SectionKindSchema,
  styleOverride: TextStyleSchema.partial().optional(),
  backgroundId: z.string().optional(),
});
export type Section = z.infer<typeof SectionSchema>;

export const AudioAssetSchema = z.object({
  /** Path relative to the project directory. */
  path: z.string().min(1),
  originalName: z.string(),
  sha256: z.string(),
  format: z.string(),
  codec: z.string().optional(),
  durationMs: ms,
  sampleRate: z.number().int().positive(),
  channels: z.number().int().positive(),
  bitrate: z.number().int().positive().optional(),
  tags: z.object({
    artist: z.string().optional(),
    title: z.string().optional(),
    album: z.string().optional(),
    year: z.number().int().optional(),
    track: z.number().int().optional(),
  }),
  coverPath: z.string().optional(),
});
export type AudioAsset = z.infer<typeof AudioAssetSchema>;

const GradientStopSchema = z.object({ color: hexColor, at: unit });

export const BackgroundAssetSchema = z.discriminatedUnion('kind', [
  z.object({
    id: z.string().min(1),
    kind: z.literal('image'),
    path: z.string().min(1),
    width: z.number().int().positive().optional(),
    height: z.number().int().positive().optional(),
    sectionIds: z.array(z.string()).optional(),
  }),
  z.object({
    id: z.string().min(1),
    kind: z.literal('video'),
    path: z.string().min(1),
    loop: z.boolean(),
    sectionIds: z.array(z.string()).optional(),
  }),
  z.object({ id: z.string().min(1), kind: z.literal('color'), color: hexColor, sectionIds: z.array(z.string()).optional() }),
  z.object({
    id: z.string().min(1),
    kind: z.literal('gradient'),
    stops: z.array(GradientStopSchema).min(2),
    angle: z.number().min(0).max(360),
    sectionIds: z.array(z.string()).optional(),
  }),
]);
export type BackgroundAsset = z.infer<typeof BackgroundAssetSchema>;

export const BackgroundEffectsSchema = z.object({
  fit: z.enum(['cover', 'contain']),
  zoomStart: z.number().min(0.5).max(3),
  zoomEnd: z.number().min(0.5).max(3),
  direction: z.enum(['none', 'left', 'right', 'up', 'down']),
  /** Pan travel as a fraction of the frame. */
  panAmount: z.number().min(0).max(0.3),
  focus: z.object({ x: unit, y: unit }),
  brightness: z.number().min(0).max(2),
  contrast: z.number().min(0).max(2),
  saturation: z.number().min(0).max(2),
  blur: z.number().min(0).max(60),
  vignette: unit,
  overlayColor: hexColor,
  overlayOpacity: unit,
  grain: unit,
  dim: unit,
  opacity: unit,
  crossfadeMs: ms.max(10000),
  particles: z.object({ enabled: z.boolean(), amount: unit, seed: z.number().int() }),
  /**
   * Couples the motion to the music: Ken Burns travel scales gently with the tempo, choruses get a
   * little more space (slight push-in, lighter vignette), crossfades last whole beats.
   * Missing in older projects = off, so existing videos render unchanged.
   */
  musicalMotion: z.boolean().optional(),
});
export type BackgroundEffects = z.infer<typeof BackgroundEffectsSchema>;

export const LayoutConfigSchema = z.object({
  maxLines: z.number().int().min(1).max(4),
  /** Safe area insets as fractions of width/height. */
  safeArea: z.object({ top: unit, right: unit, bottom: unit, left: unit }),
  minDisplayMs: ms.max(10000),
  /** Reading speed warning threshold in characters per second. */
  maxCharsPerSecond: z.number().min(5).max(60),
  /** Lines closer than this are shown back to back instead of fading through empty frames. */
  holdGapMs: ms.max(10000),
  /** Text disappears if the next line starts later than this after the current one ends. */
  instrumentalGapMs: ms.max(60000),
  /** Extra time a line stays after its last sung word. */
  tailMs: ms.max(5000),
  showSectionLabels: z.boolean(),
  avoidOrphans: z.boolean(),
});
export type LayoutConfig = z.infer<typeof LayoutConfigSchema>;

export const TitleCardSchema = z.object({
  enabled: z.boolean(),
  /** Lines of text. Tokens: {title} {artist} {album} {year}. */
  lines: z.array(z.string()),
  durationMs: ms.max(20000),
  style: TextStyleSchema.partial().optional(),
});
export type TitleCard = z.infer<typeof TitleCardSchema>;

export const TemplateIdSchema = z.enum(['cinematic-soul', 'modern-neo-soul', 'minimal-poetry', 'word-highlight', 'still-cover', 'stream-lounge']);
export type TemplateId = z.infer<typeof TemplateIdSchema>;

export const TemplateConfigSchema = z.object({
  templateId: TemplateIdSchema,
  presetId: z.string().optional(),
  text: TextStyleSchema,
  layout: LayoutConfigSchema,
  background: BackgroundEffectsSchema,
  intro: TitleCardSchema,
  outro: TitleCardSchema,
  /** Template specific options (validated by the template's own schema). */
  options: z.record(z.string(), z.unknown()),
});
export type TemplateConfig = z.infer<typeof TemplateConfigSchema>;

export const ExportProfileSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  width: z.number().int().min(16).max(7680),
  height: z.number().int().min(16).max(7680),
  fps: z.number().int().min(1).max(120),
  codec: z.enum(['h264', 'h265', 'prores']),
  /** Bitrate string accepted by Remotion, e.g. "12M". */
  videoBitrate: z.string().regex(/^\d+(\.\d+)?[KkMm]$/),
  audioBitrate: z.string().regex(/^\d+[Kk]$/),
  hardwareAcceleration: z.enum(['disable', 'if-possible', 'required']),
  enabled: z.boolean(),
});
export type ExportProfile = z.infer<typeof ExportProfileSchema>;

export const AlignmentInfoSchema = z.object({
  provider: z.string(),
  model: z.string(),
  withSeparation: z.boolean(),
  createdAt: z.string(),
  stats: z
    .object({ matchedWords: z.number(), totalWords: z.number(), linesNeedingReview: z.number() })
    .optional(),
});

export const LyricProjectSchema = z.object({
  id: z.string().min(1),
  schemaVersion: z.literal(CURRENT_SCHEMA_VERSION),
  slug: z.string().regex(/^[a-z0-9][a-z0-9-]*$/),
  title: z.string(),
  artist: z.string(),
  album: z.string().optional(),
  durationMs: ms,
  audio: AudioAssetSchema.nullable(),
  backgrounds: z.array(BackgroundAssetSchema),
  sections: z.array(SectionSchema),
  lyrics: z.array(LyricLineSchema),
  /** Raw lyrics text exactly as provided by the user (source of truth for words). */
  lyricsText: z.string(),
  timing: z.object({
    /** Added to every timestamp when rendering. */
    globalOffsetMs: z.number().int().min(-60000).max(60000),
    /** Lyrics appear this much before the sung word. */
    leadInMs: ms.max(2000),
  }),
  template: TemplateConfigSchema,
  exports: z.array(ExportProfileSchema),
  analysis: z
    .object({
      waveform: z.string().optional(),
      transcription: z.string().optional(),
      alignment: AlignmentInfoSchema.optional(),
      bpm: z.number().optional(),
      beatsPath: z.string().optional(),
      /** EBU R128 measurement of the original audio. Measurement only, the audio is never changed. */
      loudness: z
        .object({ integratedLufs: z.number(), truePeakDbtp: z.number().optional(), rangeLu: z.number().optional() })
        .optional(),
    })
    .optional(),
  flags: z.object({ needsReview: z.boolean() }),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type LyricProject = z.infer<typeof LyricProjectSchema>;

/** Everything a Remotion composition needs. Paths are resolved to URLs by the host (player or renderer). */
export const VideoPropsSchema = z.object({
  project: LyricProjectSchema,
  /** URL for the audio file (static server URL or file URL). */
  audioSrc: z.string().nullable(),
  /** Map from background id / cover to URL. */
  assetUrls: z.record(z.string(), z.string()),
  /** Map from font family to URL of a local font file. */
  fontUrls: z.record(z.string(), z.string()),
  showSafeArea: z.boolean(),
  /** Output size; defaults to 1920x1080 @ 30 fps. */
  output: z.object({ width: z.number().int().positive(), height: z.number().int().positive(), fps: z.number().int().positive() }).optional(),
  /** Preview quality hint: skip expensive effects (grain) in the editor if false. */
  highQuality: z.boolean().optional(),
  /** Renders a YouTube thumbnail (title card on the background) instead of the lyrics. */
  thumbnail: z.object({ title: z.string(), subtitle: z.string() }).optional(),
});
export type VideoProps = z.infer<typeof VideoPropsSchema>;
