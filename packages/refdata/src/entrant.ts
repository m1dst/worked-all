/**
 * An entrant's list membership and group for the rules engine's `EntrantContext` (US3; FR-017).
 * The group comes from the first list named by the contest's entry rule that holds the callsign
 * with a group at the given time: members' entries carry no group, so an invited club's applies.
 */
import type { Contest, ListEntry, RefData } from '@worked-all/rules-engine';
import type { Epoch } from './types.js';

/**
 * List names in the order the value first mentions them. `keys` are the operators that name a list:
 * `inList` and `list` say the entrant should be on it; `notInList` (since 040's fix) that they
 * should not, which still needs their membership loaded.
 */
const POSITIVE = ['inList', 'list'];
const ANY = [...POSITIVE, 'notInList'];
function listsInOrder(v: unknown, keys: readonly string[], out: string[] = []): string[] {
  if (Array.isArray(v)) for (const x of v) listsInOrder(x, keys, out);
  else if (v && typeof v === 'object') {
    for (const [k, x] of Object.entries(v)) {
      if (keys.includes(k) && typeof x === 'string') {
        if (!out.includes(x)) out.push(x);
      } else listsInOrder(x, keys, out);
    }
  }
  return out;
}

const covers = (e: ListEntry, at: Epoch) => (e.validFrom ?? -Infinity) <= at && (e.validTo === undefined || at < e.validTo);

export function entrantContext(contest: Contest, ref: RefData, callsign: string, at: Epoch): { group: string | null; lists: string[] } {
  const order = [...listsInOrder(contest.entry, ANY), ...listsInOrder(contest, ANY)].filter((n, i, all) => all.indexOf(n) === i);
  // A group comes only from a list the entrant is meant to be on, never from one that excludes them.
  const grouping = new Set(listsInOrder(contest, POSITIVE));
  const lists: string[] = [];
  let group: string | null = null;
  for (const name of order) {
    const hits = (ref.lists[name]?.entries ?? []).filter((e) => e.value === callsign && covers(e, at));
    if (hits.length === 0) continue;
    lists.push(name);
    if (grouping.has(name)) group ??= hits.find((e) => e.group)?.group ?? null;
  }
  return { group, lists: lists.sort() };
}
