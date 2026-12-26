import '@fontsource-variable/lora/index.css';
import { buildCues, cueAt, cueOpacity, neighbourCues, type Cue, type VideoProps } from '@bee/core';
import React, { useEffect, useMemo, useState } from 'react';
import { AbsoluteFill, Html5Audio, Img, continueRender, delayRender, useCurrentFrame, useVideoConfig } from 'remotion';
import { FrequencyBand } from './FrequencyBand';

const FONT = '"Lora Variable", Georgia, serif';
const TEXT = '#fffaf2';
const MARGIN = 96;

/** Holds the first rendered frame until the font files for exactly these characters are there. */
function useFont(text: string) {
  const [handle] = useState(() => delayRender('Schrift laden'));
  useEffect(() => {
    document.fonts
      .load(`500 64px ${FONT}`, text)
      .catch(() => undefined)
      .finally(() => continueRender(handle));
  }, [handle, text]);
}

/** Long lines get a little smaller, so they never fill more than about two rows. */
const lyricSize = (text: string) => (text.length > 90 ? 52 : text.length > 60 ? 60 : 72);

const LYRICS_WIDTH = 1520;
const ROW_GAP = 14;
/** Room for the next line: one row at full size plus the distance to the edge of the picture. */
const CURRENT_BOTTOM = 162;

/** The line before or after the current one: half transparent and always in a single row. */
const Neighbour: React.FC<{ cues: Cue[]; ms: number; slot: string; style: React.CSSProperties }> = ({ cues, ms, slot, style }) => {
  const { previous, next } = useMemo(() => neighbourCues(cues), [cues]);
  const cue = cueAt(cues, ms);
  // In a pause the coming line already holds its place, so the previous one above does not jump.
  const placeholder = cue ?? cueAt(next, ms);
  if (!cue) return null;
  const fontSize = Math.min(lyricSize(cue.text), LYRICS_WIDTH / (cue.text.length * 0.52));
  return (
    <div data-slot={slot} style={{ position: 'absolute', left: 0, right: 0, whiteSpace: 'nowrap', fontSize, opacity: cueOpacity(cue, ms) * 0.5, ...style }}>
      {cue.text}
    </div>
  );
};

export const LyricVideo: React.FC<VideoProps> = ({ title, artist, lines, durationMs, imageUrl, audioUrl }) => {
  const ms = (useCurrentFrame() / useVideoConfig().fps) * 1000;
  const cues = useMemo(() => buildCues(lines, durationMs), [lines, durationMs]);
  const { previous, next } = useMemo(() => neighbourCues(cues), [cues]);
  const cue = cueAt(cues, ms);
  // In a pause the coming line already holds its place, so the previous one above does not jump.
  const placeholder = cue ?? cueAt(next, ms);
  useFont(useMemo(() => [title, artist, ...lines.map((l) => l.text)].join(' '), [title, artist, lines]));

  return (
    <AbsoluteFill style={{ background: 'linear-gradient(160deg, #3b2a1e, #120d0a 60%, #050404)', color: TEXT, fontFamily: FONT }}>
      {imageUrl && <Img src={imageUrl} style={{ position: 'absolute', width: '100%', height: '100%', objectFit: 'cover' }} />}

      {/* Soft shade behind the two text areas only, the picture itself stays as it is. */}
      <AbsoluteFill
        style={{
          background:
            'radial-gradient(ellipse 58% 62% at 0% 0%, rgba(10,6,3,0.72), rgba(10,6,3,0.42) 45%, transparent), linear-gradient(to top, rgba(10,6,3,0.82), rgba(10,6,3,0.5) 20%, transparent 46%)',
        }}
      />

      <div style={{ position: 'absolute', left: MARGIN, top: MARGIN - 16, width: 1100, textShadow: '0 2px 18px rgba(0,0,0,0.5)' }}>
        <div style={{ fontSize: 64, fontWeight: 600, lineHeight: 1.15, letterSpacing: '-0.01em', textWrap: 'balance' }}>{title}</div>
        <div style={{ fontSize: 34, fontWeight: 400, marginTop: 10, opacity: 0.86 }}>{artist}</div>
        <div style={{ marginTop: 30 }}>
          <FrequencyBand audioUrl={audioUrl} color={TEXT} />
        </div>
      </div>

      {placeholder && (
        <div
          style={{
            position: 'absolute',
            left: (1920 - LYRICS_WIDTH) / 2,
            width: LYRICS_WIDTH,
            bottom: CURRENT_BOTTOM,
            textAlign: 'center',
            fontWeight: 500,
            lineHeight: 1.28,
            textShadow: '0 2px 24px rgba(0,0,0,0.65)',
          }}
        >
          <Neighbour slot="previous" cues={previous} ms={ms} style={{ bottom: '100%', marginBottom: ROW_GAP }} />
          <div data-slot="current" style={{ textWrap: 'balance', fontSize: lyricSize(placeholder.text), opacity: cue ? cueOpacity(cue, ms) : 0 }}>
            {placeholder.text}
          </div>
          <Neighbour slot="next" cues={next} ms={ms} style={{ top: '100%', marginTop: ROW_GAP }} />
        </div>
      )}
      {audioUrl && <Html5Audio src={audioUrl} />}
    </AbsoluteFill>
  );
};
