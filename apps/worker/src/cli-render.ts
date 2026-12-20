/**
 * pnpm render <project-slug> [--profile youtube-1080p] [--from 30] [--to 60] [--preview]
 * Renders directly (without the queue) and prints progress. Useful for scripting.
 */
import { EXPORT_PRESETS } from '@bee/core';
import { enqueueJob, listProjects, readJob } from '@bee/server';
import { createContext } from './context';
import { runRender } from './handlers/render';

const args = process.argv.slice(2);
const flag = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const slug = args.find((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--'));
if (!slug) {
  console.log('Usage: pnpm render <project-slug> [--profile <id>] [--from <s>] [--to <s>] [--preview]');
  console.log('Profiles:', EXPORT_PRESETS.map((p) => p.id).join(', '));
  console.log('Projects:', (await listProjects()).map((p) => p.slug).join(', ') || '(none)');
  process.exit(1);
}
const from = flag('from');
const to = flag('to');
const job = await enqueueJob({
  type: 'render',
  projectSlug: slug,
  label: `CLI render ${slug}`,
  params: {
    profileId: flag('profile') ?? 'youtube-1080p',
    preview: args.includes('--preview'),
    ...(from && to ? { range: { startMs: Number(from) * 1000, endMs: Number(to) * 1000 } } : {}),
  },
});
// Run in this process (the queue entry documents the run in the UI).
const fresh = (await readJob(job.id))!;
fresh.status = 'running';
const ctx = createContext(fresh);
let last = -1;
const progress = ctx.progress;
ctx.progress = (p, m) => {
  progress(p, m);
  const pct = Math.floor(p * 100);
  if (pct !== last) {
    last = pct;
    process.stdout.write(`\r${pct}% ${m ?? ''}          `);
  }
};
try {
  const result = await runRender(ctx);
  fresh.status = 'done';
  fresh.result = result;
  console.log(`\nDone: ${result.file}`);
} catch (e) {
  fresh.status = 'failed';
  fresh.error = (e as Error).message;
  console.error(`\nFailed: ${(e as Error).message}`);
  process.exitCode = 1;
} finally {
  fresh.finishedAt = new Date().toISOString();
  await ctx.dispose();
}
