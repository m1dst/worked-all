/**
 * Entrant context for the rules engine (004 FR-016, FR-023, research R8). Eligibility needs only the
 * entrant's own list membership, so the lists are read for this callsign alone (one indexed query),
 * never as whole snapshots, and the country table is never loaded.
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

/** `callsign`'s list periods in force at `now`, for every stored list (one indexed query). */
export const memberPeriodsSql = `SELECT list, value, grp, valid_from, valid_to FROM list_periods
  WHERE value = ?1 AND valid_from <= ?2 AND (valid_to IS NULL OR valid_to > ?2)`;

/** The lists `contest` uses, holding only `callsign`'s entries, from that callsign's periods in force. */
export function listsFromRows(contest: Contest, rows: readonly ListPeriodRow[], callsign: string): RefData['lists'] {
  const names = listsUsed(contest);
  const out: Record<string, ListSnapshot> = {};
  for (const name of names) out[name] = { name, version: 'live', entries: [] };
  for (const r of rows)
    if (out[r.list] && !Object.hasOwn(SHIPPED_LISTS, r.list))
      out[r.list]!.entries.push({
        value: r.value,
        ...(r.grp ? { group: r.grp } : {}),
        validFrom: r.valid_from,
        ...(r.valid_to !== null ? { validTo: r.valid_to } : {}),
      });
  for (const name of names.filter((n) => Object.hasOwn(SHIPPED_LISTS, n)))
    out[name]!.entries = shippedSnapshot(name).entries.filter((e) => e.value === callsign);
  return out;
}

/** The lists `contest` uses, holding only `callsign`'s entries in force at `now`. */
export async function listsFor(db: D1Database, contest: Contest, callsign: string, now: number): Promise<RefData['lists']> {
  const rows = await db.prepare(memberPeriodsSql).bind(callsign, now).all<ListPeriodRow>();
  return listsFromRows(contest, rows.results, callsign);
}

/** Group and list membership as 003's entrant context derives them (first list in the entry rule that gives a group). */
export function listContext(contest: Contest, lists: RefData['lists'], callsign: string, now: number): { group: string | null; lists: string[] } {
  return entrantContext(contest, { lists, countryVersion: '', countryTable: undefined as never }, callsign, now);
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
  return contextFrom(contest, f, await listsFor(db, contest, f.callsign, now), now, card);
}

/** `buildContext` from lists (`listsFromRows`) and the card already loaded. */
export function contextFrom(contest: Contest, f: EntryFacts, lists: RefData['lists'], now: number, card?: string[]): EntrantContext {
  return {
    entrantId: String(f.playerId),
    callsign: f.callsign,
    aliases: f.aliases,
    group: f.grp,
    declarations: f.declarations,
    lists: listContext(contest, lists, f.callsign, now).lists,
    firstUploadAt: f.firstUploadAt,
    ...(card ? { card } : {}),
  };
}
