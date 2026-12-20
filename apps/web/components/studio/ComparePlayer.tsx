'use client';
import type { TemplateConfig, TemplateId, VideoProps } from '@bee/core';
import { TEMPLATE_INFO, templateConfig } from '@bee/core';
import { LyricVideo } from '@bee/compositions';
import type { Preset } from '@bee/server/projects-types';
import { Player, type PlayerRef } from '@remotion/player';
import { Check, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { NativeSelect } from '@/components/ui/input';
import { api } from '@/lib/utils';
import { useEditor } from '@/stores/editor';
import { usePlayback } from '@/stores/playback';

/**
 * Second, muted player that follows the main player frame by frame and shows the same song
 * section with another template or preset. "Übernehmen" applies it as one undo step.
 */
export function ComparePlayer({
  inputProps,
  frames,
  fps,
  width,
  height,
  mainRef,
  onClose,
}: {
  inputProps: VideoProps;
  frames: number;
  fps: number;
  width: number;
  height: number;
  mainRef: React.RefObject<PlayerRef | null>;
  onClose: () => void;
}) {
  const ref = useRef<PlayerRef>(null);
  const update = useEditor((s) => s.update);
  const current = inputProps.project.template;
  const [presets, setPresets] = useState<Preset[]>([]);
  const firstOther = (Object.keys(TEMPLATE_INFO) as TemplateId[]).find((id) => id !== current.templateId) ?? 'cinematic-soul';
  const [source, setSource] = useState<string>(`template:${firstOther}`);
  useEffect(() => {
    api<{ presets: Preset[] }>('/api/presets').then((r) => setPresets(r.presets)).catch(() => undefined);
  }, []);

  const template: TemplateConfig = useMemo(() => {
    const [kind, id] = source.split(':') as [string, string];
    if (kind === 'preset') {
      const p = presets.find((x) => x.id === id);
      if (p) return { ...p.template, presetId: p.id };
    }
    return templateConfig(id as TemplateId, current);
  }, [source, presets, current]);

  const props: VideoProps = useMemo(() => ({ ...inputProps, project: { ...inputProps.project, template }, audioSrc: null, showSafeArea: false }), [inputProps, template]);

  // Follow the main player: same frame when seeking, play/pause together, correct drift while playing.
  useEffect(() => {
    const main = mainRef.current;
    const me = ref.current;
    if (!main || !me) return;
    const sync = () => {
      const f = main.getCurrentFrame();
      if (Math.abs(me.getCurrentFrame() - f) > (main.isPlaying() ? 2 : 0)) me.seekTo(f);
    };
    const onPlay = () => {
      me.seekTo(main.getCurrentFrame());
      me.play();
    };
    const onPause = () => {
      me.pause();
      me.seekTo(main.getCurrentFrame());
    };
    me.seekTo(main.getCurrentFrame());
    if (main.isPlaying()) me.play();
    main.addEventListener('frameupdate', sync);
    main.addEventListener('seeked', sync);
    main.addEventListener('play', onPlay);
    main.addEventListener('pause', onPause);
    return () => {
      main.removeEventListener('frameupdate', sync);
      main.removeEventListener('seeked', sync);
      main.removeEventListener('play', onPlay);
      main.removeEventListener('pause', onPause);
    };
  }, [mainRef, width, height]);

  const rate = usePlayback((s) => s.rate);
  return (
    <div className="flex h-full min-w-0 flex-1 flex-col gap-2">
      <div className="flex items-center gap-1.5">
        <span className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-subtle">B</span>
        <NativeSelect value={source} onChange={(e) => setSource(e.target.value)} className="h-6 flex-1 text-[11.5px]">
          <optgroup label="Vorlagen">
            {(Object.keys(TEMPLATE_INFO) as TemplateId[]).map((id) => (
              <option key={id} value={`template:${id}`}>
                {TEMPLATE_INFO[id].name}
              </option>
            ))}
          </optgroup>
          {presets.length > 0 && (
            <optgroup label="Presets">
              {presets.map((p) => (
                <option key={p.id} value={`preset:${p.id}`}>
                  {p.name}
                </option>
              ))}
            </optgroup>
          )}
        </NativeSelect>
        <Button size="sm" variant="primary" onClick={() => update((p) => ({ ...p, template: structuredClone(template) }))} title="Dieses Design für das Projekt übernehmen (Rückgängig mit ⌘Z)">
          <Check /> Übernehmen
        </Button>
        <Button size="icon-sm" variant="ghost" onClick={onClose} title="Vergleich schließen">
          <X />
        </Button>
      </div>
      <div className="relative flex min-h-0 flex-1 items-center justify-center">
        <div className="relative max-h-full max-w-full shadow-[0_20px_60px_rgba(0,0,0,0.5)]" style={{ aspectRatio: `${width} / ${height}`, width: '100%' }}>
          <Player
            ref={ref}
            component={LyricVideo}
            inputProps={props}
            durationInFrames={frames}
            fps={fps}
            compositionWidth={width}
            compositionHeight={height}
            style={{ width: '100%', height: '100%' }}
            playbackRate={rate}
            acknowledgeRemotionLicense
            clickToPlay={false}
            spaceKeyToPlayOrPause={false}
            moveToBeginningWhenEnded={false}
          />
        </div>
      </div>
    </div>
  );
}
