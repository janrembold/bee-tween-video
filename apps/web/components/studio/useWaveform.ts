'use client';
import type { LyricProject } from '@bee/core';
import { useCallback, useEffect, useState } from 'react';
import { fileUrl } from '@/lib/utils';

export type WaveformData = { resolution: number; peaks: number[]; durationMs: number; loudness: number[]; beats?: number[] };

/** Loads analysis/waveform.json (and beats.json if present). */
export function useWaveform(project: LyricProject | null) {
  const [data, setData] = useState<WaveformData | null>(null);
  const [nonce, setNonce] = useState(0);
  const slug = project?.slug;
  const wf = project?.analysis?.waveform;
  const beatsPath = project?.analysis?.beatsPath;
  const sha = project?.audio?.sha256;
  useEffect(() => {
    if (!slug || !wf) {
      setData(null);
      return;
    }
    let cancelled = false;
    (async () => {
      const r = await fetch(fileUrl(slug, wf) + `?v=${sha}-${nonce}`);
      if (!r.ok) return;
      const json = (await r.json()) as WaveformData;
      if (beatsPath) {
        const b = await fetch(fileUrl(slug, beatsPath)).then((x) => (x.ok ? x.json() : null)).catch(() => null);
        if (b?.beatsMs) json.beats = b.beatsMs;
      }
      if (!cancelled) setData(json);
    })();
    return () => {
      cancelled = true;
    };
  }, [slug, wf, sha, beatsPath, nonce]);
  const reload = useCallback(() => setNonce((n) => n + 1), []);
  return { data, reload };
}
