import type { BackgroundAsset, BackgroundEffects, Cue, LyricProject } from '@bee/core';
import { mulberry32 } from '@bee/core';
import React, { useMemo } from 'react';
import { AbsoluteFill, Img, interpolate, Loop, OffthreadVideo, useCurrentFrame, useVideoConfig } from 'remotion';

type Segment = { startMs: number; endMs: number };

/** Time ranges in which a section-bound background is active (from the cues of its sections). */
export function backgroundSegments(project: LyricProject, cues: Cue[]): Map<string, Segment[]> {
  const out = new Map<string, Segment[]>();
  for (const bg of project.backgrounds) {
    if (!bg.sectionIds?.length) continue;
    const ids = new Set(bg.sectionIds);
    const segs: Segment[] = [];
    for (const c of cues) {
      if (!c.line.sectionId || !ids.has(c.line.sectionId)) continue;
      const last = segs[segs.length - 1];
      if (last && c.showMs - last.endMs < 4000) last.endMs = c.hideMs;
      else segs.push({ startMs: c.showMs, endMs: c.hideMs });
    }
    out.set(bg.id, segs);
  }
  return out;
}

function segmentOpacity(ms: number, segs: Segment[], fade: number): number {
  let o = 0;
  for (const s of segs) {
    const v = interpolate(ms, [s.startMs - fade, s.startMs, s.endMs, s.endMs + fade], [0, 1, 1, 0], {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    });
    o = Math.max(o, v);
  }
  return o;
}

const BackgroundMedia: React.FC<{ bg: BackgroundAsset; url?: string; fx: BackgroundEffects; durationInFrames: number; extraScale?: number }> = ({ bg, url, fx, durationInFrames, extraScale = 1 }) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  if (bg.kind === 'color') return <AbsoluteFill style={{ backgroundColor: bg.color }} />;
  if (bg.kind === 'gradient') {
    const stops = bg.stops.map((s) => `${s.color} ${Math.round(s.at * 100)}%`).join(', ');
    return <AbsoluteFill style={{ background: `linear-gradient(${bg.angle}deg, ${stops})` }} />;
  }
  if (!url) return <AbsoluteFill style={{ backgroundColor: '#0b0908' }} />;

  const progress = durationInFrames > 1 ? frame / (durationInFrames - 1) : 0;
  // Ease-in-out keeps the motion calm at both ends.
  const eased = 0.5 - Math.cos(Math.PI * progress) / 2;
  const scale = interpolate(eased, [0, 1], [fx.zoomStart, fx.zoomEnd]) * extraScale;
  const travel = fx.panAmount * eased;
  const dx = fx.direction === 'left' ? -travel : fx.direction === 'right' ? travel : 0;
  const dy = fx.direction === 'up' ? -travel : fx.direction === 'down' ? travel : 0;
  const filter = [
    `brightness(${fx.brightness})`,
    `contrast(${fx.contrast})`,
    `saturate(${fx.saturation})`,
    fx.blur > 0 ? `blur(${(fx.blur * Math.min(width, height)) / 1080}px)` : '',
  ]
    .filter(Boolean)
    .join(' ');
  const style: React.CSSProperties = {
    width: '100%',
    height: '100%',
    objectFit: fx.fit,
    objectPosition: `${fx.focus.x * 100}% ${fx.focus.y * 100}%`,
    transform: `translate(${dx * width}px, ${dy * height}px) scale(${scale})`,
    transformOrigin: `${fx.focus.x * 100}% ${fx.focus.y * 100}%`,
    filter,
  };
  // A blurred image needs a slight overscan so the edges don't fade to transparent.
  const overscan = fx.blur > 0 ? 1.06 : 1;
  return (
    <AbsoluteFill style={{ overflow: 'hidden', backgroundColor: '#000' }}>
      <AbsoluteFill style={{ transform: `scale(${overscan})` }}>
        {bg.kind === 'image' ? (
          <Img src={url} style={style} />
        ) : bg.loop ? (
          <Loop durationInFrames={Math.max(1, Math.round(fps * 10))}>
            <OffthreadVideo src={url} muted style={style} />
          </Loop>
        ) : (
          <OffthreadVideo src={url} muted style={style} />
        )}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

export const BackgroundLayer: React.FC<{
  project: LyricProject;
  cues: Cue[];
  assetUrls: Record<string, string>;
  fx: BackgroundEffects;
  /** Optional replacement background (e.g. the cover for Still Cover). */
  override?: BackgroundAsset & { url?: string };
  /** Extra zoom from music-coupled motion (1 = none). */
  extraScale?: number;
}> = ({ project, cues, assetUrls, fx, override, extraScale = 1 }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const ms = (frame / fps) * 1000;
  const segments = useMemo(() => backgroundSegments(project, cues), [project, cues]);
  const base = override ?? project.backgrounds.find((b) => !b.sectionIds?.length) ?? project.backgrounds[0];
  const sectionBgs = override ? [] : project.backgrounds.filter((b) => b.sectionIds?.length && b !== base);
  return (
    <AbsoluteFill style={{ opacity: fx.opacity, backgroundColor: '#000' }}>
      {base ? (
        <BackgroundMedia bg={base} url={override?.url ?? assetUrls[base.id]} fx={fx} durationInFrames={durationInFrames} extraScale={extraScale} />
      ) : (
        <AbsoluteFill style={{ background: 'radial-gradient(ellipse at 50% 40%, #2a2119 0%, #0b0908 70%)' }} />
      )}
      {sectionBgs.map((bg) => {
        const o = segmentOpacity(ms, segments.get(bg.id) ?? [], fx.crossfadeMs);
        if (o <= 0) return null;
        return (
          <AbsoluteFill key={bg.id} style={{ opacity: o }}>
            <BackgroundMedia bg={bg} url={assetUrls[bg.id]} fx={fx} durationInFrames={durationInFrames} extraScale={extraScale} />
          </AbsoluteFill>
        );
      })}
    </AbsoluteFill>
  );
};

/** Colour overlay, dimming and vignette. Pure CSS, no time dependency. */
export const GradeLayer: React.FC<{ fx: BackgroundEffects }> = ({ fx }) => (
  <>
    {fx.overlayOpacity > 0 && <AbsoluteFill style={{ backgroundColor: fx.overlayColor, opacity: fx.overlayOpacity, mixBlendMode: 'soft-light' }} />}
    {fx.dim > 0 && <AbsoluteFill style={{ backgroundColor: '#000', opacity: fx.dim }} />}
    {fx.vignette > 0 && (
      <AbsoluteFill
        style={{
          background: `radial-gradient(ellipse at 50% 50%, rgba(0,0,0,0) 45%, rgba(0,0,0,${(fx.vignette * 0.85).toFixed(3)}) 100%)`,
        }}
      />
    )}
  </>
);

/**
 * Film grain: SVG turbulence with a seed derived from the frame number, so every frame is
 * reproducible and the preview equals the render.
 */
export const GrainLayer: React.FC<{ amount: number }> = ({ amount }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  if (amount <= 0) return null;
  const seed = (frame % 48) + 1;
  const id = `grain-${seed}`;
  return (
    <AbsoluteFill style={{ mixBlendMode: 'overlay', opacity: Math.min(1, amount * 0.9), pointerEvents: 'none' }}>
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} xmlns="http://www.w3.org/2000/svg">
        <filter id={id} x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency={0.85 * (1080 / Math.min(width, height))} numOctaves={2} seed={seed} stitchTiles="stitch" />
          <feColorMatrix type="saturate" values="0" />
        </filter>
        <rect width="100%" height="100%" filter={`url(#${id})`} />
      </svg>
    </AbsoluteFill>
  );
};

/** Slow drifting light particles (bokeh dust), deterministic from a seed. */
export const ParticleLayer: React.FC<{ amount: number; seed: number }> = ({ amount, seed }) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const particles = useMemo(() => {
    const rnd = mulberry32(seed);
    const n = Math.round(10 + amount * 50);
    return Array.from({ length: n }, () => ({
      x: rnd(),
      y: rnd(),
      r: 1 + rnd() * 3.5,
      speed: 0.004 + rnd() * 0.012,
      phase: rnd() * Math.PI * 2,
      alpha: 0.15 + rnd() * 0.35,
    }));
  }, [amount, seed]);
  const t = frame / fps;
  const s = Math.min(width, height) / 1080;
  return (
    <AbsoluteFill style={{ pointerEvents: 'none', mixBlendMode: 'screen' }}>
      <svg width={width} height={height}>
        {particles.map((p, i) => {
          const y = ((p.y - p.speed * t) % 1 + 1) % 1;
          const x = p.x + Math.sin(t * 0.3 + p.phase) * 0.01;
          const flicker = 0.75 + 0.25 * Math.sin(t * 0.8 + p.phase);
          return <circle key={i} cx={x * width} cy={y * height} r={p.r * s} fill="#fff4e0" opacity={p.alpha * flicker} />;
        })}
      </svg>
    </AbsoluteFill>
  );
};
