/**
 * Callsign Bingo on the site (011, contracts/http-ui-cli.md). The verifier's data (fingerprint, frozen
 * members, and the seed only once uploads close), the rules page's seed block, and an entrant's card:
 * publicly each square's target and, when marked, only the band (006 FR-014: never a worked call
 * or a time); for the entrant's own view, the marking contact too.
 */
import { cardLines, CARD_FREE, type CardLine, type Contest } from '@worked-all/rules-engine';
import { isoUtc } from '@sdarc/radio-kit/ham';
import { getSeed, isRevealed } from '../contests/seed.js';
import { drawCard } from '../entries/card.js';
import { contestRow } from './contest.js';

export interface CardsView {
  id: string;
  size: number;
  freeCentre: boolean;
  diagonals: boolean;
  members: string[];
  fingerprint: string;
  /** When the fingerprint was fixed (the first publish). */
  publishedAt: string;
  seed: string | null;
  revealsAt: string;
}

/** The verifier's data, or null for a draft, a contest without `bingo`, or one not yet seeded. */
export async function cardsView(db: D1Database, id: string, now: number): Promise<CardsView | null> {
  const r = await contestRow(db, id);
  const b = r?.contest.bingo;
  if (!r || !b) return null;
  const s = await getSeed(db, id);
  if (!s) return null;
  return {
    id,
    size: b.size,
    freeCentre: b.freeCentre === true,
    diagonals: b.diagonals !== false,
    members: JSON.parse(s.members) as string[],
    fingerprint: s.fingerprint,
    publishedAt: isoUtc(s.created_at),
    seed: isRevealed(r.uploads_close_at, now) ? s.seed : null,
    revealsAt: isoUtc(r.uploads_close_at),
  };
}

/** The rules page's Bingo block: the fingerprint always, the seed once uploads close. */
export async function rulesBingo(db: D1Database, contest: Contest, uploadsCloseAt: number, now: number) {
  if (!contest.bingo) return undefined;
  const s = await getSeed(db, contest.id);
  if (!s) return { fingerprint: null, seed: null, revealedAt: null };
  const revealed = isRevealed(uploadsCloseAt, now);
  return { fingerprint: s.fingerprint, seed: revealed ? s.seed : null, revealedAt: revealed ? isoUtc(uploadsCloseAt) : null };
}

export interface CardSquare<M> {
  row: number;
  column: number;
  target: string;
  label: string;
  free: boolean;
  marked: M | null;
}

export interface CardView<M> {
  size: number;
  squares: CardSquare<M>[];
  lines: CardLine[];
  fullHouse: boolean;
}

export type PublicMark = { band: string };
export type OwnMark = { band: string; call: string; at: string };

/**
 * An entrant's card on `board` (the contest's first visible board). The stored card, or the same
 * card drawn in memory when none is stored yet (cards are deterministic, so cached pages never go
 * stale). Null when the contest has no seed. `own` adds each mark's call and time.
 */
export async function cardView<O extends boolean>(
  db: D1Database,
  contest: Contest,
  player: { playerId: number; callsign: string },
  own: O,
): Promise<CardView<O extends true ? OwnMark : PublicMark> | null> {
  const b = contest.bingo;
  if (!b) return null;
  const board = contest.leaderboards.find((l) => !l.hidden)?.id;
  const [stored, seed] = await db.batch<Record<string, unknown>>([
    db.prepare('SELECT targets FROM bingo_cards WHERE contest_id = ?1 AND player_id = ?2').bind(contest.id, player.playerId),
    db.prepare('SELECT seed, members FROM contest_seeds WHERE contest_id = ?1').bind(contest.id),
  ]);
  const st = stored!.results[0] as { targets: string } | undefined;
  const sd = seed!.results[0] as { seed: string; members: string } | undefined;
  if (!st && !sd) return null;
  const targets = st
    ? (JSON.parse(st.targets) as string[])
    : drawCard(contest, { seed: sd!.seed, members: JSON.parse(sd!.members) as string[] }, player.callsign);
  const marks = (
    await db
      .prepare(
        `SELECT json_extract(c.dims_json, '$.entity') AS entity, c.call, c.qso_at, k.band
           FROM credits c LEFT JOIN contacts k ON k.player_id = c.player_id AND k.fingerprint = c.fingerprint
          WHERE c.contest_id = ?1 AND c.board = ?2 AND c.player_id = ?3`,
      )
      .bind(contest.id, board ?? '', player.playerId)
      .all<{ entity: string; call: string; qso_at: number; band: string | null }>()
  ).results;
  const byTarget = new Map(marks.map((m) => [String(m.entity), m]));
  const mark = (t: string) => {
    const m = byTarget.get(t);
    if (!m) return null;
    const band = m.band ?? '';
    return (own ? { band, call: m.call, at: isoUtc(m.qso_at) } : { band }) as O extends true ? OwnMark : PublicMark;
  };
  const marked = new Set(targets.filter((t) => t !== CARD_FREE && byTarget.has(t)));
  const squares = targets.map((t, i) => ({
    row: Math.floor(i / b.size) + 1,
    column: (i % b.size) + 1,
    target: t,
    label: t === CARD_FREE ? 'Free' : t,
    free: t === CARD_FREE,
    marked: t === CARD_FREE ? null : mark(t),
  }));
  // The free square counts only alongside a real mark (ADR-0018), as in scoring.
  const lines = marked.size ? cardLines(targets, marked, b.size, b.diagonals !== false) : [];
  return { size: b.size, squares, lines, fullHouse: marked.size === targets.filter((t) => t !== CARD_FREE).length };
}
