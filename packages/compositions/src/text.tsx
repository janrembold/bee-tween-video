import type { Cue, LayoutConfig, TextStyle } from '@bee/core';
import { splitWords } from '@bee/core';
import { aspectAdjust, layoutLine, safeRect, type LayoutResult } from '@bee/layout';
import React from 'react';
import { Easing, interpolate, interpolateColors } from 'remotion';
import { canvasMeasure } from './measure';

export type TextPlacement = {
  fontSize: number;
  layout: LayoutResult;
  left: number;
  top: number;
  blockWidth: number;
  blockHeight: number;
};

export const hexToRgba = (hex: string, alpha: number) => {
  const h = hex.replace('#', '');
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
};

/** Computes font size, line breaks and position of a text block for the given frame size. */
export function placeText(text: string, style: TextStyle, layout: LayoutConfig, width: number, height: number, scaleRef = Math.min(width, height)): TextPlacement {
  const adj = aspectAdjust(width, height);
  const scale = (scaleRef / 1080) * adj.fontScale;
  const safe = safeRect(width, height, layout.safeArea);
  const blockWidth = safe.width * Math.min(1, style.maxWidth * adj.maxWidthScale);
  const font = {
    fontFamily: style.fontFamily,
    fontWeight: style.fontWeight,
    fontStyle: style.fontStyle,
    fontSize: style.fontSize * scale,
    letterSpacingEm: style.letterSpacingEm,
  };
  const result = layoutLine({
    text,
    font,
    maxWidth: blockWidth,
    maxLines: layout.maxLines,
    minFontSize: style.minFontSize * scale,
    avoidOrphans: layout.avoidOrphans,
    measure: canvasMeasure,
    textTransform: style.textTransform,
  });
  const lineCount = Math.max(1, result.lines.length);
  const blockHeight = lineCount * result.fontSize * style.lineHeight;
  const y = Math.min(1, style.position.y + adj.yBias);
  return {
    fontSize: result.fontSize,
    layout: result,
    left: safe.x + (safe.width - blockWidth) * style.position.x,
    top: safe.y + (safe.height - blockHeight) * y,
    blockWidth,
    blockHeight,
  };
}

export type CueAnimation = { opacity: number; translateX: number; translateY: number; blur: number };

/** Entry/exit animation for a cue at time `ms`. Purely a function of time. */
export function cueAnimation(cue: Cue, ms: number, style: TextStyle, scale: number): CueAnimation {
  const fadeIn = Math.max(1, style.fadeInMs);
  const fadeOut = Math.max(1, style.fadeOutMs);
  const easeOut = Easing.bezier(0.22, 1, 0.36, 1);
  const easeIn = Easing.bezier(0.55, 0, 0.78, 0.2);
  const inP = interpolate(ms, [cue.showMs, cue.showMs + fadeIn], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: easeOut });
  const outP = interpolate(ms, [cue.hideMs - fadeOut, cue.hideMs], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: easeIn });
  const opacity = Math.max(0, Math.min(inP, 1 - outP));
  const d = style.animationDistance * scale;
  switch (style.animation) {
    case 'none':
      return { opacity: ms >= cue.showMs && ms < cue.hideMs ? 1 : 0, translateX: 0, translateY: 0, blur: 0 };
    case 'fade':
      return { opacity, translateX: 0, translateY: 0, blur: 0 };
    case 'fade-up':
      return { opacity, translateX: 0, translateY: (1 - inP) * d - outP * d * 0.5, blur: 0 };
    case 'fade-blur':
      return { opacity, translateX: 0, translateY: 0, blur: (1 - inP) * 10 * scale + outP * 6 * scale };
    case 'slide':
      return { opacity, translateX: (1 - inP) * -d + outP * d * 0.6, translateY: 0, blur: 0 };
  }
}

export type WordHighlight = { color: string; inactiveOpacity: number; transitionMs: number; offsetMs: number };

/** Renders one cue as positioned text. */
export const LyricBlock: React.FC<{
  cue: Cue;
  ms: number;
  style: TextStyle;
  layout: LayoutConfig;
  width: number;
  height: number;
  highlight?: WordHighlight;
  accent?: { color: string; widthPx: number } | undefined;
  /** Short edge of the full frame, when the block is laid out inside a sub-area. */
  scaleRef?: number;
}> = ({ cue, ms, style, layout, width, height, highlight, accent, scaleRef }) => {
  const ref = scaleRef ?? Math.min(width, height);
  const place = placeText(cue.line.text, style, layout, width, height, ref);
  const scale = ref / 1080;
  const anim = cueAnimation(cue, ms, style, scale);
  if (anim.opacity <= 0.001) return null;

  const shadow = style.shadow.enabled
    ? `0 ${style.shadow.offsetY * scale}px ${style.shadow.blur * scale}px ${hexToRgba(style.shadow.color, style.shadow.opacity)}`
    : undefined;
  const stroke = style.stroke.enabled ? `${style.stroke.width * scale}px ${style.stroke.color}` : undefined;

  // Word highlight needs word tokens that match the rendered tokens.
  const tokens = splitWords(cue.line.text);
  const canHighlight = highlight && tokens.length === cue.line.words.length;
  const wordColor = (i: number) => {
    if (!canHighlight || !highlight) return undefined;
    const w = cue.line.words[i]!;
    const start = w.startMs + highlight.offsetMs;
    const end = Math.max(start + 1, w.endMs + highlight.offsetMs);
    const t = highlight.transitionMs;
    const p = interpolate(ms, [start - t, start, end, end + t * 2], [0, 1, 1, 0.35], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    const sung = ms >= start;
    const baseAlpha = sung ? Math.max(highlight.inactiveOpacity, 0.85) : highlight.inactiveOpacity;
    return { color: interpolateColors(p, [0, 1], [hexToRgba(style.color, baseAlpha), hexToRgba(highlight.color, 1)]) };
  };

  return (
    <div
      style={{
        position: 'absolute',
        left: place.left,
        top: place.top,
        width: place.blockWidth,
        opacity: anim.opacity * style.opacity,
        transform: `translate(${anim.translateX}px, ${anim.translateY}px)`,
        filter: anim.blur > 0.01 ? `blur(${anim.blur}px)` : undefined,
        textAlign: style.align,
      }}
    >
      {accent && (
        <div
          style={{
            position: 'absolute',
            left: style.align === 'right' ? undefined : -accent.widthPx * 6,
            right: style.align === 'right' ? -accent.widthPx * 6 : undefined,
            top: place.fontSize * 0.2,
            width: accent.widthPx,
            height: place.blockHeight - place.fontSize * 0.4,
            backgroundColor: accent.color,
            opacity: 0.9,
          }}
        />
      )}
      <div
        style={{
          display: 'inline-block',
          padding: style.backdrop.enabled ? `${style.backdrop.paddingEm}em ${style.backdrop.paddingEm * 1.5}em` : undefined,
          backgroundColor: style.backdrop.enabled ? hexToRgba(style.backdrop.color, style.backdrop.opacity) : undefined,
          borderRadius: style.backdrop.enabled ? style.backdrop.radius * scale : undefined,
          fontFamily: `"${style.fontFamily}", serif`,
          fontWeight: style.fontWeight,
          fontStyle: style.fontStyle,
          fontSize: place.fontSize,
          lineHeight: style.lineHeight,
          letterSpacing: `${style.letterSpacingEm}em`,
          color: style.color,
          textShadow: shadow,
          WebkitTextStroke: stroke,
          whiteSpace: 'pre',
          fontKerning: 'normal',
          fontFeatureSettings: '"liga" 1, "kern" 1',
        }}
      >
        {place.layout.lines.map((line, li) => {
          const [a, b] = place.layout.ranges[li]!;
          if (!canHighlight) return <div key={li}>{line}</div>;
          const words = line.split(' ');
          return (
            <div key={li}>
              {words.map((w, wi) => (
                <span key={wi} style={wordColor(a + wi)}>
                  {w}
                  {wi < b - a - 1 ? ' ' : ''}
                </span>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
};
