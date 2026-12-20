import path from 'node:path';
import { BUNDLED_FAMILIES } from '@bee/compositions/fonts-list';
import { dataDir, exists, ffmpegPath, ffprobePath, freeBytes, listJobs, run } from '@bee/server';
import { route } from '@/lib/route';

export const dynamic = 'force-dynamic';

async function version(cmd: string, args: string[]): Promise<string | null> {
  try {
    const r = await run(cmd, args, { allowFail: true });
    return (r.stdout || r.stderr).split('\n')[0]?.trim() || null;
  } catch {
    return null;
  }
}

/** Environment check shown in the UI (setup status). */
export const GET = route(async () => {
  const repo = path.resolve(process.cwd(), '../..');
  const python = path.join(repo, 'analysis', '.venv', 'bin', 'python');
  const jobs = await listJobs({ limit: 20 });
  const workerAlive = jobs.some((j) => j.status === 'running') || !jobs.some((j) => j.status === 'queued' && Date.now() - Date.parse(j.createdAt) > 10_000);
  return {
    dataDir: dataDir(),
    freeBytes: await freeBytes(dataDir()).catch(() => undefined),
    ffmpeg: await version(ffmpegPath(), ['-version']),
    ffprobe: await version(ffprobePath(), ['-version']),
    python: (await exists(python)) ? await version(python, ['--version']) : null,
    platform: `${process.platform}-${process.arch}`,
    fonts: BUNDLED_FAMILIES,
    workerAlive,
  };
});
