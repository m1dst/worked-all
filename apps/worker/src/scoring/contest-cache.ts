/**
 * Compiled contests for scoring (005 T012). A contest is compiled from its rules and the reference
 * data in force (003 `refDataFor`), and cached per isolate by what produced it: the rules hash,
 * the engine version and the reference-data versions. A hit costs the two version queries only;
 * a miss also loads the country table (≈3.3 ms cold, cached by 003) and compiles.
 */
import { compileContest, ENGINE_VERSION, withSecrets, type CompiledContest, type Contest, type SecretScope } from '@worked-all/rules-engine';
import { loadSecretRows, scopesOf } from '../contests/secrets.js';
import { getContest, type ContestRow } from '../contests/store.js';
import { refDataFor, versionsInForce, type VersionsInForce } from '../refdata/contest-policy.js';
import type { RefStore } from '../refdata/d1-store.js';

export interface ScoringContest {
  row: ContestRow;
  cc: CompiledContest;
  versions: { country: string; lists: Record<string, string> };
  /** True when this call compiled the contest (not cached in this isolate). */
  fresh: boolean;
  rulesHash: string;
  engineVersion: string;
  uploadsCloseAt: number;
}

const cache = new Map<string, CompiledContest>();
const MAX_CACHED = 32;

const keyOf = (row: ContestRow, v: { country: string | null; lists: Record<string, string> }) =>
  `${ENGINE_VERSION}|${row.id}|${row.rules_hash}|${v.country}|${Object.keys(v.lists)
    .sort()
    .map((k) => `${k}=${v.lists[k]}`)
    .join(',')}`;

function versionsOf(cc: CompiledContest): { country: string; lists: Record<string, string> } {
  const lists: Record<string, string> = {};
  for (const name of Object.keys(cc.ref.lists).sort()) lists[name] = cc.ref.lists[name]!.version;
  return { country: cc.ref.countryVersion, lists };
}

/** The compiled contest at `at`, or null when the contest doesn't exist. Throws 003's RefdataError when no country file is applied. */
export async function compiledFor(store: RefStore, db: D1Database, contestId: string, at: number): Promise<ScoringContest | null> {
  const loaded = await getContest(db, contestId);
  if (!loaded) return null;
  return compiledFrom(store, loaded.row, loaded.contest, at);
}

/**
 * 023 (ADR-0024): a contest with secret bonuses is compiled with its stored secrets merged in (or
 * `secrets`, given explicitly, as an amendment's preview does). Their fingerprints join the cache key.
 */
export async function compiledFrom(
  store: RefStore,
  row: ContestRow,
  contest: Contest,
  at: number,
  known?: VersionsInForce,
  secrets?: readonly (SecretScope & { fingerprint: string })[],
): Promise<ScoringContest> {
  const v = known ?? (await versionsInForce(store, row.id, at));
  const scopes =
    secrets ??
    (contest.secretBonuses?.commitments.length
      ? (await loadSecretRows(store.db, row.id)).map((r) => ({ ...scopesOf([r])[0]!, fingerprint: r.fingerprint }))
      : []);
  const key = keyOf(row, v) + (scopes.length ? `|secrets=${scopes.map((s) => `${s.scope}:${s.fingerprint}`).join(',')}` : '');
  let cc = cache.get(key);
  const fresh = !cc;
  if (!cc) {
    cc = compileContest(withSecrets(contest, scopes), await refDataFor(store, row.id, at, v));
    if (cache.size >= MAX_CACHED) cache.delete(cache.keys().next().value!);
    cache.set(key, cc);
  }
  return { row, cc, versions: versionsOf(cc), fresh, rulesHash: row.rules_hash, engineVersion: ENGINE_VERSION, uploadsCloseAt: row.uploads_close_at };
}

/** For tests and benches: forget compiled contests (simulates a cold isolate). */
export function clearContestCache(): void {
  cache.clear();
}

export interface OpenContest {
  row: ContestRow;
  contest: Contest;
  /** The entrant's entry status, or null when not entered. */
  entryStatus: 'incomplete' | 'active' | 'withdrawn' | null;
}

/** Contests taking uploads: open, or closed with uploads not yet closed. With the entrant's entry status. */
export async function openContestsFor(db: D1Database, playerId: number, now: number): Promise<OpenContest[]> {
  const r = await db
    .prepare(
      `SELECT c.id, c.title, c.status, c.rules_json, c.rules_hash, c.starts_at, c.ends_at, c.uploads_close_at, e.status AS entry_status
         FROM contests c LEFT JOIN entries e ON e.contest_id = c.id AND e.player_id = ?1
        WHERE (c.status = 'open' OR c.status = 'closed') AND ?2 < c.uploads_close_at
        ORDER BY c.starts_at, c.id`,
    )
    .bind(playerId, now)
    .all<ContestRow & { entry_status: OpenContest['entryStatus'] }>();
  return r.results.map(({ entry_status, ...row }) => ({ row, contest: JSON.parse(row.rules_json) as Contest, entryStatus: entry_status ?? null }));
}
