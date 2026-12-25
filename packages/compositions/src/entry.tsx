import { VIDEO, VideoPropsSchema, durationInFrames, type VideoProps } from '@bee/core';
import { Composition, registerRoot } from 'remotion';
import { LyricVideo } from './LyricVideo';

const demo: VideoProps = {
  title: 'Placeholder Song',
  artist: 'Bee Tween',
  durationMs: 10_000,
  lines: [
    { id: 'a', text: 'Ten quiet days to hold the light', startMs: 1000, endMs: 4000 },
    { id: 'b', text: 'Ten quiet days, and then the night', startMs: 5000, endMs: 8000 },
  ],
  audioUrl: null,
  imageUrl: null,
};

registerRoot(() => (
  <Composition
    id="LyricVideo"
    component={LyricVideo}
    schema={VideoPropsSchema}
    defaultProps={demo}
    {...VIDEO}
    durationInFrames={300}
    calculateMetadata={({ props }) => ({ durationInFrames: durationInFrames(props.durationMs) })}
  />
));
