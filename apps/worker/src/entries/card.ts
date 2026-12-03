/**
 * Callsign Bingo cards in the Worker (011, ADR-0018). A card is a pure function of the contest's
 * frozen draw set, its seed, the entrant's callsign and the card definition, so storing it is a
 * cache for display and verification: written once on first need, read after. Aliases never change
 * a card (it is drawn for the registered callsign).
 */
import { bingoCard, bingoDefinition, type Contest } from '@worked-all/rules-engine';
import type { SeedFacts } from '../contests/seed.js';

/** A Bingo contest with no seed: published before 011, or a draft being scored by mistake. */
export class BingoSeedMissing extends Error {
  readonly code = 'BINGO_SEED_MISSING';
  constructor(contestId: string) {
    super(`Contest ${contestId} is a Bingo contest with no seed, so no card can be drawn. Publishing it creates one.`);
  }
}

/** The card drawn from the seed (no storage). */
export function drawCard(contest: Contest, seed: SeedFacts, callsign: string): string[] {
  return bingoCard(seed.members, { contest, bingo: bingoDefinition(contest) }, seed.seed, callsign);
}

export function putCardStmt(db: D1Database, contestId: string, playerId: number, callsign: string, targets: readonly string[]): D1PreparedStatement {
  return db
    .prepare('INSERT INTO bingo_cards (contest_id, player_id, callsign, targets) VALUES (?1, ?2, ?3, ?4) ON CONFLICT (contest_id, player_id) DO NOTHING')
    .bind(contestId, playerId, callsign, JSON.stringify(targets));
}

/**
 * The entrant's card for `contest`: the stored one, or drawn and stored now (one read; one write the
 * first time). Undefined for a contest without `bingo`. Throws BingoSeedMissing when unseeded.
 */
export async function cardFor(db: D1Database, contest: Contest, player: { playerId: number; callsign: string }): Promise<string[] | undefined> {
  if (!contest.bingo) return undefined;
  const row = await db
    .prepare(
      `SELECT s.seed, s.members, b.targets FROM contest_seeds s
         LEFT JOIN bingo_cards b ON b.contest_id = s.contest_id AND b.player_id = ?2
        WHERE s.contest_id = ?1`,
    )
    .bind(contest.id, player.playerId)
    .first<{ seed: string; members: string; targets: string | null }>();
  if (!row) throw new BingoSeedMissing(contest.id);
  if (row.targets) return JSON.parse(row.targets) as string[];
  const targets = drawCard(contest, { seed: row.seed, members: JSON.parse(row.members) as string[] }, player.callsign);
  await putCardStmt(db, contest.id, player.playerId, player.callsign, targets).run();
  return targets;
}

/** A stored card, or null when none has been written (public pages draw nothing themselves). */
export async function storedCard(db: D1Database, contestId: string, playerId: number): Promise<string[] | null> {
  const r = await db.prepare('SELECT targets FROM bingo_cards WHERE contest_id = ?1 AND player_id = ?2').bind(contestId, playerId).first<{ targets: string }>();
  return r ? (JSON.parse(r.targets) as string[]) : null;
}
