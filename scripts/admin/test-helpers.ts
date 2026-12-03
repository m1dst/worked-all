/**
 * Shared set-up for the admin command tests in workerd: an in-memory file system and a context
 * over the test D1. Synthetic data only.
 */
import { env } from 'cloudflare:test';
import type { AdminContext, AdminFiles } from './context.js';

/** Every shipped preset by id, bundled at build time (012: the scheme library too). */
const shipped = import.meta.glob('../../contests/presets/*.json', { eager: true, import: 'default' }) as Record<string, unknown>;
export const PRESETS: Record<string, unknown> = Object.fromEntries(
  Object.entries(shipped).map(([path, doc]) => [
    path
      .split('/')
      .pop()!
      .replace(/[.]json$/, ''),
    doc,
  ]),
);

export interface MemFiles extends AdminFiles {
  store: Map<string, string | Uint8Array>;
}

/** Files in memory; paths under `public/` play the part of files git doesn't ignore. */
export function memFiles(initial: Record<string, string> = {}): MemFiles {
  const store = new Map<string, string | Uint8Array>(Object.entries(initial));
  return {
    store,
    exists: (p) => store.has(p),
    isPrivate: async (p) => !p.startsWith('public/'),
    write: async (p, text) => void store.set(p, text),
    readPreset: async (id) => (PRESETS[id] ? JSON.stringify(PRESETS[id]) : null),
    list: async (p) => [...store.keys()].filter((k) => k === p || k.startsWith(p.endsWith('/') ? p : `${p}/`)).sort(),
    readBytes: async (p) => {
      const v = store.get(p);
      if (v === undefined) throw new Error(`no file ${p}`);
      return typeof v === 'string' ? new TextEncoder().encode(v) : v;
    },
  };
}

export function adminContext(now: number, over: Partial<AdminContext> = {}): AdminContext {
  const files = over.files ?? memFiles();
  return {
    db: env.DB,
    now,
    actor: 'organiser:test',
    environment: 'local',
    database: 'worked-all-test',
    files,
    readFile: async (p) => {
      const mem = files as Partial<MemFiles>;
      const v = mem.store?.get(p);
      if (v === undefined) throw new Error(`ENOENT: ${p}`);
      return typeof v === 'string' ? v : new TextDecoder().decode(v);
    },
    fetch: (() => Promise.reject(new Error('offline'))) as unknown as typeof fetch,
    ...over,
  };
}
