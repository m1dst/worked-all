/**
 * 028 (contracts/cli.md): the backfill of entries' home countries, for entries scored before the
 * score writer kept them (or after a country file changed one). Works out each entry's home entity
 * from the contest's country file in force and the entrant's registered callsign, exactly as the
 * score writer does; entries of withdrawn, suspended and deleted entrants are included.
 */
import { lookup } from '@sdarc/radio-kit/dxcc';
import type { RefStore } from '../refdata/d1-store.js';
import { compiledFor } from '../scoring/contest-cache.js';
import { bumpScoresStmt, bumpSiteStmt } from '../public/versions.js';

export interface HomeCountryChange {
  playerId: number;
  callsign: string;
  from: string | null;
  to: string | null;
}

export interface HomeCountryPlan {
  contest: string;
  /** Entries with no home country that get one. */
  set: number;
  /** Entries whose home country changes (including to none). */
  changed: number;
  /** Entries already right. */
  right: number;
  changes: HomeCountryChange[];
}

/** What the backfill would change in one contest; null when the contest doesn't exist. */
export async function planHomeCountries(db: D1Database, refStore: RefStore, contestId: string, now: number): Promise<HomeCountryPlan | null> {
  const sc = await compiledFor(refStore, db, contestId, now);
  if (!sc) return null;
  const rows = (
    await db
      .prepare('SELECT e.player_id, p.callsign, e.home_entity FROM entries e JOIN players p ON p.id = e.player_id WHERE e.contest_id = ?1 ORDER BY p.callsign')
      .bind(contestId)
      .all<{ player_id: number; callsign: string; home_entity: string | null }>()
  ).results;
  const plan: HomeCountryPlan = { contest: contestId, set: 0, changed: 0, right: 0, changes: [] };
  for (const r of rows) {
    const found = lookup(sc.cc.ref.countryTable, r.callsign);
    const to = found.kind === 'entity' ? found.entity.primaryPrefix : null;
    if (to === r.home_entity) plan.right++;
    else {
      if (r.home_entity === null) plan.set++;
      else plan.changed++;
      plan.changes.push({ playerId: r.player_id, callsign: r.callsign, from: r.home_entity, to });
    }
  }
  return plan;
}

/**
 * Statements applying a plan: only the changed entries (each guarded, so a concurrent score write
 * wins), then the contest's public version and the Hall of Fame's. Empty when nothing changes.
 */
export function applyHomeCountriesStmts(db: D1Database, plan: HomeCountryPlan, now: number): D1PreparedStatement[] {
  if (!plan.changes.length) return [];
  return [
    ...plan.changes.map((ch) =>
      db
        .prepare('UPDATE entries SET home_entity = ?3 WHERE contest_id = ?1 AND player_id = ?2 AND home_entity IS NOT ?3')
        .bind(plan.contest, ch.playerId, ch.to),
    ),
    bumpScoresStmt(db, plan.contest, now),
    bumpSiteStmt(db, 'hall-of-fame', now),
  ];
}
