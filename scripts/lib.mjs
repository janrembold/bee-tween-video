// Small helpers shared by setup/dev/start. No dependencies, so they run before pnpm install.
import { spawn, spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = join(dirname(fileURLToPath(import.meta.url)), '..');

export const has = (cmd, args = ['--version']) => {
  const r = spawnSync(cmd, args, { stdio: 'ignore' });
  return r.status === 0;
};

export function runStep(title, cmd, args, opts = {}) {
  console.log(`\n▸ ${title}`);
  const r = spawnSync(cmd, args, { stdio: 'inherit', cwd: root, ...opts });
  if (r.status !== 0) throw new Error(`${title} fehlgeschlagen (${cmd} ${args.join(' ')})`);
}

const COLORS = ['\x1b[33m', '\x1b[36m', '\x1b[35m'];

/** Runs several long-lived processes, prefixes their output and stops all of them together. */
export function runTogether(procs) {
  const children = procs.map((p, i) => {
    const child = spawn(p.cmd, p.args, { cwd: root, env: { ...process.env, ...p.env }, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
    const prefix = `${COLORS[i % COLORS.length]}[${p.name}]\x1b[0m `;
    const pipe = (stream, out) => {
      let buf = '';
      stream.on('data', (d) => {
        buf += d.toString();
        let nl;
        while ((nl = buf.indexOf('\n')) >= 0) {
          out.write(prefix + buf.slice(0, nl) + '\n');
          buf = buf.slice(nl + 1);
        }
      });
    };
    pipe(child.stdout, process.stdout);
    pipe(child.stderr, process.stderr);
    child.on('exit', (code) => {
      console.log(`${prefix}beendet (${code ?? 'signal'})`);
      stopAll(code ?? 0);
    });
    return child;
  });
  let stopping = false;
  function stopAll(code) {
    if (stopping) return;
    stopping = true;
    for (const c of children) {
      // The whole process group: pnpm does not pass the signal on to the server it started.
      try {
        process.kill(-c.pid, 'SIGTERM');
      } catch {
        // already gone
      }
    }
    setTimeout(() => process.exit(code), 1500);
  }
  process.on('SIGINT', () => stopAll(0));
  process.on('SIGTERM', () => stopAll(0));
}
