/**
 * Shared set-up for the admin command tests in workerd: an in-memory file system and a context
 * over the test D1. Synthetic data only.
 */
import { env } from 'cloudflare:test';
import bingo2028 from '../../contests/presets/bingo-2028.json';
import monthly2028 from '../../contests/presets/monthly-2028.json';
import ukei2018 from '../../contests/presets/ukei-2018.json';
import wae2027 from '../../contests/presets/wae-2027.json';
import type { AdminContext, AdminFiles } from './context.js';

export const PRESETS: Record<string, unknown> = { 'wae-2027': wae2027, 'ukei-2018': ukei2018, 'bingo-2028': bingo2028, 'monthly-2028': monthly2028 };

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
