import type { BackgroundEffects, Cue, LyricProject, TemplateId, TextStyle, TitleWindow, VideoProps } from '@bee/core';
import { buildCues, cueAt, musicalEffects, musicalMotion, resolveTextStyle, titleWindows } from '@bee/core';
import { safeRect } from '@bee/layout';
import { useAudioData, visualizeAudio } from '@remotion/media-utils';
import React, { useMemo } from 'react';
import { AbsoluteFill, Html5Audio, Img, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import { BackgroundLayer, GradeLayer, GrainLayer, ParticleLayer } from './background';
import { SnowLayer, StreamLounge } from './stream';
import { useFonts, type FontRequest } from './fonts';
import { LyricBlock, cueAnimation, placeText } from './text';

const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const str = (v: unknown, d: string) => (typeof v === 'string' ? v : d);
const bool = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d);

function styleFor(project: LyricProject, cue: Cue): TextStyle {
  const section = cue.line.sectionId ? project.sections.find((s) => s.id === cue.line.sectionId) : undefined;
  return resolveTextStyle(project.template.text, section?.styleOverride, cue.line.styleOverride);
}

function fontRequests(project: LyricProject): FontRequest[] {
  const map = new Map<string, FontRequest>();
  const add = (s: Partial<TextStyle> | undefined) => {
    if (!s) return;
    const full = { ...project.template.text, ...s };
    const r = { family: full.fontFamily, weight: full.fontWeight, style: full.fontStyle };
    map.set(`${r.family}|${r.weight}|${r.style}`, r);
  };
  add(project.template.text);
  project.sections.forEach((s) => add(s.styleOverride));
  project.lyrics.forEach((l) => add(l.styleOverride));
  add({ ...project.template.text, ...project.template.intro.style });
  add({ ...project.template.text, ...project.template.outro.style });
  // Titles in Still Cover use a heavier cut of the same family.
  add({ ...project.template.text, fontWeight: 600, fontStyle: 'normal' });
  return [...map.values()];
}

/** Intro/outro text card. Slow fade, inside the song duration. */
const TitleCard: React.FC<{ win: TitleWindow; ms: number; style: TextStyle; project: LyricProject; width: number; height: number }> = ({ win, ms, style, project, width, height }) => {
  const scale = Math.min(width, height) / 1080;
  const fade = Math.min(900, (win.endMs - win.startMs) / 3);
  const opacity = interpolate(ms, [win.startMs, win.startMs + fade, win.endMs - fade, win.endMs], [0, 1, 1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  if (opacity <= 0) return null;
  const safe = safeRect(width, height, project.template.layout.safeArea);
  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', opacity }}>
      <div style={{ width: safe.width, textAlign: 'center', color: style.color, fontFamily: `"${style.fontFamily}", serif`, textShadow: style.shadow.enabled ? `0 0 ${24 * scale}px rgba(0,0,0,0.5)` : undefined }}>
        {win.lines.map((line, i) => (
          <div
            key={i}
            style={{
              fontSize: (i === 0 ? style.fontSize * 0.9 : i === 1 ? style.fontSize * 0.62 : style.fontSize * 0.42) * scale,
              fontWeight: i === 0 ? style.fontWeight : 400,
              fontStyle: i === 2 ? 'italic' : style.fontStyle,
              letterSpacing: i === 0 ? '0.12em' : '0.04em',
              textTransform: i === 0 ? 'uppercase' : 'none',
              opacity: i === 0 ? 1 : 0.85,
              marginTop: i === 0 ? 0 : 18 * scale,
            }}
          >
            {line}
          </div>
        ))}
      </div>
    </AbsoluteFill>
  );
};

/**
 * YouTube thumbnail: large title in the template's typeface, the artist name as a small spaced
 * line, a soft gradient behind the text for legibility on small screens.
 */
const ThumbnailCard: React.FC<{ project: LyricProject; title: string; subtitle: string; width: number; height: number }> = ({ project, title, subtitle, width, height }) => {
  const base = project.template.text;
  const templateId = project.template.templateId;
  const left = templateId === 'modern-neo-soul' || templateId === 'still-cover' || templateId === 'stream-lounge';
  const scale = Math.min(width, height) / 1080;
  const style: TextStyle = {
    ...base,
    fontSize: Math.max(base.fontSize * 1.9, 130),
    minFontSize: Math.max(base.fontSize * 1.2, 90),
    lineHeight: 1.04,
    maxWidth: left ? 0.72 : 0.9,
    align: left ? 'left' : 'center',
    position: { x: left ? 0 : 0.5, y: left ? 0.62 : 0.55 },
    letterSpacingEm: Math.min(base.letterSpacingEm, 0.01),
  };
  const layout = { ...project.template.layout, maxLines: 2, avoidOrphans: true, safeArea: { top: 0.1, right: 0.07, bottom: 0.12, left: 0.07 } };
  const place = placeText(title, style, layout, width, height);
  const accent = str(project.template.options.accentColor, base.highlightColor);
  const textTransform = base.textTransform === 'none' ? undefined : base.textTransform;
  return (
    <AbsoluteFill>
      <AbsoluteFill
        style={{
          background: left
            ? 'linear-gradient(90deg, rgba(0,0,0,0.72) 0%, rgba(0,0,0,0.35) 55%, rgba(0,0,0,0) 85%)'
            : 'radial-gradient(ellipse 75% 60% at 50% 55%, rgba(0,0,0,0.55) 0%, rgba(0,0,0,0.15) 70%, rgba(0,0,0,0) 100%)',
        }}
      />
      <div style={{ position: 'absolute', left: place.left, top: place.top, width: place.blockWidth, textAlign: style.align }}>
        <div
          style={{
            fontFamily: `"${base.fontFamily}", serif`,
            fontSize: 36 * scale,
            fontWeight: Math.min(base.fontWeight + 100, 700),
            letterSpacing: '0.32em',
            textTransform: 'uppercase',
            color: accent,
            marginBottom: 22 * scale,
            paddingLeft: style.align === 'center' ? '0.32em' : 0,
          }}
        >
          {subtitle}
        </div>
        {left && <div style={{ width: 64 * scale, height: 4 * scale, background: accent, marginBottom: 26 * scale }} />}
        {place.layout.lines.map((line, i) => (
          <div
            key={i}
            style={{
              fontFamily: `"${base.fontFamily}", serif`,
              fontSize: place.fontSize,
              fontWeight: base.fontWeight,
              fontStyle: base.fontStyle,
              lineHeight: style.lineHeight,
              letterSpacing: `${style.letterSpacingEm}em`,
              color: base.color,
              textTransform,
              whiteSpace: 'nowrap',
              textShadow: `0 ${4 * scale}px ${30 * scale}px rgba(0,0,0,0.55)`,
            }}
          >
            {line}
          </div>
        ))}
      </div>
    </AbsoluteFill>
  );
};

const SafeAreaOverlay: React.FC<{ project: LyricProject; width: number; height: number }> = ({ project, width, height }) => {
  const s = safeRect(width, height, project.template.layout.safeArea);
  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      <div style={{ position: 'absolute', left: s.x, top: s.y, width: s.width, height: s.height, border: '2px dashed rgba(120, 200, 255, 0.7)' }} />
      <div style={{ position: 'absolute', left: width * 0.05, top: height * 0.05, width: width * 0.9, height: height * 0.9, border: '1px dashed rgba(255,255,255,0.25)' }} />
    </AbsoluteFill>
  );
};

const AudioBars: React.FC<{ src: string; color: string; width: number; height: number; bars: number }> = ({ src, color, width, height, bars }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const audio = useAudioData(src);
  if (!audio) return null;
  const values = visualizeAudio({ fps, frame, audioData: audio, numberOfSamples: 64, smoothing: true }).slice(0, bars);
  const barW = width / bars;
  return (
    <div style={{ display: 'flex', alignItems: 'flex-end', height, width, gap: barW * 0.35 }}>
      {values.map((v, i) => (
        <div key={i} style={{ flex: 1, height: Math.max(2, Math.min(1, v * 4) * height), backgroundColor: color, opacity: 0.55, borderRadius: barW }} />
      ))}
    </div>
  );
};

type TemplateProps = {
  props: VideoProps;
  cues: Cue[];
  titles: ReturnType<typeof titleWindows>;
  ms: number;
  width: number;
  height: number;
};

/** Templates differ in how cues are drawn and which background they use. */
const LyricsForTemplate: React.FC<TemplateProps & { templateId: TemplateId }> = ({ props, cues, titles, ms, width, height, templateId }) => {
  const { project } = props;
  const opts = project.template.options;
  const cue = cueAt(cues, ms);
  // During a short crossfade the previous cue may still be fading; draw both.
  const prev = cue ? cues[cues.indexOf(cue) - 1] : cues.filter((c) => c.hideMs <= ms).at(-1);
  const visible = [prev, cue].filter((c): c is Cue => !!c && ms >= c.showMs && ms < c.hideMs + 1);

  if (templateId === 'stream-lounge')
    return <StreamLounge props={props} cues={cues} visible={visible} titles={titles} ms={ms} width={width} height={height} styleOf={(c) => styleFor(project, c)} />;

  if (templateId === 'still-cover') {
    const scale = Math.min(width, height) / 1080;
    const safe = safeRect(width, height, project.template.layout.safeArea);
    const vertical = height > width;
    const coverUrl = props.assetUrls.cover;
    const coverSize = (vertical ? width * 0.62 : Math.min(height * 0.62, width * num(opts.coverSize, 0.5) * 0.7));
    const textArea = vertical
      ? { x: safe.x, y: safe.y + coverSize + 140 * scale, w: safe.width, h: safe.height - coverSize - 140 * scale }
      : { x: safe.x + coverSize + 80 * scale, y: safe.y, w: safe.width - coverSize - 80 * scale, h: safe.height };
    const style = { ...project.template.text, align: vertical ? ('center' as const) : project.template.text.align };
    return (
      <>
        <div style={{ position: 'absolute', left: vertical ? (width - coverSize) / 2 : safe.x, top: vertical ? safe.y : (height - coverSize) / 2, width: coverSize, height: coverSize, boxShadow: `0 ${30 * scale}px ${80 * scale}px rgba(0,0,0,0.55)`, borderRadius: 6 * scale, overflow: 'hidden', backgroundColor: '#1a1612' }}>
          {coverUrl ? <Img src={coverUrl} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : null}
        </div>
        {bool(opts.showTitle, true) && (
          <div style={{ position: 'absolute', left: textArea.x, top: vertical ? safe.y + coverSize + 30 * scale : safe.y, width: textArea.w, textAlign: vertical ? 'center' : 'left', color: style.color, fontFamily: `"${style.fontFamily}", sans-serif` }}>
            <div style={{ fontSize: 40 * scale, fontWeight: 600, letterSpacing: '0.02em' }}>{project.title}</div>
            <div style={{ fontSize: 26 * scale, opacity: 0.7, marginTop: 6 * scale }}>{project.artist}</div>
          </div>
        )}
        <div style={{ position: 'absolute', left: textArea.x, top: textArea.y, width: textArea.w, height: textArea.h }}>
          {visible.map((c) => (
            <LyricBlock
              key={c.lineId}
              cue={c}
              ms={ms}
              style={styleFor(project, c).align === style.align ? styleFor(project, c) : { ...styleFor(project, c), align: style.align }}
              layout={{ ...project.template.layout, safeArea: { top: 0, right: 0, bottom: 0, left: 0 } }}
              width={textArea.w}
              height={textArea.h}
              scaleRef={Math.min(width, height)}
            />
          ))}
        </div>
        {bool(opts.visualizer, true) && props.audioSrc && (
          <div style={{ position: 'absolute', left: textArea.x, top: safe.y + safe.height - 60 * scale, width: Math.min(textArea.w, 520 * scale) }}>
            <AudioBars src={props.audioSrc} color={style.color} width={Math.min(textArea.w, 520 * scale)} height={60 * scale} bars={32} />
          </div>
        )}
      </>
    );
  }

  const highlight =
    templateId === 'word-highlight'
      ? {
          color: project.template.text.highlightColor,
          inactiveOpacity: num(opts.inactiveOpacity, 0.5),
          transitionMs: num(opts.transitionMs, 120),
          offsetMs: 0,
        }
      : undefined;
  const scale = Math.min(width, height) / 1080;
  const accent = templateId === 'modern-neo-soul' && bool(opts.accentBar, true) ? { color: str(opts.accentColor, '#D9A35B'), widthPx: 4 * scale } : undefined;

  return (
    <>
      {visible.map((c) => (
        <LyricBlock key={c.lineId} cue={c} ms={ms} style={styleFor(project, c)} layout={project.template.layout} width={width} height={height} highlight={highlight} accent={accent} />
      ))}
    </>
  );
};

/** Root composition: background, grade, grain, lyrics, titles, audio. */
export const LyricVideo: React.FC<VideoProps> = (props) => {
  const { project } = props;
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const ms = (frame / fps) * 1000;
  const fontsReady = useFonts(fontRequests(project), props.fontUrls);

  const cues = useMemo(
    () =>
      buildCues(project.lyrics, {
        leadInMs: project.timing.leadInMs,
        globalOffsetMs: project.timing.globalOffsetMs,
        fadeOutMs: project.template.text.fadeOutMs,
        durationMs: project.durationMs,
        layout: project.template.layout,
      }),
    [project.lyrics, project.timing, project.template.text.fadeOutMs, project.durationMs, project.template.layout],
  );
  const titles = useMemo(() => titleWindows(project, cues), [project, cues]);
  const templateId = project.template.templateId;
  const motion = useMemo(() => musicalMotion(project, cues), [project, cues]);
  const { fx, extraScale }: { fx: BackgroundEffects; extraScale: number } = musicalEffects(project.template.background, motion, ms);
  const coverUrl = props.assetUrls.cover;
  const override =
    templateId === 'still-cover' && coverUrl ? { id: 'cover', kind: 'image' as const, path: 'cover', url: coverUrl } : undefined;

  return (
    <AbsoluteFill style={{ backgroundColor: '#000' }}>
      <BackgroundLayer project={project} cues={cues} assetUrls={props.assetUrls} fx={fx} override={override} extraScale={extraScale} />
      <GradeLayer fx={fx} />
      {fx.particles.enabled && <ParticleLayer amount={fx.particles.amount} seed={fx.particles.seed} />}
      {templateId === 'stream-lounge' && bool(project.template.options.snow, true) && (
        <SnowLayer amount={num(project.template.options.snowAmount, 0.5)} seed={fx.particles.seed} />
      )}
      {fontsReady && props.thumbnail && <ThumbnailCard project={project} title={props.thumbnail.title} subtitle={props.thumbnail.subtitle} width={width} height={height} />}
      {fontsReady && !props.thumbnail && (
        <>
          <LyricsForTemplate props={props} cues={cues} titles={titles} ms={ms} width={width} height={height} templateId={templateId} />
          {titles.intro && <TitleCard win={titles.intro} ms={ms} style={resolveTextStyle(project.template.text, project.template.intro.style)} project={project} width={width} height={height} />}
          {titles.outro && <TitleCard win={titles.outro} ms={ms} style={resolveTextStyle(project.template.text, project.template.outro.style)} project={project} width={width} height={height} />}
        </>
      )}
      {props.highQuality !== false && <GrainLayer amount={fx.grain} />}
      {props.showSafeArea && <SafeAreaOverlay project={project} width={width} height={height} />}
      {props.audioSrc && !props.thumbnail && <Html5Audio src={props.audioSrc} />}
    </AbsoluteFill>
  );
};

export { cueAnimation, placeText };
