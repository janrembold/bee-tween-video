const ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';

/** Random id, 12 chars, collision-safe enough for one project. */
export function createId(prefix = ''): string {
  const bytes = new Uint8Array(12);
  globalThis.crypto.getRandomValues(bytes);
  let out = '';
  for (const b of bytes) out += ALPHABET[b % ALPHABET.length];
  return prefix ? `${prefix}_${out}` : out;
}

/** Deterministic id generator for tests and reproducible imports. */
export function sequentialIds(prefix = 'id'): (kind?: string) => string {
  let n = 0;
  return (kind?: string) => `${kind ?? prefix}_${++n}`;
}

export type IdFactory = (kind?: string) => string;

export const randomIds: IdFactory = (kind) => createId(kind);

/** URL/file-system safe slug. */
export function slugify(input: string): string {
  const s = input
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ß/g, 'ss')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return s || 'untitled';
}
