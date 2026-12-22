import type { Cue, LyricProject, TextStyle, TitleWindow, VideoProps } from '@bee/core';
import { mulberry32 } from '@bee/core';
import { aspectAdjust, safeRect } from '@bee/layout';
import { useAudioData, visualizeAudio } from '@remotion/media-utils';
import React, { useMemo } from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import { hexToRgba, LyricBlock } from './text';

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const bool = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d);

/**
 * Text style as the template really uses it in the given format. The layout check in the export
 * dialog and the renderer share this, so both agree on line breaks. Stream Lounge keeps its
 * lyrics in one column that spans the full safe area in vertical and square videos.
 */
export function styleForFormat(project: LyricProject, style: TextStyle, width: number, height: number): TextStyle {
  if (project.template.templateId !== 'stream-lounge') return style;
  return { ...style, maxWidth: width / height < 1.2 ? 1 : project.template.text.maxWidth };
}

/** Quiet moments between lyrics that are long enough to show the artist instead. 0..1 */
export function idleOpacity(cues: Cue[], ms: number, fadeMs = 700, minGapMs = 3000): number {
  let from = Number.NEGATIVE_INFINITY;
  let to = Number.POSITIVE_INFINITY;
  for (const c of cues) {
    if (ms >= c.showMs && ms < c.hideMs) return 0;
    if (c.hideMs <= ms) from = Math.max(from, c.hideMs);
    else to = Math.min(to, c.showMs);
  }
  if (to - from < minGapMs) return 0;
  return Math.max(0, Math.min(1, (ms - from) / fadeMs, (to - ms) / fadeMs));
}

const MIN_HZ = 60;
const MAX_HZ = 11_000;
const FFT_SAMPLES = 1024;

/** Groups linear FFT bins into `bars` logarithmic bands and maps their level (dB) to 0..1. */
export function logBands(spectrum: number[], sampleRate: number, bars: number): number[] {
  const hzPerBin = sampleRate / 2 / spectrum.length;
  const at = (i: number) => (MIN_HZ * (MAX_HZ / MIN_HZ) ** (i / bars)) / hzPerBin;
  const level = (bin: number) => {
    const i = Math.min(spectrum.length - 1, Math.floor(bin));
    const next = Math.min(spectrum.length - 1, i + 1);
    return spectrum[i]! + (spectrum[next]! - spectrum[i]!) * (bin - i);
  };
  return Array.from({ length: bars }, (_, b) => {
    const lo = at(b);
    const hi = at(b + 1);
    // Low bands are narrower than one FFT bin: interpolate there, take the peak elsewhere.
    let peak = level((lo + hi) / 2);
    for (let i = Math.ceil(lo); i < hi && i < spectrum.length; i++) peak = Math.max(peak, spectrum[i]!);
    // Music gets quieter towards the treble; a gentle tilt keeps the right side of the band alive.
    const db = 20 * Math.log10(Math.max(peak, 1e-6)) + (b / bars) * 14;
    return Math.max(0, Math.min(1, (db + 62) / 58)) ** 1.5;
  });
}

type BandProps = { width: number; height: number; bars: number; color: string };

const Bars: React.FC<BandProps & { values: number[] }> = ({ width, height, bars, color, values }) => {
  const pitch = width / bars;
  const w = pitch * 0.46;
  return (
    <svg width={width} height={height} style={{ display: 'block' }}>
      {Array.from({ length: bars }, (_, i) => {
        const h = Math.max(w, (values[i] ?? 0) * height);
        return <rect key={i} x={i * pitch + (pitch - w) / 2} y={height - h} width={w} height={h} rx={w / 2} fill={color} />;
      })}
    </svg>
  );
};

const LiveBars: React.FC<BandProps & { src: string }> = ({ src, ...band }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const audio = useAudioData(src);
  const values = audio ? logBands(visualizeAudio({ fps, frame, audioData: audio, numberOfSamples: FFT_SAMPLES, smoothing: true }), audio.sampleRate, band.bars) : [];
  return <Bars {...band} values={values} />;
};

/**
 * Stream Lounge: one calm text block (song title, synced lyrics, narrow frequency band) on a
 * full-frame picture, with a soft shade behind the block so the text stays readable.
 */
export const StreamLounge: React.FC<{
  props: VideoProps;
  cues: Cue[];
  visible: Cue[];
  titles: { intro: TitleWindow | null; outro: TitleWindow | null };
  ms: number;
  width: number;
  height: number;
  styleOf: (cue: Cue) => TextStyle;
}> = ({ props, cues, visible, titles, ms, width, height, styleOf }) => {
  const { project } = props;
  const { layout, options } = project.template;
  const text = styleForFormat(project, project.template.text, width, height);
  const ref = Math.min(width, height) * aspectAdjust(width, height).fontScale;
  const scale = ref / 1080;
  const safe = safeRect(width, height, layout.safeArea);

  const showTitle = bool(options.showTitle, true);
  const showBand = bool(options.visualizer, true);
  const titleSize = num(options.titleSize, 42) * scale;
  const titleH = showTitle ? titleSize * 1.3 + 14 * scale : 0;
  const lyricsH = layout.maxLines * text.fontSize * text.lineHeight * scale;
  const bandH = 58 * scale;
  const bandGap = 26 * scale;
  const blockW = safe.width * text.maxWidth;
  const blockH = titleH + lyricsH + (showBand ? bandGap + bandH : 0);
  const left = safe.x + (safe.width - blockW) * text.position.x;
  const top = safe.y + (safe.height - blockH) * text.position.y;
  const bandW = Math.min(blockW, 500 * scale);
  const bandLeft = text.align === 'left' ? 0 : text.align === 'right' ? blockW - bandW : (blockW - bandW) / 2;

  // Intro and outro cards have the stage to themselves.
  const cardWeight = Math.max(
    titles.intro ? interpolate(ms, [titles.intro.endMs - 300, titles.intro.endMs + 500], [1, 0], clamp) : 0,
    titles.outro ? interpolate(ms, [titles.outro.startMs - 500, titles.outro.startMs + 300], [0, 1], clamp) : 0,
  );
  const shade = num(options.shade, 0.6);
  const shadow = text.shadow.enabled ? `0 ${text.shadow.offsetY * scale}px ${text.shadow.blur * scale}px ${hexToRgba(text.shadow.color, text.shadow.opacity)}` : undefined;
  const idle = idleOpacity(cues, ms);

  return (
    <AbsoluteFill style={{ opacity: 1 - cardWeight }}>
      {shade > 0 && (
        <div
          style={{
            position: 'absolute',
            left: left - blockW * 0.35,
            top: top - blockH * 0.7,
            width: blockW * 1.7,
            height: blockH * 2.4,
            background: `radial-gradient(closest-side, rgba(0,0,0,${shade}) 0%, rgba(0,0,0,${shade * 0.86}) 35%, rgba(0,0,0,${shade * 0.4}) 68%, rgba(0,0,0,0) 100%)`,
          }}
        />
      )}
      <div style={{ position: 'absolute', left, top, width: blockW, height: blockH, textAlign: text.align, color: text.color, fontFamily: `"${text.fontFamily}", serif`, textShadow: shadow }}>
        {showTitle && (
          <div style={{ fontSize: titleSize, fontWeight: 600, lineHeight: 1.3, letterSpacing: '0.02em', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{project.title}</div>
        )}
        {idle > 0 && (
          <div style={{ position: 'absolute', left: 0, top: titleH, width: blockW, height: lyricsH, display: 'flex', flexDirection: 'column', justifyContent: 'flex-start', fontSize: text.fontSize * 0.72 * scale, opacity: idle * 0.8 }}>
            {project.artist}
          </div>
        )}
        <div style={{ position: 'absolute', left: 0, top: titleH, width: blockW, height: lyricsH }}>
          {visible.map((c) => (
            <LyricBlock
              key={c.lineId}
              cue={c}
              ms={ms}
              style={{ ...styleOf(c), maxWidth: 1, position: { x: 0.5, y: 0.5 } }}
              layout={{ ...layout, safeArea: { top: 0, right: 0, bottom: 0, left: 0 } }}
              width={blockW}
              height={lyricsH}
              scaleRef={ref}
            />
          ))}
        </div>
        {showBand && (
          <div style={{ position: 'absolute', left: bandLeft, top: titleH + lyricsH + bandGap, opacity: 0.9 }}>
            {props.audioSrc ? (
              <LiveBars src={props.audioSrc} width={bandW} height={bandH} bars={56} color={text.color} />
            ) : (
              <Bars values={[]} width={bandW} height={bandH} bars={56} color={text.color} />
            )}
          </div>
        )}
      </div>
    </AbsoluteFill>
  );
};

type Flake = { x: number; y: number; r: number; speed: number; sway: number; phase: number; alpha: number; soft: boolean };

function snowFlakes(amount: number, seed: number): Flake[] {
  const rnd = mulberry32(seed);
  const depths = [
    { n: 150, r: [0.9, 1.9], speed: [0.035, 0.06], sway: 0.004, alpha: [0.35, 0.7], soft: false },
    { n: 70, r: [2, 3.6], speed: [0.065, 0.1], sway: 0.008, alpha: [0.5, 0.85], soft: false },
    { n: 16, r: [7, 15], speed: [0.12, 0.18], sway: 0.014, alpha: [0.3, 0.55], soft: true },
  ] as const;
  const between = ([a, b]: readonly [number, number]) => a + rnd() * (b - a);
  return depths.flatMap((d) =>
    Array.from({ length: Math.round(d.n * amount * 2) }, () => ({
      x: rnd() * 1.06 - 0.04,
      y: rnd(),
      r: between(d.r),
      speed: between(d.speed),
      sway: d.sway,
      phase: rnd() * Math.PI * 2,
      alpha: between(d.alpha),
      soft: d.soft,
    })),
  );
}

/** Falling snow in three depths. Deterministic: a pure function of seed and time. */
export const SnowLayer: React.FC<{ amount: number; seed: number }> = ({ amount, seed }) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const flakes = useMemo(() => snowFlakes(amount, seed), [amount, seed]);
  const t = frame / fps;
  const s = Math.min(width, height) / 1080;
  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      <svg width={width} height={height}>
        <defs>
          <radialGradient id="snow-soft">
            <stop offset="0%" stopColor="#fff" stopOpacity={1} />
            <stop offset="45%" stopColor="#fff" stopOpacity={0.7} />
            <stop offset="100%" stopColor="#fff" stopOpacity={0} />
          </radialGradient>
        </defs>
        {flakes.map((f, i) => {
          // Runs from just above to just below the frame, so flakes never pop in or out.
          const y = ((f.y + f.speed * t) % 1) * 1.06 - 0.03;
          const x = f.x + Math.sin(t * 0.55 + f.phase) * f.sway + y * 0.03;
          return <circle key={i} cx={x * width} cy={y * height} r={f.r * s} fill={f.soft ? 'url(#snow-soft)' : '#fff'} opacity={f.alpha} />;
        })}
      </svg>
    </AbsoluteFill>
  );
};
