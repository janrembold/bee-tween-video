#!/usr/bin/env node
// Copies the bundled OFL fonts (latin + latin-ext + cyrillic + greek subsets, weights 300–700) from
// Fontsource packages into packages/compositions/public/fonts and writes a manifest.
// Runs offline once the packages are installed; nothing is fetched at render time.
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pkgDir = join(root, 'packages/fonts/node_modules/@fontsource');
const outDir = join(root, 'packages/compositions/public/fonts');
const manifestPath = join(root, 'packages/compositions/src/font-manifest.json');
const IDS = ['cormorant-garamond', 'literata', 'playfair-display', 'lora', 'bodoni-moda', 'inter', 'manrope', 'dm-sans', 'montserrat', 'outfit'];
const SUBSETS = ['latin', 'latin-ext', 'cyrillic', 'cyrillic-ext', 'greek', 'greek-ext'];
const WEIGHTS = [300, 400, 500, 600, 700];

const manifest = [];
for (const id of IDS) {
  const dir = join(pkgDir, id);
  if (!existsSync(dir)) {
    console.warn(`skip ${id}: package missing (run pnpm install)`);
    continue;
  }
  const meta = JSON.parse(readFileSync(join(dir, 'metadata.json'), 'utf8'));
  const ranges = JSON.parse(readFileSync(join(dir, 'unicode.json'), 'utf8'));
  const target = join(outDir, id);
  mkdirSync(target, { recursive: true });
  copyFileSync(join(dir, 'LICENSE'), join(target, 'OFL.txt'));
  const faces = [];
  for (const subset of SUBSETS.filter((s) => meta.subsets.includes(s))) {
    for (const weight of WEIGHTS.filter((w) => meta.weights.includes(w))) {
      for (const style of meta.styles) {
        const file = `${id}-${subset}-${weight}-${style}.woff2`;
        const src = join(dir, 'files', file);
        if (!existsSync(src)) continue;
        copyFileSync(src, join(target, file));
        faces.push({ weight, style, subset, file: `fonts/${id}/${file}`, unicodeRange: ranges[subset] });
      }
    }
  }
  manifest.push({
    id,
    family: meta.family,
    category: meta.category,
    license: meta.license?.type ?? 'OFL-1.1',
    weights: WEIGHTS.filter((w) => meta.weights.includes(w)),
    styles: meta.styles,
    faces,
  });
  console.log(`${meta.family}: ${faces.length} faces`);
}
writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
console.log(`manifest -> ${manifestPath}`);

// The studio's player loads fonts with staticFile() as well, which resolves to /fonts/... on the
// Next.js server, so the same files are mirrored into apps/web/public/fonts.
const webFonts = join(root, 'apps/web/public/fonts');
rmSync(webFonts, { recursive: true, force: true });
mkdirSync(join(root, 'apps/web/public'), { recursive: true });
cpSync(outDir, webFonts, { recursive: true });
console.log(`fonts -> ${webFonts}`);
