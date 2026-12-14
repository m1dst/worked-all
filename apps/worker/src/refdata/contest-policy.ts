/**
 * Contests' reference-data policies (research R11, contracts/refdata-api.md). Features 007/008
 * call `registerContest` when a contest is created, amended or opened, and `assertCanOpen` before
 * opening it. The scheduled job freezes each contest when its uploads close (jobs.ts).
 */
import type { Contest } from '@worked-all/rules-engine';
import { loadCompiledTable, type CompiledCountryTable, type CountryTable } from '@sdarc/radio-kit/dxcc';
import type { RefData } from '@worked-all/rules-engine';
import {
  assembleRefData,
  hasShippedVersion,
  keyOf,
  listsUsed,
  RefdataError,
  SHIPPED_LISTS,
  shippedSnapshot,
  snapshotAt,
  uploadsCloseAt,
  type ContestRefPolicy,
  type ListPolicy,
  type ListSnapshot,
} from '@worked-all/refdata';
import type { AppliedRow, RefStore } from './d1-store.js';

export interface RegisterInput {
  contest: Contest;
  status: ContestRefPolicy['status'];
  now: number;
}

/** The version string the engine sees for a list now (`<name>@<revision>`, or a shipped list's `<name>@<version>`), or null. */
export async function currentListVersion(store: RefStore, name: string): Promise<string | null> {
  const shipped = SHIPPED_LISTS[name];
  if (shipped) return `${name}@${shipped.version}`;
  const row = await store.getList(name);
  return row ? `${name}@${row.revision}` : null;
}

function splitVersion(version: string): { name: string; n: number } {
  const at = version.lastIndexOf('@');
  return { name: version.slice(0, at), n: Number(version.slice(at + 1)) };
}

/** True when a recorded list version can be rebuilt by this installation. */
export async function listVersionExists(store: RefStore, version: string): Promise<boolean> {
  const { name, n } = splitVersion(version);
  if (SHIPPED_LISTS[name]) return hasShippedVersion(version);
  const row = await store.getList(name);
  return !!row && Number.isInteger(n) && n >= 0 && n <= row.revision;
}

/** Creates or amends a contest's policy; when it is (or becomes) open, records the versions in force. */
export async function registerContest(store: RefStore, input: RegisterInput): Promise<ContestRefPolicy> {
  const { contest, status, now } = input;
  const existing = await store.getPolicy(contest.id);
  if (existing?.frozenAt != null)
    throw new RefdataError(
      'REFDATA_FROZEN',
      `Contest ${contest.id}'s reference data is frozen (uploads closed); changes after close are adjustments (feature 007).`,
    );

  const rd = contest.referenceData ?? {};
  const countryPolicy = rd.countryFile ?? 'follow';
  if (countryPolicy === 'pinned' && !rd.countryFileVersion)
    throw new RefdataError('REFDATA_INVALID', `Contest ${contest.id} pins the country file but names no version (referenceData.countryFileVersion).`);

  const listPolicies: Record<string, ListPolicy> = {};
  for (const name of listsUsed(contest)) {
    const version = await currentListVersion(store, name);
    if (version === null) throw new RefdataError('REFDATA_LIST_NOT_FOUND', `Contest ${contest.id} uses list "${name}", which this installation doesn't have.`);
    const keep = existing?.listPolicies[name];
    listPolicies[name] =
      rd.lists?.[name] === 'pinned' ? { policy: 'pinned', version: keep?.policy === 'pinned' ? keep.version : version } : { policy: 'follow' };
  }

  const policy: ContestRefPolicy = {
    contestId: contest.id,
    countryPolicy,
    pinnedVersion: countryPolicy === 'pinned' ? rd.countryFileVersion! : null,
    membershipAt: contest.entry.membershipAt ?? 'qso',
    listPolicies,
    uploadsCloseAt: uploadsCloseAt(contest),
    status,
    frozenAt: null,
  };

  const writes = [store.upsertPolicyStmt(policy)];
  const opening = status === 'open' && (await store.applied(contest.id)).length === 0;
  if (status === 'open') await checkVersions(store, policy);
  if (opening) {
    const country = policy.pinnedVersion ?? (await store.latestVersion())?.id ?? null;
    if (country) writes.push(store.appliedStmt({ contestId: contest.id, kind: 'country', name: 'country', version: country, appliedAt: now }));
    for (const [name, p] of Object.entries(listPolicies)) {
      writes.push(
        store.appliedStmt({
          contestId: contest.id,
          kind: 'list',
          name,
          version: p.policy === 'pinned' ? p.version : (await currentListVersion(store, name))!,
          appliedAt: now,
        }),
      );
    }
  }
  await store.batch(writes);
  return policy;
}

async function checkVersions(store: RefStore, p: ContestRefPolicy): Promise<void> {
  if (p.countryPolicy === 'pinned' && !(await store.getVersion(p.pinnedVersion!))) {
    throw new RefdataError(
      'REFDATA_VERSION_MISSING',
      `Contest ${p.contestId} is pinned to country file ${p.pinnedVersion}, which this installation doesn't hold. Import it first (npm run refdata -- country import <file>).`,
    );
  }
  for (const [name, lp] of Object.entries(p.listPolicies)) {
    if (lp.policy === 'pinned' && !(await listVersionExists(store, lp.version))) {
      throw new RefdataError('REFDATA_VERSION_MISSING', `Contest ${p.contestId} is pinned to ${lp.version} of list "${name}", which doesn't exist.`);
    }
  }
}

/** Throws REFDATA_VERSION_MISSING if the contest can't open with the versions it is pinned to (FR-005). */
export async function assertCanOpen(store: RefStore, contestId: string): Promise<void> {
  const p = await store.getPolicy(contestId);
  if (!p) throw new RefdataError('REFDATA_NOT_FOUND', `No reference-data policy is registered for contest ${contestId}.`);
  await checkVersions(store, p);
}

export interface VersionsInForce {
  /** Country-file version id, or null when none had been applied yet. */
  country: string | null;
  /** `<name>@<revision>` (or shipped `<name>@<version>`) for each list the contest uses. */
  lists: Record<string, string>;
  /** The instant the versions were taken at (a frozen contest's freeze time if earlier). */
  at: number;
}

/**
 * The reference-data versions a contest was scored with at `at` (FR-031): for each kind and name,
 * the latest version applied at or before `at`. Pinned versions win; a frozen contest never moves
 * past the versions in force when its uploads closed (FR-006).
 */
export async function versionsInForce(store: RefStore, contestId: string, at: number): Promise<VersionsInForce> {
  const p = await store.getPolicy(contestId);
  if (!p) throw new RefdataError('REFDATA_NOT_FOUND', `No reference-data policy is registered for contest ${contestId}.`);
  const applied = await store.applied(contestId);
  const current: Record<string, string | null> = {};
  for (const name of Object.keys(p.listPolicies)) current[name] = await currentListVersion(store, name);
  return versionsFrom(p, applied, (name) => current[name] ?? null, at);
}

/** `versionsInForce` from rows already loaded: the policy, its applied versions (in order) and the lists' current versions. */
export function versionsFrom(
  p: ContestRefPolicy,
  appliedAll: readonly AppliedRow[],
  currentList: (name: string) => string | null,
  at: number,
): VersionsInForce {
  const t = p.frozenAt != null ? Math.min(at, p.frozenAt) : at;
  const applied = appliedAll.filter((a) => a.appliedAt <= t);
  const latest = (kind: 'country' | 'list', name: string) => applied.filter((a) => a.kind === kind && a.name === name).at(-1)?.version ?? null;
  const lists: Record<string, string> = {};
  for (const [name, lp] of Object.entries(p.listPolicies)) {
    const v = lp.policy === 'pinned' ? lp.version : (latest('list', name) ?? currentList(name));
    if (v) lists[name] = v;
  }
  return { country: p.countryPolicy === 'pinned' ? p.pinnedVersion : latest('country', 'country'), lists, at: t };
}

/**
 * The versions an unregistered rules document would use now (008 previews and `contest rules`):
 * its pinned country file or the latest, and each list it uses at its current revision.
 */
export async function currentVersionsFor(store: RefStore, contest: Contest, at: number): Promise<VersionsInForce> {
  const rd = contest.referenceData ?? {};
  const country = rd.countryFile === 'pinned' && rd.countryFileVersion ? rd.countryFileVersion : ((await store.latestVersion())?.id ?? null);
  const lists: Record<string, string> = {};
  for (const name of listsUsed(contest)) {
    const v = await currentListVersion(store, name);
    if (v === null) throw new RefdataError('REFDATA_LIST_NOT_FOUND', `Contest ${contest.id} uses list "${name}", which this installation doesn't have.`);
    lists[name] = v;
  }
  return { country, lists, at };
}

/** A list's current version from its `lists` row revision (shipped lists by their file version). */
export function listVersionFrom(name: string, revision: number | undefined): string | null {
  const shipped = SHIPPED_LISTS[name];
  if (shipped) return `${name}@${shipped.version}`;
  return revision === undefined ? null : `${name}@${revision}`;
}

/**
 * Compiled country tables, cached per isolate by version id and file hash (a version's table never
 * changes; the hash also guards a version pruned and imported again). Loading one costs ≈3.3 ms.
 */
const tableCache = new Map<string, CountryTable>();

/** For benches and tests: forget loaded country tables (simulates a cold isolate). */
export function clearCountryTableCache(): void {
  tableCache.clear();
  recentlyChecked.clear();
}

/** Tables checked against the database in the last few seconds, by version id (one request touching several contests checks once). */
const recentlyChecked = new Map<string, { table: CountryTable; at: number }>();
const RECHECK_MS = 10_000;

async function countryTable(store: RefStore, id: string): Promise<CountryTable> {
  const recent = recentlyChecked.get(id);
  if (recent && Date.now() - recent.at < RECHECK_MS) return recent.table;
  // No table for this version in the isolate (a cold start): the compiled table is needed anyway,
  // so read it with the version row in one query rather than checking the hash first.
  const held = [...tableCache.keys()].some((k) => k.startsWith(`${id}:`));
  const meta = await store.getVersion(id, { compiled: !held });
  if (!meta) throw new RefdataError('REFDATA_VERSION_MISSING', `Country file ${id} isn't held by this installation.`);
  const key = `${id}:${meta.sha256}`;
  let table = tableCache.get(key);
  if (!table) {
    const v = meta.compiledJson !== undefined ? meta : (await store.getVersion(id, { compiled: true }))!;
    table = loadCompiledTable(JSON.parse(v.compiledJson!) as CompiledCountryTable);
    tableCache.set(key, table);
  }
  recentlyChecked.set(id, { table, at: Date.now() });
  return table;
}

/**
 * The newest applied country file's table, or null when none is held: for working out a home country
 * from a callsign where no entry records one (the Hall of Fame's archived winners). Cached as above.
 */
export async function latestCountryTable(store: RefStore): Promise<CountryTable | null> {
  const v = await store.latestVersion();
  return v ? countryTable(store, v.id) : null;
}

/**
 * List snapshots, cached per isolate by version: a stored list's revision `n` is rebuilt from the
 * periods opened at or before `n` (FR-032), so it never changes once taken.
 */
const listCache = new Map<string, ListSnapshot>();
const MAX_LISTS = 32;

export function clearListSnapshotCache(): void {
  listCache.clear();
}

/** A list snapshot at a recorded version: shipped lists from their files, others from their periods. */
export async function listSnapshot(store: RefStore, version: string): Promise<ListSnapshot> {
  const { name, n } = splitVersion(version);
  if (SHIPPED_LISTS[name]) return shippedSnapshot(name, n);
  const hit = listCache.get(version);
  if (hit) return hit;
  const snap = snapshotAt(name, await store.periods(name), n);
  if (listCache.size >= MAX_LISTS) listCache.delete(listCache.keys().next().value!);
  listCache.set(version, snap);
  return snap;
}

/**
 * Loads, in one query, every stored list version that `versions` (several contests' versions in
 * force) need and the cache doesn't hold, so compiling those contests one by one reads no more lists
 * (011: the order contests compile in no longer decides how many list queries an upload costs).
 */
export async function preloadLists(store: RefStore, versions: readonly VersionsInForce[]): Promise<void> {
  const missing = [...new Set(versions.flatMap((v) => Object.values(v.lists)))].filter((lv) => !SHIPPED_LISTS[splitVersion(lv).name] && !listCache.has(lv));
  if (!missing.length) return;
  const periods = await store.periodsOf([...new Set(missing.map((lv) => splitVersion(lv).name))]);
  for (const lv of missing) {
    const { name, n } = splitVersion(lv);
    if (listCache.size >= MAX_LISTS) listCache.delete(listCache.keys().next().value!);
    listCache.set(lv, snapshotAt(name, periods.get(name) ?? [], n));
  }
}

/** The engine's reference snapshot for a contest at `at` (FR-030), built from the recorded versions. */
export async function refDataFor(store: RefStore, contestId: string, at: number, known?: VersionsInForce): Promise<RefData> {
  const v = known ?? (await versionsInForce(store, contestId, at));
  if (!v.country) throw new RefdataError('REFDATA_VERSION_MISSING', `Contest ${contestId} has no country file applied yet.`);
  // Stored lists not yet cached are read in one query; shipped and cached ones cost nothing.
  const missing = Object.values(v.lists).filter((lv) => {
    const { name } = splitVersion(lv);
    return !SHIPPED_LISTS[name] && !listCache.has(lv);
  });
  if (missing.length) {
    const periods = await store.periodsOf([...new Set(missing.map((lv) => splitVersion(lv).name))]);
    for (const lv of missing) {
      const { name, n } = splitVersion(lv);
      if (listCache.size >= MAX_LISTS) listCache.delete(listCache.keys().next().value!);
      listCache.set(lv, snapshotAt(name, periods.get(name) ?? [], n));
    }
  }
  const lists = await Promise.all(Object.values(v.lists).map((lv) => listSnapshot(store, lv)));
  return assembleRefData({ countryTable: await countryTable(store, v.country), countryVersion: v.country, lists });
}

/** List sizes for public pages (FR-019 allows sizes): current members of each list. */
export async function listSizes(store: RefStore): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  for (const l of await store.listLists()) out[l.name] = await store.countOpen(l.name);
  for (const l of Object.values(SHIPPED_LISTS)) out[l.name] = l.entries.length;
  return out;
}

/** A list's members at `at` (signed-in entrants and the organiser only, FR-019; enforced by 004/006). */
export async function listMembersAt(store: RefStore, list: string, at: number): Promise<{ value: string; group?: string }[]> {
  if (SHIPPED_LISTS[list]) return shippedSnapshot(list).entries.map((e) => (e.group ? { value: e.value, group: e.group } : { value: e.value }));
  if (!(await store.getList(list))) throw new RefdataError('REFDATA_LIST_NOT_FOUND', `No list "${list}".`);
  const seen = new Set<string>();
  const out: { value: string; group?: string }[] = [];
  for (const p of await store.periods(list)) {
    if (!(p.validFrom <= at && (p.validTo === null || at < p.validTo))) continue;
    const k = keyOf(p.value, p.grp);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(p.grp ? { value: p.value, group: p.grp } : { value: p.value });
  }
  return out;
}
