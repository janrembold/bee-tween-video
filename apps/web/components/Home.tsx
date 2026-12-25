'use client';
import type { Song } from '@bee/core';
import { Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api, clock, fileUrl } from '@/lib/client';

export function Home() {
  const router = useRouter();
  const [songs, setSongs] = useState<Song[]>([]);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = () => api<{ songs: Song[] }>('/api/songs').then((r) => setSongs(r.songs));
  useEffect(() => {
    refresh().catch((e: Error) => setError(e.message));
  }, []);

  const create = async (list: FileList | null) => {
    if (!list?.length || busy) return;
    setBusy(true);
    setError(null);
    try {
      const { slug } = await api<{ slug: string }>('/api/songs', 'POST', [...list]);
      router.push(`/songs/${slug}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  const remove = async (song: Song) => {
    if (!window.confirm(`„${song.title}“ in den Papierkorb legen?`)) return;
    await api(`/api/songs/${song.slug}`, 'DELETE').then(refresh).catch((e: Error) => setError(e.message));
  };

  return (
    <main
      className="mx-auto max-w-5xl px-6 py-14"
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        void create(e.dataTransfer.files);
      }}
    >
      <h1 className="font-serif text-4xl font-medium">Bee Tween Lyric Videos</h1>
      <label className={`mt-8 block rounded-3xl px-8 py-14 transition-colors ${over ? 'bg-honey text-night' : 'bg-lake hover:bg-[#2c3e39]'}`}>
        <input type="file" multiple className="sr-only" accept=".wav,.flac,.mp3,.m4a,.aac,.aif,.aiff,.jpg,.jpeg,.png,.webp,.txt,.lrc,.srt,.vtt" onChange={(e) => void create(e.target.files)} />
        <span className="block font-serif text-2xl">{busy ? 'Song wird angelegt …' : 'Song und Bild hier ablegen'}</span>
        <span className={`mt-2 block max-w-xl ${over ? '' : 'text-mist'}`}>Oder klicken und auswählen. Eine Textdatei mit den Lyrics kann gleich mit dazu, sonst fügst du sie danach ein.</span>
      </label>
      {error && <p role="alert" className="mt-4 text-rust">{error}</p>}

      {songs.length > 0 && (
        <ul className="mt-12 grid gap-x-6 gap-y-10 sm:grid-cols-2">
          {songs.map((s) => (
            <li key={s.slug} className="group relative">
              <Link href={`/songs/${s.slug}`} className="block rounded-lg">
                <span className="block aspect-video overflow-hidden rounded-lg bg-lake">
                  {s.image && <img src={fileUrl(s.slug, s.image)} alt="" className="size-full object-cover" />}
                </span>
                <span className="mt-3 block pr-10 font-serif text-xl">{s.title}</span>
                <span className="block text-mist">
                  {s.artist}, {clock(s.durationMs)}
                </span>
              </Link>
              <button onClick={() => void remove(s)} aria-label={`${s.title} löschen`} className="absolute bottom-2 right-0 p-2 text-mist opacity-0 transition-opacity hover:text-paper focus-visible:opacity-100 group-hover:opacity-100">
                <Trash2 className="size-5" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
