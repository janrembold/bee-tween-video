import { VideoPropsSchema } from '@bee/core';
import React from 'react';
import { Composition } from 'remotion';
import { demoProps } from './demo';
import { LyricVideo } from './LyricVideo';
import { COMPOSITION_ID, calculateLyricMetadata, DEFAULT_OUTPUT } from './metadata';

export const RemotionRoot: React.FC = () => (
  <Composition
    id={COMPOSITION_ID}
    component={LyricVideo}
    schema={VideoPropsSchema}
    defaultProps={demoProps()}
    durationInFrames={300}
    fps={DEFAULT_OUTPUT.fps}
    width={DEFAULT_OUTPUT.width}
    height={DEFAULT_OUTPUT.height}
    calculateMetadata={calculateLyricMetadata}
  />
);
