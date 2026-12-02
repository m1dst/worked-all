/**
 * "Why" answers for the organiser (SC-008): why a callsign resolves to a country (and whether that
 * changed between versions), and why a callsign is or isn't a member on a date.
 */
import { loadCompiledTable, lookup, type CompiledCountryTable, type LookupResult } from '@sdarc/radio-kit/dxcc';
import { memberAt, validateCallsign } from '@worked-all/refdata';
import type { RefStore } from '../../apps/worker/src/refdata/d1-store.js';

export interface WhyResult {
  ok: boolean;
  text: string;
  json: unknown;
}

const CONTINENT: Record<string, string> = { AF: 'Africa', AN: 'Antarctica', AS: 'Asia', EU: 'Europe', NA: 'North America', OC: 'Oceania', SA: 'South America' };
const day = (t: number) => (t <= 0 ? 'the start of recorded history' : new Date(t * 1000).toISOString().slice(0, 10));

function explainLookup(r: LookupResult): string {
  if (r.kind === 'none') return r.reason === 'maritime-mobile' ? 'maritime mobile (/MM): no country' : 'aeronautical mobile (/AM): no country';
  if (r.kind === 'unknown') return r.reason === 'invalid-callsign' ? 'not a valid callsign' : 'no prefix in the file matches it';
  const by = r.matchedBy === 'exact' ? `the exact-call entry =${r.matched}` : `the prefix ${r.matched}`;
  return `${r.entity.name} (${r.entity.primaryPrefix}), ${CONTINENT[r.continent] ?? r.continent}, CQ zone ${r.cqZone}, ITU zone ${r.ituZone}; decided by ${by}`;
}

/** Which entity, continent and zones `call` resolves to in each version, and what decided it. */
export async function countryWhy(store: RefStore, call: string, versions: string[]): Promise<WhyResult> {
  const ids = versions.length ? versions : [(await store.latestVersion())?.id].filter((x): x is string => !!x);
  if (ids.length === 0) return { ok: false, text: 'No country file is stored yet.', json: { error: 'no-version' } };
  const results: { version: string; result: LookupResult }[] = [];
  for (const id of ids) {
    const v = await store.getVersion(id, { compiled: true });
    if (!v) return { ok: false, text: `No stored country file ${id}. See: country versions`, json: { error: 'version-missing', version: id } };
    results.push({ version: id, result: lookup(loadCompiledTable(JSON.parse(v.compiledJson!) as CompiledCountryTable), call) });
  }
  const lines = results.map((r) => `${r.version}: ${call.toUpperCase()} is ${explainLookup(r.result)}`);
  let changed: boolean | undefined;
  if (results.length === 2) {
    const [a, b] = results.map((r) => r.result) as [LookupResult, LookupResult];
    const sig = (r: LookupResult) => (r.kind === 'entity' ? `${r.entity.primaryPrefix}|${r.continent}|${r.cqZone}|${r.ituZone}` : r.kind);
    changed = sig(a) !== sig(b);
    lines.push(changed ? 'Changed between these versions.' : 'Unchanged between these versions.');
  }
  return { ok: true, text: lines.join('\n'), json: { call: call.toUpperCase(), results, ...(changed === undefined ? {} : { changed }) } };
}

/** The membership periods of `call` in a list, what opened and closed each, and whether it is a member at `at`. */
export async function membersWhy(store: RefStore, call: string, at: number, list = 'members'): Promise<WhyResult> {
  const v = validateCallsign(call);
  if (!v) return { ok: false, text: `"${call}" is not a valid callsign.`, json: { error: 'invalid-callsign' } };
  const periods = await store.periods(list, v.base);
  const cause = async (by: string | null): Promise<string> => {
    if (!by) return '';
    const [kind, idText] = by.split(':');
    const id = Number(idText);
    if (kind === 'override') {
      const o = await store.getOverride(id);
      return o
        ? `organiser ${o.action === 'add' ? 'addition' : 'removal'} ${id} by ${o.author} on ${day(o.createdAt)}: "${o.reason}"${o.withdrawnAt ? ` (withdrawn ${day(o.withdrawnAt)})` : ''}`
        : by;
    }
    if (kind === 'sync' || kind === 'import') {
      const r = await store.getSyncRun(id);
      return r ? `${kind === 'import' ? 'import' : 'sheet sync'} run ${id} on ${day(r.startedAt)}` : by;
    }
    return by;
  };
  const rows = [];
  for (const p of periods) {
    if (p.validTo !== null && p.validTo <= p.validFrom) continue; // re-dated away
    rows.push({ group: p.grp || null, from: p.validFrom, to: p.validTo, openedBy: await cause(p.openedBy), closedBy: await cause(p.closedBy) });
  }
  const member = memberAt(periods, v.base, at);
  const lines = [`${v.base} is ${member ? '' : 'not '}a member of ${list} on ${day(at)}.`];
  if (v.base !== v.normalised) lines.push(`(${v.normalised} is stored as its base callsign ${v.base}.)`);
  if (rows.length === 0) lines.push(`${v.base} has never been on the ${list} list.`);
  for (const r of rows)
    lines.push(
      `  ${r.group ? `[${r.group}] ` : ''}from ${day(r.from)}${r.to === null ? ', still a member' : ` until ${day(r.to)}`}: opened by ${r.openedBy}${r.to === null ? '' : `; closed by ${r.closedBy}`}`,
    );
  return { ok: true, text: lines.join('\n'), json: { call: v.base, list, at, member, periods: rows } };
}
