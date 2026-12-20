'use client';
import type { VideoProps } from '@bee/core';
import { EXPORT_PRESETS, durationInFrames, formatTimecode } from '@bee/core';
import { LyricVideo } from '@bee/compositions';
import { Player, type PlayerRef } from '@remotion/player';
import { Columns2, Maximize, Pause, Play, Repeat, ScanLine, SkipBack, SkipForward } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { NativeSelect } from '@/components/ui/input';
import { Tooltip } from '@/components/ui/misc';
import { api, cn, fileUrl } from '@/lib/utils';
import { useEditor } from '@/stores/editor';
import { usePlayback } from '@/stores/playback';
import { useUi } from '@/stores/ui';
import { ComparePlayer } from './ComparePlayer';

const FPS = 30;

function useProjectFonts(slug: string, nonce: number) {
  const [fonts, setFonts] = useState<Record<string, string>>({});
  useEffect(() => {
    api<{ fonts: { family: string; path: string }[] }>(`/api/projects/${slug}/fonts`)
      .then((r) => setFonts(Object.fromEntries(r.fonts.map((f) => [f.family, fileUrl(slug, f.path)]))))
      .catch(() => undefined);
  }, [slug, nonce]);
  return fonts;
}

export function PreviewPane() {
  const project = useEditor((s) => s.project)!;
  const ui = useUi();
  const pb = usePlayback();
  const playerRef = useRef<PlayerRef>(null);
  const [compare, setCompare] = useState(false);
  const fonts = useProjectFonts(project.slug, project.backgrounds.length);
  const profile = project.exports.find((p) => p.id === ui.previewProfileId) ?? project.exports[0] ?? EXPORT_PRESETS[0]!;
  const width = Math.round((profile.width * ui.previewScale) / 2) * 2;
  const height = Math.round((profile.height * ui.previewScale) / 2) * 2;
  const frames = durationInFrames(Math.max(1000, project.durationMs || 10_000), FPS);

  const inputProps: VideoProps = useMemo(() => {
    const assetUrls: Record<string, string> = {};
    for (const bg of project.backgrounds) if (bg.kind === 'image' || bg.kind === 'video') assetUrls[bg.id] = fileUrl(project.slug, bg.path);
    const firstImage = project.backgrounds.find((b) => b.kind === 'image');
    const cover = project.audio?.coverPath ?? (firstImage && 'path' in firstImage ? firstImage.path : undefined);
    if (cover) assetUrls.cover = fileUrl(project.slug, cover);
    return {
      project,
      audioSrc: project.audio ? fileUrl(project.slug, project.audio.path) : null,
      assetUrls,
      fontUrls: fonts,
      showSafeArea: ui.showSafeArea,
      highQuality: ui.highQualityPreview,
    };
  }, [project, fonts, ui.showSafeArea, ui.highQualityPreview]);

  useEffect(() => {
    const p = playerRef.current;
    if (!p) return;
    pb.setPlayer(p, FPS);
    const onFrame = (e: { detail: { frame: number } }) => {
      const ms = (e.detail.frame / FPS) * 1000;
      const { loop, loopEnabled } = usePlayback.getState();
      if (loopEnabled && loop && ms >= loop.endMs) {
        p.seekTo(Math.round((loop.startMs / 1000) * FPS));
        return;
      }
      usePlayback.getState().setCurrent(ms);
    };
    const onPlay = () => usePlayback.getState().setPlaying(true);
    const onPause = () => usePlayback.getState().setPlaying(false);
    p.addEventListener('frameupdate', onFrame);
    p.addEventListener('seeked', onFrame);
    p.addEventListener('play', onPlay);
    p.addEventListener('pause', onPause);
    return () => {
      p.removeEventListener('frameupdate', onFrame);
      p.removeEventListener('seeked', onFrame);
      p.removeEventListener('play', onPlay);
      p.removeEventListener('pause', onPause);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playerRef.current, width, height]);

  return (
    <div className="flex h-full flex-col bg-[#0a0908]">
      <div className={cn('relative flex min-h-0 flex-1 items-center justify-center p-4', compare && 'gap-4')}>
        {compare && <span className="absolute left-5 top-2 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-subtle">A · aktuelles Design</span>}
        <div className={cn('relative max-h-full max-w-full shadow-[0_20px_60px_rgba(0,0,0,0.5)]', compare && 'mt-8 min-w-0 flex-1')} style={{ aspectRatio: `${profile.width} / ${profile.height}`, height: profile.height >= profile.width ? '100%' : undefined, width: profile.height < profile.width ? '100%' : undefined }}>
          <Player
            ref={playerRef}
            component={LyricVideo}
            inputProps={inputProps}
            durationInFrames={frames}
            fps={FPS}
            compositionWidth={width}
            compositionHeight={height}
            style={{ width: '100%', height: '100%' }}
            playbackRate={pb.rate}
            acknowledgeRemotionLicense
            clickToPlay={false}
            doubleClickToFullscreen
            spaceKeyToPlayOrPause={false}
            moveToBeginningWhenEnded={false}
            numberOfSharedAudioTags={2}
          />
        </div>
        {compare && <ComparePlayer inputProps={inputProps} frames={frames} fps={FPS} width={width} height={height} mainRef={playerRef} onClose={() => setCompare(false)} />}
      </div>
      <div className="flex h-10 shrink-0 items-center gap-1 border-t border-line bg-panel px-2">
        <Tooltip label="1 s zurück (Shift+←)">
          <Button size="icon-sm" variant="ghost" onClick={() => pb.step(-1000)}>
            <SkipBack />
          </Button>
        </Tooltip>
        <Tooltip label="Play/Pause (Space)">
          <Button size="icon" variant="ghost" onClick={() => pb.toggle()}>
            {pb.playing ? <Pause className="!size-4" /> : <Play className="!size-4" />}
          </Button>
        </Tooltip>
        <Tooltip label="1 s vor (Shift+→)">
          <Button size="icon-sm" variant="ghost" onClick={() => pb.step(1000)}>
            <SkipForward />
          </Button>
        </Tooltip>
        <div className="tabular ml-2 w-[86px] font-mono text-[12.5px] text-fg">{formatTimecode(pb.currentMs, FPS)}</div>
        <div className="tabular font-mono text-[11px] text-subtle">/ {formatTimecode(project.durationMs, FPS)}</div>
        <div className="flex-1" />
        <Tooltip label="Wiedergabegeschwindigkeit">
          <NativeSelect value={String(pb.rate)} onChange={(e) => pb.setRate(Number(e.target.value))} className="h-6 w-[70px] text-[11.5px]">
            {[0.5, 0.75, 1].map((r) => (
              <option key={r} value={r}>
                {r}×
              </option>
            ))}
          </NativeSelect>
        </Tooltip>
        <Tooltip label="Loop der Auswahl (L)">
          <Button size="icon-sm" variant={pb.loopEnabled ? 'active' : 'ghost'} onClick={() => pb.toggleLoop()} disabled={!pb.loop}>
            <Repeat />
          </Button>
        </Tooltip>
        <Tooltip label="Vergleich: zweite Vorlage oder Preset synchron daneben abspielen">
          <Button size="icon-sm" aria-label="Vergleich" variant={compare ? 'active' : 'ghost'} onClick={() => setCompare(!compare)}>
            <Columns2 />
          </Button>
        </Tooltip>
        <Tooltip label="Safe Area anzeigen">
          <Button size="icon-sm" variant={ui.showSafeArea ? 'active' : 'ghost'} onClick={() => ui.set({ showSafeArea: !ui.showSafeArea })}>
            <ScanLine />
          </Button>
        </Tooltip>
        <Tooltip label="Filmkorn in der Vorschau">
          <Button size="sm" variant={ui.highQualityPreview ? 'active' : 'ghost'} onClick={() => ui.set({ highQualityPreview: !ui.highQualityPreview })} className={cn('px-1.5 text-[10.5px]')}>
            HQ
          </Button>
        </Tooltip>
        <Tooltip label="Vollbild">
          <Button size="icon-sm" variant="ghost" onClick={() => playerRef.current?.requestFullscreen()}>
            <Maximize />
          </Button>
        </Tooltip>
      </div>
    </div>
  );
}
