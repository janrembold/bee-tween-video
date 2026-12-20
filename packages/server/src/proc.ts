import { spawn } from 'node:child_process';

export type RunResult = { code: number; stdout: string; stderr: string };

/** Runs a command without a shell. Rejects on non-zero exit unless allowFail. */
export function run(
  cmd: string,
  args: string[],
  opts: { cwd?: string; signal?: AbortSignal; onStdout?: (s: string) => void; onStderr?: (s: string) => void; allowFail?: boolean; env?: NodeJS.ProcessEnv } = {},
): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd: opts.cwd, env: opts.env ?? process.env, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    const onAbort = () => child.kill('SIGTERM');
    opts.signal?.addEventListener('abort', onAbort, { once: true });
    child.stdout.on('data', (d: Buffer) => {
      const s = d.toString();
      stdout += s;
      opts.onStdout?.(s);
    });
    child.stderr.on('data', (d: Buffer) => {
      const s = d.toString();
      stderr += s.length > 200_000 ? s.slice(-200_000) : s;
      if (stderr.length > 400_000) stderr = stderr.slice(-200_000);
      opts.onStderr?.(s);
    });
    child.on('error', (e) => {
      opts.signal?.removeEventListener('abort', onAbort);
      reject(e);
    });
    child.on('close', (code) => {
      opts.signal?.removeEventListener('abort', onAbort);
      if (opts.signal?.aborted) return reject(new Error('Abgebrochen'));
      if (code !== 0 && !opts.allowFail) return reject(new Error(`${cmd} exited with ${code}: ${stderr.slice(-2000)}`));
      resolve({ code: code ?? -1, stdout, stderr });
    });
  });
}

export const ffmpegPath = () => process.env.FFMPEG_PATH ?? 'ffmpeg';
export const ffprobePath = () => process.env.FFPROBE_PATH ?? 'ffprobe';
