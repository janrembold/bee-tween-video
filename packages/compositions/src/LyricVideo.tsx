import '@fontsource-variable/lora/index.css';
import { lyricScroll, visibleLines, type VideoProps } from '@bee/core';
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

const LYRICS_WIDTH = 1680;
const ROW = 92;
const PITCH = ROW + 14;
/** Leaves room for the next line below. */
const CURRENT_BOTTOM = 162;

/** Every line is one row, so all steps have the same height. Lines beyond about 45 characters get smaller. */
const lyricSize = (text: string) => Math.min(72, LYRICS_WIDTH / (text.length * 0.52));

export const LyricVideo: React.FC<VideoProps> = ({ title, artist, lines, imageUrl, audioUrl }) => {
  const ms = (useCurrentFrame() / useVideoConfig().fps) * 1000;
  const scroll = useMemo(() => lyricScroll(lines), [lines]);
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

      {visibleLines(scroll, ms).map((l) => (
        <div
          key={l.id}
          data-row={Math.round(l.offset)}
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: CURRENT_BOTTOM,
            textAlign: 'center',
            whiteSpace: 'nowrap',
            fontSize: lyricSize(l.text),
            fontWeight: 500,
            lineHeight: `${ROW}px`,
            textShadow: '0 2px 24px rgba(0,0,0,0.65)',
            opacity: l.opacity,
            // Whole pixels and no `willChange`: the export renders neighbouring frames in different browser tabs.
            // A layer of its own keeps the pixel fraction at which each tab first drew it, so resting text would tremble.
            transform: `translateY(${Math.round(l.offset * PITCH)}px)`,
          }}
        >
          {l.text}
        </div>
      ))}
      {audioUrl && <Html5Audio src={audioUrl} />}
    </AbsoluteFill>
  );
};
