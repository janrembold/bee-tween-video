import { fileUrl, isActive, type SongState } from '@/lib/client';

export function RenderButton({ state: { song, sync, render }, onStart, onCancel }: { state: SongState; onStart: () => void; onCancel: () => void }) {
  if (isActive(render)) {
    const percent = Math.round((render?.progress ?? 0) * 100);
    return (
      <div className="flex items-center gap-4" role="status">
        <div className="w-64">
          <div className="flex justify-between">
            <span>{render?.message ?? 'Video wartet auf den Start'}</span>
            <span className="tabular-nums">{percent} %</span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-paper/20">
            <div className="h-full bg-honey transition-[width] duration-700" style={{ width: `${percent}%` }} />
          </div>
        </div>
        <button onClick={onCancel} className="rounded-md text-mist hover:text-paper">
          Abbrechen
        </button>
      </div>
    );
  }
  const file = render?.status === 'done' ? render.file : undefined;
  const outdated = file && song.updatedAt > (render?.startedAt ?? '');
  return (
    <>
      <button onClick={onStart} disabled={!song.audio || isActive(sync)} className="rounded-full bg-honey px-6 py-3 font-semibold text-night hover:bg-[#ffc95c]">
        {file ? 'Video neu erstellen' : 'Video erstellen'}
      </button>
      {file && (
        <a href={`${fileUrl(song.slug, file)}?download=1`} className="rounded-md underline underline-offset-4">
          Video herunterladen{outdated ? ' (vor den letzten Änderungen erstellt)' : ''}
        </a>
      )}
      {render?.status === 'failed' && <p role="alert" className="basis-full text-rust">Das Video konnte nicht erstellt werden. {render.error}</p>}
    </>
  );
}
