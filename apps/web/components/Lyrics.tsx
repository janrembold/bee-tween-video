'use client';
import { VIDEO, buildCues, cueAt, isTimed } from '@bee/core';
import type { PlayerRef } from '@remotion/player';
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { clock, isActive, type SongState } from '@/lib/client';

type Props = {
  state: SongState;
  player: RefObject<PlayerRef | null>;
  onSave: (text: string) => Promise<void>;
  onSync: () => void;
  onLineStart: (id: string, startMs: number) => void;
};

export function Lyrics({ state: { song, sync }, player, onSave, onSync, onLineStart }: Props) {
  const [draft, setDraft] = useState<string | null>(null);
  const syncing = isActive(sync);
  const editing = draft !== null || (!song.lines.length && !syncing);

  const save = async () => {
    const text = draft ?? '';
    if (text.trim()) await onSave(text);
    else onSync();
    setDraft(null);
  };

  return (
    <section className="flex min-h-0 flex-col rounded-xl bg-night/70 p-5" aria-label="Lyrics">
      <div className="flex items-baseline justify-between">
        <h2 className="font-serif text-xl">Lyrics</h2>
        {!editing && !syncing && (
          <button onClick={() => setDraft(song.lyricsText)} className="rounded-md text-mist hover:text-paper">
            Text bearbeiten
          </button>
        )}
      </div>

      {syncing && (
        <p role="status" className="mt-3 text-honey">
          {sync?.message ?? 'Gleich geht es los'} … Beim allerersten Mal wird die Spracherkennung geladen, das dauert ein paar Minuten.
        </p>
      )}
      {!syncing && sync?.status === 'failed' && (
        <p role="alert" className="mt-3 text-rust">
          Die Lyrics konnten nicht synchronisiert werden. {sync.error}{' '}
          <button onClick={onSync} className="underline underline-offset-4">
            Noch einmal versuchen
          </button>
        </p>
      )}

      {editing ? (
        <>
          <textarea
            aria-label="Lyrics"
            value={draft ?? ''}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Lyrics hier einfügen, eine Zeile pro Einblendung. Ohne Text schreibt die App mit, was sie hört."
            className="mt-4 min-h-80 flex-1 resize-none rounded-lg bg-paper/10 p-4 font-serif text-base leading-relaxed placeholder:text-mist"
          />
          <div className="mt-4 flex items-center gap-5">
            <button onClick={() => void save()} className="rounded-full bg-paper px-5 py-2.5 font-semibold text-night hover:bg-white">
              {draft?.trim() ? 'Lyrics synchronisieren' : 'Text aus dem Song erkennen'}
            </button>
            {song.lines.length > 0 && (
              <button onClick={() => setDraft(null)} className="rounded-md text-mist hover:text-paper">
                Abbrechen
              </button>
            )}
          </div>
        </>
      ) : (
        <LineList song={song} player={player} onLineStart={onLineStart} />
      )}
    </section>
  );
}

function LineList({ song, player, onLineStart }: { song: SongState['song'] } & Pick<Props, 'player' | 'onLineStart'>) {
  const cues = useMemo(() => buildCues(song.lines, song.durationMs), [song.lines, song.durationMs]);
  const [active, setActive] = useState<string | undefined>();
  const list = useRef<HTMLOListElement>(null);

  useEffect(() => {
    const p = player.current;
    if (!p) return;
    const onFrame = (e: { detail: { frame: number } }) => setActive(cueAt(cues, (e.detail.frame / VIDEO.fps) * 1000)?.id);
    p.addEventListener('frameupdate', onFrame);
    return () => p.removeEventListener('frameupdate', onFrame);
  }, [player, cues]);

  useEffect(() => {
    const row = list.current?.querySelector<HTMLElement>('[data-active=true]');
    if (row && list.current) list.current.scrollTo({ top: row.offsetTop - list.current.clientHeight / 2, behavior: 'smooth' });
  }, [active]);

  const seek = (ms: number) => player.current?.seekTo(Math.round((ms / 1000) * VIDEO.fps));
  const now = () => ((player.current?.getCurrentFrame() ?? 0) / VIDEO.fps) * 1000;

  return (
    <>
      <p className="mt-1 text-sm text-mist">Klick auf eine Zeile springt dorthin. Kommt eine zu früh oder zu spät, drück „Jetzt“, wenn sie gesungen wird.</p>
      <ol ref={list} className="relative mt-4 max-h-[60dvh] min-h-0 flex-1 overflow-y-auto lg:max-h-none">
        {song.lines.map((l) => (
          <li key={l.id} data-active={l.id === active} className="group flex items-baseline rounded-md data-[active=true]:bg-honey data-[active=true]:text-night">
            <button onClick={() => isTimed(l) && seek(l.startMs)} className="flex min-w-0 flex-1 items-baseline gap-3 rounded-md px-2 py-1.5 text-left">
              <span className="w-9 shrink-0 text-right text-sm tabular-nums opacity-65">{isTimed(l) ? clock(l.startMs) : '–'}</span>
              <span className="font-serif text-base">
                {l.text}
                {l.guessed && <span className="block text-sm opacity-65">nicht gehört, Zeit geschätzt</span>}
              </span>
            </button>
            <button
              onClick={() => onLineStart(l.id, now())}
              title="Zeile beginnt an der aktuellen Stelle im Song"
              className="rounded-md px-2 py-1 text-sm opacity-0 hover:underline focus-visible:opacity-100 group-hover:opacity-100 group-data-[active=true]:opacity-100"
            >
              Jetzt
            </button>
          </li>
        ))}
      </ol>
    </>
  );
}
