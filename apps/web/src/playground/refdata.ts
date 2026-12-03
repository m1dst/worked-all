/**
 * The reference data the playground scores with (010 research R4; FR-009): the site's current
 * country file and the lists a signed-in entrant can already see. Shipped lists come with the
 * engine (score.ts adds them). Lists that aren't available (signed out, or the local playground)
 * can be typed in; typed members never leave the page (FR-017).
 *
 * Loaded once per page: a newer country file appearing later is used after a reload (spec edge
 * case), so one session's results are comparable.
 */
import type { CompiledCountryTable } from '@sdarc/radio-kit/dxcc';
import type { ListSnapshot } from '@worked-all/rules-engine';
import { SHIPPED_LISTS } from '@worked-all/refdata';
import { api } from '../lib/site.js';

export interface PlaygroundMeta {
  local: boolean;
  synthetic?: boolean;
  country: { version: string } | null;
  lists: { name: string; version: string }[];
  contests: { id: string; title: string; status: string }[];
}

export interface SiteRefData {
  local: boolean;
  synthetic: boolean;
  countryVersion: string | null;
  countryTable: CompiledCountryTable | null;
  /** Synced lists fetched for a signed-in entrant. */
  lists: ListSnapshot[];
  /** Synced lists the page can't read: typed members stand in for them. */
  unavailable: string[];
  contests: PlaygroundMeta['contests'];
}

/** The synced lists every installation has (003). */
const SYNCED = ['invited', 'members'];

let cached: Promise<SiteRefData> | null = null;

/** For tests. */
export function resetRefDataCache(): void {
  cached = null;
}

async function signedIn(): Promise<boolean> {
  try {
    return (await api.get<{ authenticated?: boolean }>('/auth/me')).authenticated === true;
  } catch {
    return false;
  }
}

async function load(): Promise<SiteRefData> {
  const meta = await api.get<PlaygroundMeta>('/playground');
  const table = meta.country ? (await api.get<{ table: CompiledCountryTable }>(`/refdata/country/${encodeURIComponent(meta.country.version)}`)).table : null;
  const synced = [...new Set([...SYNCED, ...meta.lists.map((l) => l.name)])].filter((n) => !Object.hasOwn(SHIPPED_LISTS, n)).sort();
  const lists: ListSnapshot[] = [];
  let unavailable = synced;
  if (!meta.local && (await signedIn())) {
    unavailable = [];
    for (const name of synced) {
      const v = meta.lists.find((l) => l.name === name)?.version;
      if (!v) continue;
      const rev = v.slice(v.lastIndexOf('@') + 1);
      try {
        lists.push(await api.get<ListSnapshot>(`/refdata/lists/${encodeURIComponent(name)}/${encodeURIComponent(rev)}`));
      } catch {
        unavailable.push(name);
      }
    }
  }
  return {
    local: meta.local,
    synthetic: meta.synthetic === true,
    countryVersion: meta.country?.version ?? null,
    countryTable: table,
    lists,
    unavailable,
    contests: meta.contests,
  };
}

/** The page's reference data, loaded once. */
export function loadRefData(): Promise<SiteRefData> {
  cached ??= load();
  cached.catch(() => {
    cached = null;
  });
  return cached;
}

const CALL = /^[A-Z0-9/]{3,20}$/;

/** Members typed into the page: one `CALL` or `CALL GROUP` per line (never sent anywhere). */
export function typedList(name: string, text: string): { list: ListSnapshot; errors: { line: number; text: string }[] } {
  const entries: ListSnapshot['entries'] = [];
  const errors: { line: number; text: string }[] = [];
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (!line) return;
    const [call, group, ...rest] = line.toUpperCase().split(/\s+/);
    if (!call || !CALL.test(call) || rest.length || (group !== undefined && !/^[A-Z0-9-]{1,40}$/.test(group))) {
      errors.push({ line: i + 1, text: raw.trim() });
      return;
    }
    entries.push(group ? { value: call, group } : { value: call });
  });
  return { list: { name, version: `${name}@typed`, entries }, errors };
}
