import { loadFont } from '@remotion/fonts';
import { useEffect, useState } from 'react';
import { continueRender, delayRender, staticFile } from 'remotion';
import manifest from './font-manifest.json';

export type FontFace = { weight: number; style: string; subset: string; file: string; unicodeRange: string };
export type FontEntry = { id: string; family: string; category: string; license: string; weights: number[]; styles: string[]; faces: FontFace[] };

export const BUNDLED_FONTS: FontEntry[] = manifest as FontEntry[];
export const BUNDLED_FAMILIES: string[] = BUNDLED_FONTS.map((f) => f.family);

export type FontRequest = { family: string; weight: number; style: 'normal' | 'italic' };

const loaded = new Map<string, Promise<void>>();

/** Picks the closest available weight, like the browser's font matching but deterministic. */
export function closestWeight(available: number[], wanted: number): number {
  return [...available].sort((a, b) => Math.abs(a - wanted) - Math.abs(b - wanted) || a - b)[0] ?? wanted;
}

/**
 * Loads the requested families from local files only. Bundled fonts come from /fonts (static files),
 * custom fonts from the URLs given in `customUrls` (one file per family).
 */
export function loadFonts(requests: FontRequest[], customUrls: Record<string, string>): Promise<void> {
  const jobs: Promise<void>[] = [];
  for (const r of requests) {
    const custom = customUrls[r.family];
    if (custom) {
      const key = `custom:${r.family}:${custom}`;
      if (!loaded.has(key)) loaded.set(key, loadFont({ family: r.family, url: custom }).catch(() => undefined));
      jobs.push(loaded.get(key)!);
      continue;
    }
    const entry = BUNDLED_FONTS.find((f) => f.family === r.family);
    if (!entry) continue;
    const style = entry.styles.includes(r.style) ? r.style : 'normal';
    const weight = closestWeight(entry.weights, r.weight);
    for (const face of entry.faces.filter((f) => f.weight === weight && f.style === style)) {
      const key = `${entry.id}:${face.file}`;
      if (!loaded.has(key)) {
        loaded.set(
          key,
          loadFont({
            family: entry.family,
            url: staticFile(face.file),
            weight: String(r.weight),
            style,
            unicodeRange: face.unicodeRange,
            format: 'woff2',
          }).catch(() => undefined),
        );
      }
      jobs.push(loaded.get(key)!);
    }
  }
  return Promise.all(jobs).then(() => (typeof document !== 'undefined' ? document.fonts.ready.then(() => undefined) : undefined));
}

/** Blocks rendering until all fonts are loaded; returns true once ready. */
export function useFonts(requests: FontRequest[], customUrls: Record<string, string>): boolean {
  const key = JSON.stringify([requests, customUrls]);
  const [readyKey, setReadyKey] = useState<string | null>(null);
  useEffect(() => {
    const handle = delayRender(`Loading fonts ${requests.map((r) => r.family).join(', ')}`);
    let cancelled = false;
    loadFonts(requests, customUrls).then(() => {
      if (!cancelled) setReadyKey(key);
      continueRender(handle);
    });
    return () => {
      cancelled = true;
      continueRender(handle);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return readyKey === key;
}
