import type { LyricProject } from './schema';
import { CURRENT_SCHEMA_VERSION, LyricProjectSchema } from './schema';

type Migration = (input: Record<string, unknown>) => Record<string, unknown>;

/**
 * migrations[n] upgrades schemaVersion n to n+1. Add new entries when CURRENT_SCHEMA_VERSION grows.
 * Version 0 = early prototype files without schemaVersion/flags/timing.
 */
export const migrations: Record<number, Migration> = {
  0: (p) => ({
    ...p,
    schemaVersion: 1,
    timing: p.timing ?? { globalOffsetMs: 0, leadInMs: 150 },
    flags: p.flags ?? { needsReview: false },
    sections: p.sections ?? [],
    lyricsText: p.lyricsText ?? '',
  }),
};

export class ProjectValidationError extends Error {
  constructor(
    message: string,
    readonly issues: { path: string; message: string }[],
  ) {
    super(message);
    this.name = 'ProjectValidationError';
  }
}

/** Migrates (if needed) and validates a parsed project.json. */
export function loadProject(raw: unknown): { project: LyricProject; migratedFrom: number | null } {
  if (!raw || typeof raw !== 'object') throw new ProjectValidationError('project.json ist kein Objekt', []);
  let data = raw as Record<string, unknown>;
  const start = typeof data.schemaVersion === 'number' ? data.schemaVersion : 0;
  if (start > CURRENT_SCHEMA_VERSION) {
    throw new ProjectValidationError(
      `Projekt wurde mit einer neueren Version erstellt (Schema ${start}, unterstützt ${CURRENT_SCHEMA_VERSION}).`,
      [],
    );
  }
  for (let v = start; v < CURRENT_SCHEMA_VERSION; v++) {
    const m = migrations[v];
    if (!m) throw new ProjectValidationError(`Keine Migration von Schema ${v}`, []);
    data = m(data);
  }
  const parsed = LyricProjectSchema.safeParse(data);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
    throw new ProjectValidationError(`Ungültige project.json: ${issues[0]?.path} ${issues[0]?.message}`, issues);
  }
  return { project: parsed.data, migratedFrom: start === CURRENT_SCHEMA_VERSION ? null : start };
}
