/**
 * Entrant context for the rules engine (004 FR-016, FR-023, research R8). Eligibility needs only the
 * entrant's own list membership, so the lists are read for the entrant's callsigns alone (the primary
 * and, since 040, the approved aliases; one query), never as whole snapshots, and the country table
 * is never loaded.
 */
import type { Contest, EntrantContext, ListSnapshot, RefData } from '@worked-all/rules-engine';
import { entrantContext, listsUsed, SHIPPED_LISTS, shippedSnapshot } from '@worked-all/refdata';
import { cardFor, drawCard } from './card.js';
import type { SeedFacts } from '../contests/seed.js';

export interface ListPeriodRow {
  list: string;
  value: string;
  grp: string;
  valid_from: number;
  valid_to: number | null;
}

/**
 * 040 (research R5): the callsigns whose list entries count for an entrant, in the order that decides
 * the group: the primary, then the approved aliases alphabetically.
 */
export function heldInOrder(callsign: string, aliases: readonly string[]): string[] {
  return [callsign, ...[...new Set(aliases)].filter((a) => a !== callsign).sort()];
}

/**
 * The list periods in force at `now` (?2) for the primary callsign (?1) and the approved aliases of
 * player ?3, for every stored list (one query).
 */
export const memberPeriodsSql = `SELECT list, value, grp, valid_from, valid_to FROM list_periods
  WHERE value IN (SELECT ?1 UNION SELECT callsign FROM player_aliases WHERE player_id = ?3 AND status = 'approved')
    AND valid_from <= ?2 AND (valid_to IS NULL OR valid_to > ?2)`;

/** The lists `contest` uses, holding only the entries of `held` (`heldInOrder`), from their periods in force. */
export function listsFromRows(contest: Contest, rows: readonly ListPeriodRow[], held: readonly string[]): RefData['lists'] {
  const names = listsUsed(contest);
  const mine = new Set(held);
  const out: Record<string, ListSnapshot> = {};
  for (const name of names) out[name] = { name, version: 'live', entries: [] };
  for (const r of rows)
    if (out[r.list] && !Object.hasOwn(SHIPPED_LISTS, r.list) && mine.has(r.value))
      out[r.list]!.entries.push({
        value: r.value,
        ...(r.grp ? { group: r.grp } : {}),
        validFrom: r.valid_from,
        ...(r.valid_to !== null ? { validTo: r.valid_to } : {}),
      });
  for (const name of names.filter((n) => Object.hasOwn(SHIPPED_LISTS, n))) out[name]!.entries = shippedSnapshot(name).entries.filter((e) => mine.has(e.value));
  return out;
}

/** The entrant whose lists are read: `aliases` are the approved ones (any order). */
export interface ListHolder {
  playerId: number | null;
  callsign: string;
  aliases: readonly string[];
}

/** The lists `contest` uses, holding only the entrant's entries (any approved callsign) in force at `now`. */
export async function listsFor(db: D1Database, contest: Contest, who: ListHolder, now: number): Promise<RefData['lists']> {
  const rows = await db
    .prepare(memberPeriodsSql)
    .bind(who.callsign, now, who.playerId ?? 0)
    .all<ListPeriodRow>();
  return listsFromRows(contest, rows.results, heldInOrder(who.callsign, who.aliases));
}

/**
 * Group and list membership (003's entrant context, per callsign). `lists` is the union over every
 * held callsign; the group comes from the first callsign in `held` order that has a grouped entry,
 * walking the rule's lists in order within it, so the primary decides across lists (040 R5).
 */
export function listContext(contest: Contest, lists: RefData['lists'], held: readonly string[], now: number): { group: string | null; lists: string[] } {
  const ref = { lists, countryVersion: '', countryTable: undefined as never };
  const names = new Set<string>();
  let group: string | null = null;
  for (const callsign of held) {
    const r = entrantContext(contest, ref, callsign, now);
    for (const n of r.lists) names.add(n);
    group ??= r.group;
  }
  return { group, lists: [...names].sort() };
}

export interface EntryFacts {
  playerId: number;
  callsign: string;
  aliases: string[];
  grp: string | null;
  declarations: Record<string, string>;
  firstUploadAt: number | null;
}

/**
 * The engine's view of an entrant in a contest (FR-023): exactly these fields, plus the Bingo card
 * for a Bingo contest (011: stored once on first need; BINGO_SEED_MISSING when unseeded).
 */
export async function buildContext(db: D1Database, contest: Contest, f: EntryFacts, now: number, opts: { cardSeed?: SeedFacts } = {}): Promise<EntrantContext> {
  // A given seed (previews) draws the card in memory and writes nothing.
  const card = contest.bingo && opts.cardSeed ? drawCard(contest, opts.cardSeed, f.callsign) : await cardFor(db, contest, f);
  return contextFrom(contest, f, await listsFor(db, contest, f, now), now, card);
}

/** `buildContext` from lists (`listsFromRows`) and the card already loaded. */
export function contextFrom(contest: Contest, f: EntryFacts, lists: RefData['lists'], now: number, card?: string[]): EntrantContext {
  return {
    entrantId: String(f.playerId),
    callsign: f.callsign,
    aliases: f.aliases,
    group: f.grp,
    declarations: f.declarations,
    lists: listContext(contest, lists, heldInOrder(f.callsign, f.aliases), now).lists,
    firstUploadAt: f.firstUploadAt,
    ...(card ? { card } : {}),
  };
}
