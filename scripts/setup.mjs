#!/usr/bin/env node
// One-time setup: dependencies, bundled fonts, Remotion browser, optional Python analysis.
// Usage: pnpm setup [--skip-python] [--separation]
import { existsSync, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { has, root, runStep } from './lib.mjs';

const args = new Set(process.argv.slice(2));
const isAppleSilicon = process.platform === 'darwin' && process.arch === 'arm64';
const warnings = [];

const [major] = process.versions.node.split('.').map(Number);
if (major < 22) {
  console.error(`Node ${process.versions.node} ist zu alt. Bitte Node 22 oder neuer installieren.`);
  process.exit(1);
}
const ffmpeg = process.env.FFMPEG_PATH ?? 'ffmpeg';
const ffprobe = process.env.FFPROBE_PATH ?? 'ffprobe';
if (!has(ffmpeg, ['-version']) || !has(ffprobe, ['-version'])) {
  warnings.push('ffmpeg/ffprobe nicht gefunden. macOS: brew install ffmpeg (oder FFMPEG_PATH / FFPROBE_PATH setzen).');
}

try {
  if (!args.has('--python-only')) {
    runStep('Abhängigkeiten installieren', 'pnpm', ['install']);
    runStep('Mitgelieferte Fonts kopieren', 'node', ['scripts/fonts.mjs']);
    if (process.env.BEE_BROWSER_EXECUTABLE) console.log(`\n▸ Browser: ${process.env.BEE_BROWSER_EXECUTABLE} (BEE_BROWSER_EXECUTABLE)`);
    else runStep('Remotion-Browser (Chrome Headless Shell) bereitstellen', 'pnpm', ['--filter', '@bee/compositions', 'exec', 'remotion', 'browser', 'ensure']);
  }

  if (!args.has('--skip-python')) {
    if (!has('uv')) {
      warnings.push('uv nicht gefunden: Python-Analyse übersprungen (BPM, mlx-whisper, Gesangstrennung). Installation: brew install uv, danach pnpm setup:python.');
    } else {
      const extras = [];
      if (isAppleSilicon) extras.push('--extra', 'mlx');
      if (args.has('--separation')) extras.push('--extra', 'separation');
      runStep(`Python-Analyse einrichten${extras.length ? ` (${extras.filter((e) => e !== '--extra').join(', ')})` : ''}`, 'uv', ['sync', ...extras], { cwd: join(root, 'analysis') });
      if (!isAppleSilicon) console.log('  Hinweis: mlx-whisper läuft nur auf Apple Silicon. Transkription nutzt hier whisper.cpp.');
    }
  }

  const mlxReady = isAppleSilicon && existsSync(join(root, 'analysis/.venv/bin/python'));
  if (!mlxReady && !has('cmake')) {
    warnings.push('cmake nicht gefunden: Automatisches Synchronisieren über whisper.cpp braucht es. macOS: brew install cmake' + (isAppleSilicon ? ' (oder brew install uv und pnpm setup:python für das schnellere mlx-whisper).' : '.'));
  }

  const dataDir = process.env.BEE_DATA_DIR ?? join(homedir(), 'BeeTween');
  for (const d of ['projects', 'jobs', 'presets', 'cache', 'input']) mkdirSync(join(dataDir, d), { recursive: true });
  console.log(`\n▸ Datenordner: ${dataDir}`);
} catch (e) {
  console.error(`\n✗ ${e.message}`);
  process.exit(1);
}

if (!existsSync(join(root, 'apps/web/public/fonts'))) warnings.push('Fonts fehlen in apps/web/public/fonts. node scripts/fonts.mjs ausführen.');
for (const w of warnings) console.warn(`\n⚠ ${w}`);
console.log('\n✓ Setup fertig. Starten mit: pnpm dev (Entwicklung) oder pnpm build && pnpm start');
console.log('  Studio: http://127.0.0.1:3210');
