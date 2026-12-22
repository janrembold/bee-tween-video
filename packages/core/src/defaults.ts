import { createId, slugify } from './ids';
import type {
  BackgroundEffects,
  ExportProfile,
  LayoutConfig,
  LyricProject,
  TemplateConfig,
  TemplateId,
  TextStyle,
  TitleCard,
} from './schema';
import { CURRENT_SCHEMA_VERSION } from './schema';

export const BASE_TEXT_STYLE: TextStyle = {
  fontFamily: 'Cormorant Garamond',
  fontWeight: 500,
  fontStyle: 'normal',
  fontSize: 76,
  minFontSize: 52,
  color: '#F5F0E8',
  opacity: 1,
  letterSpacingEm: 0.02,
  lineHeight: 1.25,
  align: 'center',
  position: { x: 0.5, y: 0.5 },
  maxWidth: 0.82,
  textTransform: 'none',
  shadow: { enabled: true, color: '#000000', opacity: 0.45, blur: 24, offsetY: 2 },
  stroke: { enabled: false, color: '#000000', width: 1 },
  backdrop: { enabled: false, color: '#000000', opacity: 0.35, paddingEm: 0.4, radius: 8 },
  animation: 'fade-up',
  animationDistance: 10,
  fadeInMs: 350,
  fadeOutMs: 300,
  highlightColor: '#F2C879',
};

export const BASE_LAYOUT: LayoutConfig = {
  maxLines: 2,
  safeArea: { top: 0.1, right: 0.1, bottom: 0.1, left: 0.1 },
  minDisplayMs: 1200,
  maxCharsPerSecond: 22,
  holdGapMs: 1200,
  instrumentalGapMs: 4000,
  tailMs: 400,
  showSectionLabels: false,
  avoidOrphans: true,
};

export const BASE_BACKGROUND: BackgroundEffects = {
  fit: 'cover',
  zoomStart: 1.0,
  zoomEnd: 1.08,
  direction: 'none',
  panAmount: 0.02,
  focus: { x: 0.5, y: 0.5 },
  brightness: 0.92,
  contrast: 1.02,
  saturation: 0.95,
  blur: 0,
  vignette: 0.45,
  overlayColor: '#1A1208',
  overlayOpacity: 0.12,
  grain: 0.18,
  dim: 0.22,
  opacity: 1,
  crossfadeMs: 1500,
  particles: { enabled: false, amount: 0.3, seed: 7 },
  musicalMotion: true,
};

export const DEFAULT_INTRO: TitleCard = {
  enabled: false,
  lines: ['Bee Tween', '{title}'],
  durationMs: 4000,
};

export const DEFAULT_OUTRO: TitleCard = {
  enabled: false,
  lines: ['{title}', 'Bee Tween', 'Human at heart, AI in sound.'],
  durationMs: 5000,
};

type TemplateDefaults = {
  text?: Partial<TextStyle>;
  layout?: Partial<LayoutConfig>;
  background?: Partial<BackgroundEffects>;
  options?: Record<string, unknown>;
};

/** Per-template starting values. Everything stays editable in the inspector. */
export const TEMPLATE_DEFAULTS: Record<TemplateId, TemplateDefaults> = {
  'cinematic-soul': {},
  'modern-neo-soul': {
    text: {
      fontFamily: 'DM Sans',
      fontWeight: 500,
      fontSize: 62,
      minFontSize: 44,
      color: '#EDE6DA',
      letterSpacingEm: -0.01,
      lineHeight: 1.15,
      align: 'left',
      position: { x: 0, y: 0.78 },
      maxWidth: 0.62,
      animation: 'slide',
      animationDistance: 28,
      fadeInMs: 420,
      fadeOutMs: 320,
      highlightColor: '#D9A35B',
    },
    background: { saturation: 0.72, dim: 0.42, zoomEnd: 1.05, direction: 'left', overlayColor: '#0E0B09', overlayOpacity: 0.25, vignette: 0.55 },
    options: { accentColor: '#D9A35B', accentBar: true, side: 'left' },
  },
  'minimal-poetry': {
    text: {
      fontFamily: 'Playfair Display',
      fontWeight: 400,
      fontStyle: 'italic',
      fontSize: 84,
      minFontSize: 56,
      color: '#F4F4F2',
      letterSpacingEm: 0,
      lineHeight: 1.2,
      maxWidth: 0.75,
      animation: 'fade-blur',
      fadeInMs: 650,
      fadeOutMs: 550,
      shadow: { enabled: true, color: '#000000', opacity: 0.3, blur: 30, offsetY: 0 },
    },
    layout: { maxLines: 2 },
    background: { saturation: 0, zoomEnd: 1.02, dim: 0.35, grain: 0.12, vignette: 0.35, overlayOpacity: 0 },
    options: {},
  },
  'word-highlight': {
    text: {
      fontFamily: 'Inter',
      fontWeight: 600,
      fontSize: 66,
      minFontSize: 46,
      color: '#F5F0E8',
      letterSpacingEm: -0.005,
      lineHeight: 1.2,
      animation: 'fade',
      highlightColor: '#F2C879',
    },
    background: { dim: 0.35 },
    options: { inactiveOpacity: 0.5, transitionMs: 120 },
  },
  'still-cover': {
    text: {
      fontFamily: 'Outfit',
      fontWeight: 400,
      fontSize: 54,
      minFontSize: 40,
      align: 'left',
      position: { x: 1, y: 0.5 },
      maxWidth: 0.46,
      animation: 'fade',
      shadow: { enabled: false, color: '#000000', opacity: 0.3, blur: 12, offsetY: 0 },
    },
    background: { zoomStart: 1, zoomEnd: 1, blur: 40, dim: 0.5, grain: 0.08, vignette: 0.3 },
    options: { showTitle: true, visualizer: true, coverSize: 0.5 },
  },
  'stream-lounge': {
    text: {
      fontFamily: 'Lora',
      fontWeight: 500,
      fontSize: 54,
      minFontSize: 40,
      color: '#FFFFFF',
      letterSpacingEm: 0,
      lineHeight: 1.25,
      position: { x: 0, y: 0.86 },
      maxWidth: 0.5,
      animation: 'fade',
      shadow: { enabled: true, color: '#000000', opacity: 0.55, blur: 16, offsetY: 2 },
    },
    layout: { safeArea: { top: 0.08, right: 0.06, bottom: 0.1, left: 0.06 } },
    background: { zoomEnd: 1.05, panAmount: 0, brightness: 1, saturation: 1, dim: 0, grain: 0.06, vignette: 0.25, overlayOpacity: 0 },
    options: { showTitle: true, titleSize: 42, visualizer: true, shade: 0.6, snow: true, snowAmount: 0.5 },
  },
};

export const TEMPLATE_INFO: Record<TemplateId, { name: string; description: string; requiresWordTiming: boolean }> = {
  'cinematic-soul': {
    name: 'Cinematic Soul',
    description: 'Atmosphärisches Bild, langsamer Ken Burns, warmweiße Serifenschrift. Standard für Bee Tween.',
    requiresWordTiming: false,
  },
  'modern-neo-soul': {
    name: 'Modern Neo Soul',
    description: 'Editoriales Layout, moderne Sans, dunkle Töne, warme Akzente, seitliche Bewegung.',
    requiresWordTiming: false,
  },
  'minimal-poetry': {
    name: 'Minimal Poetry',
    description: 'Große elegante Typografie, eine Zeile, entsättigt, kaum Bewegung.',
    requiresWordTiming: false,
  },
  'word-highlight': {
    name: 'Word Highlight',
    description: 'Ganze Zeilen, dezente Hervorhebung des gesungenen Worts. Braucht Wortzeiten.',
    requiresWordTiming: true,
  },
  'still-cover': {
    name: 'Still Cover',
    description: 'Statisches Cover, unscharfer Hintergrund, Titel und Künstler, optional Visualizer.',
    requiresWordTiming: false,
  },
  'stream-lounge': {
    name: 'Stream Lounge',
    description: 'Look wie ein Musik-Livestream: Bild formatfüllend, links Songtitel, Lyrics und schmales Frequenzband, optional Schnee.',
    requiresWordTiming: false,
  },
};

export function templateConfig(templateId: TemplateId, base?: TemplateConfig): TemplateConfig {
  const d = TEMPLATE_DEFAULTS[templateId];
  return {
    templateId,
    text: { ...BASE_TEXT_STYLE, ...d.text },
    layout: { ...BASE_LAYOUT, ...d.layout },
    background: { ...BASE_BACKGROUND, ...d.background },
    intro: base?.intro ?? DEFAULT_INTRO,
    outro: base?.outro ?? DEFAULT_OUTRO,
    options: { ...d.options },
  };
}

export const EXPORT_PRESETS: ExportProfile[] = [
  {
    id: 'youtube-1080p',
    name: 'YouTube Full HD',
    width: 1920,
    height: 1080,
    fps: 30,
    codec: 'h264',
    videoBitrate: '12M',
    audioBitrate: '320k',
    hardwareAcceleration: 'if-possible',
    enabled: true,
  },
  {
    id: 'youtube-4k',
    name: 'YouTube 4K',
    width: 3840,
    height: 2160,
    fps: 30,
    codec: 'h264',
    videoBitrate: '45M',
    audioBitrate: '320k',
    hardwareAcceleration: 'if-possible',
    enabled: false,
  },
  {
    id: 'vertical',
    name: 'Vertical 9:16 (Shorts, Reels, TikTok)',
    width: 1080,
    height: 1920,
    fps: 30,
    codec: 'h264',
    videoBitrate: '12M',
    audioBitrate: '320k',
    hardwareAcceleration: 'if-possible',
    enabled: false,
  },
  {
    id: 'square',
    name: 'Square 1:1',
    width: 1080,
    height: 1080,
    fps: 30,
    codec: 'h264',
    videoBitrate: '10M',
    audioBitrate: '320k',
    hardwareAcceleration: 'if-possible',
    enabled: false,
  },
  {
    id: 'prores-master',
    name: 'ProRes Master 1080p',
    width: 1920,
    height: 1080,
    fps: 30,
    codec: 'prores',
    videoBitrate: '100M',
    audioBitrate: '320k',
    hardwareAcceleration: 'if-possible',
    enabled: false,
  },
];

export function createProject(input: { title: string; artist?: string; templateId?: TemplateId; now?: Date }): LyricProject {
  const now = (input.now ?? new Date()).toISOString();
  return {
    id: createId('p'),
    schemaVersion: CURRENT_SCHEMA_VERSION,
    slug: slugify(input.title),
    title: input.title,
    artist: input.artist ?? 'Bee Tween',
    durationMs: 0,
    audio: null,
    backgrounds: [],
    sections: [],
    lyrics: [],
    lyricsText: '',
    timing: { globalOffsetMs: 0, leadInMs: 150 },
    template: templateConfig(input.templateId ?? 'cinematic-soul'),
    exports: EXPORT_PRESETS.map((p) => ({ ...p })),
    flags: { needsReview: false },
    createdAt: now,
    updatedAt: now,
  };
}

/** Merges a style override chain: global -> section -> line. */
export function resolveTextStyle(base: TextStyle, ...overrides: (Partial<TextStyle> | undefined)[]): TextStyle {
  return overrides.reduce<TextStyle>((acc, o) => (o ? { ...acc, ...o } : acc), base);
}
