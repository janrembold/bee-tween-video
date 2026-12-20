import path from 'node:path';
import { exists, run } from '@bee/server';
import type { JobContext } from './context';
import { repoRoot } from './remotion';

const venvPython = () => process.env.BEE_PYTHON ?? path.join(repoRoot, 'analysis', '.venv', 'bin', 'python');
const cli = () => path.join(repoRoot, 'analysis', 'bee_analysis', 'cli.py');

export async function pythonAvailable(): Promise<boolean> {
  return (await exists(venvPython())) && (await exists(cli()));
}

/**
 * Runs the Python analysis CLI. It prints JSON lines: {"progress": 0.4, "message": "…"}, {"log": "…"}
 * and finally {"result": {...}}. Runs as a child process so the Node event loop never blocks.
 */
export async function runPythonAnalysis(args: string[], ctx: JobContext, progressRange: [number, number] = [0, 1]): Promise<unknown> {
  let result: unknown = null;
  let buffer = '';
  const [lo, hi] = progressRange;
  await run(venvPython(), ['-I', cli(), ...args], {
    cwd: path.join(repoRoot, 'analysis'),
    signal: ctx.signal,
    env: { ...process.env, PYTHONUNBUFFERED: '1', HF_HUB_DISABLE_TELEMETRY: '1' },
    onStdout: (s) => {
      buffer += s;
      let nl: number;
      while ((nl = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, nl).trim();
        buffer = buffer.slice(nl + 1);
        if (!line) continue;
        try {
          const msg = JSON.parse(line) as { progress?: number; message?: string; log?: string; result?: unknown };
          if (typeof msg.progress === 'number') ctx.progress(lo + (hi - lo) * msg.progress, msg.message);
          if (msg.log) ctx.log(msg.log);
          if (msg.result !== undefined) result = msg.result;
        } catch {
          ctx.log(line);
        }
      }
    },
    onStderr: (s) => {
      const t = s.trim();
      if (t && !/^\s*\d+%\|/.test(t)) ctx.log(t.slice(0, 300));
    },
  });
  if (result === null) throw new Error('Python-Analyse lieferte kein Ergebnis');
  return result;
}
