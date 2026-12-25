#!/usr/bin/env node
// One-time setup: packages (font included), the browser that renders the video, speech recognition.
import { join } from 'node:path';
import { has, root, runStep } from './lib.mjs';

const missing = [];
if (!has(process.env.FFMPEG_PATH ?? 'ffmpeg', ['-version'])) missing.push('ffmpeg fehlt: brew install ffmpeg');

runStep('Pakete installieren', 'pnpm', ['install']);
if (!process.env.BEE_BROWSER_EXECUTABLE) runStep('Browser für den Export laden', 'pnpm', ['--filter', '@bee/compositions', 'exec', 'remotion', 'browser', 'ensure']);
if (process.platform !== 'darwin' || process.arch !== 'arm64') missing.push('Die automatische Synchronisierung läuft nur auf Macs mit Apple-Chip. Lyrics mit Zeiten (.lrc, .srt) funktionieren überall.');
else if (!has('uv')) missing.push('uv fehlt (für die Synchronisierung): brew install uv, danach noch einmal pnpm setup');
else runStep('Spracherkennung einrichten', 'uv', ['sync'], { cwd: join(root, 'analysis') });

for (const m of missing) console.warn(`\n⚠ ${m}`);
console.log(missing.length ? '\nSetup unvollständig, siehe oben.' : '\n✓ Fertig. Starten mit: pnpm start');
