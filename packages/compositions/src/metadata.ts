import type { VideoProps } from '@bee/core';
import { durationInFrames } from '@bee/core';
import type { CalculateMetadataFunction } from 'remotion';

export const COMPOSITION_ID = 'LyricVideo';

export const DEFAULT_OUTPUT = { width: 1920, height: 1080, fps: 30 };

export const calculateLyricMetadata: CalculateMetadataFunction<VideoProps> = ({ props }) => {
  const out = props.output ?? DEFAULT_OUTPUT;
  return {
    durationInFrames: durationInFrames(Math.max(1000, props.project.durationMs), out.fps),
    width: out.width,
    height: out.height,
    fps: out.fps,
  };
};
