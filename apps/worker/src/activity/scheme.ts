/**
 * 030 `GET /organiser/activity/schemes/:id` (contracts/http.md; US2): one scheme's figures and its
 * weeks, including members whose score went up (research R10a). One D1 batch; null for an unknown
 * or draft scheme. Also `…/nearly` (US5): who is 1 or 2 short of a whole set or a full card.
 */
import { CARD_FREE } from '@worked-all/rules-engine';
import { drawCard } from '../entries/card.js';
import { entityLabel, flagOf } from '../public/countries.js';
import type { RefStore } from '../refdata/d1-store.js';
import { compiledFor } from '../scoring/contest-cache.js';
import { schemeFigures, schemeWeeks, type SchemeFigures, type WeekRow } from './overview.js';

export interface SchemeView extends SchemeFigures {
  weeks: WeekRow[];
}

export async function activitySchemeView(db: D1Database, id: string, now: number): Promise<SchemeView | null> {
  const [contest, entries, weeks] = await db.batch([
    db.prepare("SELECT id, title, status, starts_at, ends_at, uploads_close_at FROM contests WHERE id = ?1 AND status <> 'draft'").bind(id),
    db
      .prepare(
        "SELECT COUNT(*) AS entrants, COUNT(e.first_upload_at) AS uploaded FROM entries e JOIN players p ON p.id = e.player_id AND p.status = 'active' WHERE e.status = 'active' AND e.contest_id = ?1",
      )
      .bind(id),
    db.prepare('SELECT contest_id, week, uploads, uploaders, accepted, removed, hand, improved FROM activity_weeks WHERE contest_id = ?1').bind(id),
  ]);
  const c = contest!.results[0] as Parameters<typeof schemeFigures>[0] | undefined;
  if (!c) return null;
  const rows = weeks!.results as Parameters<typeof schemeWeeks>[0];
  return { ...schemeFigures(c, entries!.results[0] as { entrants: number; uploaded: number }, rows, now), weeks: schemeWeeks(rows, c, now) };
}

/** US5: a member is "nearly there" when 1 or 2 short of a whole set or a full bingo card. */
export const NEARLY_THERE = 2;
const MAX_ITEMS = 20;

export interface NearItem {
  callsign: string;
  target: string;
  needed: number;
  missing: { label: string; flag?: string }[];
}

export interface Nearly {
  kind: 'sets' | 'none';
  items: NearItem[];
}

const NONE: Nearly = { kind: 'none', items: [] };

/**
 * Who's nearly there (research R10): how far each member is from the target comes from the board's
 * `scores`; what they still need from their own credits, read only for the (at most 20) near
 * members. Nothing is re-scored. Per-value sets and award levels aren't covered (no stored counts).
 * Null for an unknown or draft scheme.
 */
export async function nearlyThere(db: D1Database, store: RefStore, id: string, now: number): Promise<Nearly | null> {
  const known = await db.prepare("SELECT 1 AS x FROM contests WHERE id = ?1 AND status <> 'draft'").bind(id).first();
  if (!known) return null;
  const sc = await compiledFor(store, db, id, now);
  if (!sc) return null;
  const cc = sc.cc;
  const contest = cc.contest;
  const board = contest.leaderboards.find((b) => !b.hidden)?.id;
  if (!board) return NONE;
  const set = contest.bonuses?.find((b) => b.kind === 'completeSet' && !b.per);
  const members = cc.validSet?.members;
  // How many each member still needs: squares left on the card, or the set's size less what they hold.
  const [target, whole, needSql] = contest.bingo
    ? ['Full card', contest.bingo.size ** 2, "?3 - COALESCE(json_extract(s.breakdown_json, '$.squares'), 0)"]
    : set && members
      ? [set.label, members.size, '?3 - s.entities']
      : [null, 0, ''];
  if (!target) return NONE;
  const near = (
    await db
      .prepare(
        `SELECT * FROM (SELECT s.player_id AS id, p.callsign, ${needSql} AS needed
           FROM scores s JOIN players p ON p.id = s.player_id AND p.status = 'active'
          WHERE s.contest_id = ?1 AND s.board = ?2)
         WHERE needed BETWEEN 1 AND ?4 ORDER BY needed, callsign LIMIT ?5`,
      )
      .bind(id, board, whole, NEARLY_THERE, MAX_ITEMS)
      .all<{ id: number; callsign: string; needed: number }>()
  ).results;
  if (!near.length) return { kind: 'sets', items: [] };
  const ids = near.map((n) => n.id);
  const marks = (
    await db
      .prepare(
        `SELECT player_id AS id, json_extract(dims_json, '$.entity') AS e FROM credits
          WHERE contest_id = ?1 AND board = ?2 AND key NOT LIKE '#%' AND player_id IN (SELECT value FROM json_each(?3))`,
      )
      .bind(id, board, JSON.stringify(ids))
      .all<{ id: number; e: string }>()
  ).results;
  const held = new Map<number, Set<string>>();
  for (const m of marks) held.set(m.id, (held.get(m.id) ?? new Set()).add(String(m.e)));
  const item = (n: (typeof near)[number], wanted: string[]): NearItem => {
    const mine = held.get(n.id) ?? new Set();
    const missing = wanted.filter((e) => e !== CARD_FREE && !mine.has(e)).map((e) => ({ label: entityLabel(cc, e), ...flagOf(cc, e) }));
    return { callsign: n.callsign, target, needed: n.needed, missing: missing.sort((a, b) => a.label.localeCompare(b.label, 'en-GB')) };
  };
  if (!contest.bingo) {
    const all = [...members!].map(String);
    return { kind: 'sets', items: near.map((n) => item(n, all)) };
  }
  // Each near member's card: stored when drawn, otherwise drawn from the contest's seed.
  const [cards, seed] = await db.batch([
    db
      .prepare('SELECT player_id AS id, targets FROM bingo_cards WHERE contest_id = ?1 AND player_id IN (SELECT value FROM json_each(?2))')
      .bind(id, JSON.stringify(ids)),
    db.prepare('SELECT seed, members FROM contest_seeds WHERE contest_id = ?1').bind(id),
  ]);
  const stored = new Map((cards!.results as { id: number; targets: string }[]).map((c) => [c.id, JSON.parse(c.targets) as string[]]));
  const sd = seed!.results[0] as { seed: string; members: string } | undefined;
  return {
    kind: 'sets',
    items: near.map((n) => {
      const card = stored.get(n.id) ?? (sd ? drawCard(contest, { seed: sd.seed, members: JSON.parse(sd.members) as string[] }, n.callsign) : []);
      return item(n, card);
    }),
  };
}
