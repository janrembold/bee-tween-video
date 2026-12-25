import { useAudioData, visualizeAudio } from '@remotion/media-utils';
import React from 'react';
import { useCurrentFrame, useVideoConfig } from 'remotion';
import { logBands } from './bands';

const WIDTH = 460;
const HEIGHT = 60;
const BARS = 52;
const PITCH = WIDTH / BARS;
const BAR = PITCH * 0.46;

const Bars: React.FC<{ values: number[]; color: string }> = ({ values, color }) => (
  <svg width={WIDTH} height={HEIGHT} style={{ display: 'block', opacity: 0.92 }}>
    {Array.from({ length: BARS }, (_, i) => {
      const h = Math.max(BAR, (values[i] ?? 0) * HEIGHT);
      return <rect key={i} x={i * PITCH} y={HEIGHT - h} width={BAR} height={h} rx={BAR / 2} fill={color} />;
    })}
  </svg>
);

const LiveBars: React.FC<{ src: string; color: string }> = ({ src, color }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const audioData = useAudioData(src);
  const values = audioData ? logBands(visualizeAudio({ fps, frame, audioData, numberOfSamples: 1024, smoothing: true }), audioData.sampleRate, BARS) : [];
  return <Bars values={values} color={color} />;
};

export const FrequencyBand: React.FC<{ audioUrl: string | null; color: string }> = ({ audioUrl, color }) =>
  audioUrl ? <LiveBars src={audioUrl} color={color} /> : <Bars values={[]} color={color} />;
