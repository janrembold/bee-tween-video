'use client';
import { LyricVideo } from '@bee/compositions';
import { VIDEO, durationInFrames, videoProps } from '@bee/core';
import { Player, type PlayerRef } from '@remotion/player';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api, fileUrl, isActive, type SongState } from '@/lib/client';
import { Lyrics } from './Lyrics';
import { RenderButton } from './RenderButton';

export function SongPage({ slug }: { slug: string }) {
  const url = `/api/songs/${slug}`;
  const [state, setState] = useState<SongState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const player = useRef<PlayerRef>(null);

  const send = async (request: Promise<SongState>) => {
    try {
      setState(await request);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const working = isActive(state?.sync ?? null) || isActive(state?.render ?? null);
  useEffect(() => {
    const load = () => api<SongState>(url).then(setState).catch((e: Error) => setError(e.message));
    void load();
    if (!working) return;
    const timer = setInterval(load, 1000);
    return () => clearInterval(timer);
  }, [url, working]);

  const song = state?.song;
  const audio = state?.audio ?? null;
  const inputProps = useMemo(
    () => song && videoProps(song, { audioUrl: audio && fileUrl(slug, audio), imageUrl: song.image && fileUrl(slug, song.image) }),
    // Polling returns equal data as new objects; the player only needs to know about real changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [slug, song?.updatedAt, audio],
  );

  if (!state || !song || !inputProps) return <main className="p-10 text-mist">{error ?? 'Song wird geladen …'}</main>;

  const field = (name: 'title' | 'artist', label: string, className: string) => (
    <input
      key={`${name}-${song[name]}`}
      aria-label={label}
      placeholder={label}
      defaultValue={song[name]}
      onBlur={(e) => e.target.value.trim() !== song[name] && void send(api(url, 'PATCH', { [name]: e.target.value.trim() }))}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      className={`w-full rounded-md bg-transparent px-2 py-0.5 font-serif hover:bg-paper/10 focus:bg-paper/10 ${className}`}
    />
  );

  return (
    <div className="relative isolate min-h-dvh overflow-hidden lg:h-dvh">
      {/* The room takes its light from the song's own picture. */}
      {song.image && <img src={fileUrl(slug, song.image)} alt="" className="absolute inset-0 -z-10 size-full scale-125 object-cover opacity-45 blur-3xl" />}
      <main className="mx-auto grid h-full max-w-[1700px] gap-8 bg-night/55 px-6 py-6 lg:grid-cols-[minmax(0,1fr)_380px] lg:px-10">
        {/* On wide, low windows the picture shrinks, so the buttons below it stay visible. */}
        <section className="flex w-full min-w-0 flex-col lg:max-w-[calc((100dvh-230px)*16/9)] lg:justify-self-center">
          <div className="flex items-start gap-3">
            <Link href="/" aria-label="Alle Songs" className="mt-1 rounded-md p-2 text-mist hover:text-paper">
              <ArrowLeft className="size-5" />
            </Link>
            <div className="min-w-0 flex-1">
              {field('title', 'Songtitel', 'text-3xl font-medium')}
              {field('artist', 'Artist', 'text-lg text-mist')}
            </div>
          </div>
          <div className="mt-5 overflow-hidden rounded-xl shadow-2xl shadow-black/50">
            <Player
              ref={player}
              component={LyricVideo}
              inputProps={inputProps}
              durationInFrames={durationInFrames(song.durationMs)}
              compositionWidth={VIDEO.width}
              compositionHeight={VIDEO.height}
              fps={VIDEO.fps}
              controls
              clickToPlay
              spaceKeyToPlayOrPause
              acknowledgeRemotionLicense
              style={{ width: '100%' }}
            />
          </div>
          <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3">
            <RenderButton state={state} onStart={() => void send(api(`${url}/jobs`, 'POST', { type: 'render' }))} onCancel={() => void send(api(`${url}/jobs`, 'DELETE'))} />
            <label className="rounded-md text-mist underline decoration-mist/40 underline-offset-4 hover:text-paper">
              <input type="file" className="sr-only" accept=".jpg,.jpeg,.png,.webp" onChange={(e) => e.target.files?.length && void send(api(url, 'POST', [...e.target.files]))} />
              {song.image ? 'Anderes Bild wählen' : 'Hintergrundbild wählen'}
            </label>
          </div>
          {error && <p role="alert" className="mt-4 text-rust">{error}</p>}
        </section>
        <Lyrics
          state={state}
          player={player}
          onSave={(lyricsText) => send(api(url, 'PATCH', { lyricsText }))}
          onSync={() => void send(api(`${url}/jobs`, 'POST', { type: 'sync' }))}
          onLineStart={(id, startMs) => void send(api(url, 'PATCH', { line: { id, startMs } }))}
        />
      </main>
    </div>
  );
}
