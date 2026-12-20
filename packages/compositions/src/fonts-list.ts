import manifest from './font-manifest.json';

export type BundledFontFace = { weight: number; style: string; subset: string; file: string; unicodeRange: string };
export type BundledFont = { id: string; family: string; category: string; license: string; weights: number[]; styles: string[]; faces: BundledFontFace[] };

/** Bundled fonts (no React/Remotion imports, safe for Node). */
export const BUNDLED_FONT_LIST: BundledFont[] = manifest as BundledFont[];
export const BUNDLED_FAMILIES: string[] = BUNDLED_FONT_LIST.map((f) => f.family);
