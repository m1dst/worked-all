/**
 * Callsign Bingo seeds (011, ADR-0018, research R4). A Bingo contest gets one seed when it is first
 * published: 32 hex characters from the platform's secure random source, frozen with the draw set
 * and a public fingerprint in the same batch as the publish. The seed stays secret until uploads
 * close; then anyone can recompute every card. A seed is never replaced (the table refuses updates,
 * and creation is insert-if-absent).
 */
import { sha256Hex, toHex } from '@sdarc/radio-kit/ham';
import { bingoDrawSet, type Contest, type RefData } from '@worked-all/rules-engine';
import { assembleRefData } from '@worked-all/refdata';
import { listSnapshot, refDataFor, versionsInForce } from '../refdata/contest-policy.js';
import type { RefStore } from '../refdata/d1-store.js';

export interface SeedRow {
  contest_id: string;
  seed: string;
  members: string;
  fingerprint: string;
  created_at: number;
}

/** What a card needs: the seed and the frozen draw set. */
export interface SeedFacts {
  seed: string;
  members: string[];
}

/** SHA-256 of `worked-all-bingo-seed|<id>|<seed>|<members JSON>`: published before the seed is. */
export function seedFingerprint(contestId: string, seed: string, members: readonly string[]): Promise<string> {
  return sha256Hex(`worked-all-bingo-seed|${contestId}|${seed}|${JSON.stringify(members)}`);
}

/** A new seed: 16 bytes from the secure random source, as 32 lower-case hex characters. */
export function newSeed(): string {
  return toHex(crypto.getRandomValues(new Uint8Array(16)));
}

/**
 * The reference data the draw set reads: the country table only for a country-file filter (so a
 * contest of prefix initials, values or a list can be seeded before any country file is applied).
 */
export async function drawSetRef(store: RefStore, contest: Contest, at: number): Promise<RefData> {
  const vs = contest.entity.validSet;
  if (vs && 'countryFile' in vs) return refDataFor(store, contest.id, at);
  const v = await versionsInForce(store, contest.id, at);
  const lists = await Promise.all(Object.values(v.lists).map((lv) => listSnapshot(store, lv)));
  return assembleRefData({ countryTable: { entities: [] } as unknown as RefData['countryTable'], countryVersion: v.country ?? 'none', lists });
}

/**
 * The statement creating `contest`'s seed if it has none (for the publish batch, after the contest
 * row). Null for a contest without `bingo`. The draw set is frozen from the reference data in force.
 */
export async function seedStatement(db: D1Database, store: RefStore, contest: Contest, now: number): Promise<D1PreparedStatement | null> {
  if (!contest.bingo) return null;
  const members = bingoDrawSet(contest, await drawSetRef(store, contest, now));
  const seed = newSeed();
  return db
    .prepare('INSERT INTO contest_seeds (contest_id, seed, members, fingerprint, created_at) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT (contest_id) DO NOTHING')
    .bind(contest.id, seed, JSON.stringify(members), await seedFingerprint(contest.id, seed, members), now);
}

export async function getSeed(db: D1Database, contestId: string): Promise<SeedRow | null> {
  return db.prepare('SELECT contest_id, seed, members, fingerprint, created_at FROM contest_seeds WHERE contest_id = ?1').bind(contestId).first<SeedRow>();
}

/** The seed once uploads have closed (`now ≥ uploads_close_at`), else null. Never call this to show a seed any other way. */
export async function revealedSeed(db: D1Database, contestId: string, now: number): Promise<string | null> {
  const r = await db
    .prepare('SELECT s.seed FROM contest_seeds s JOIN contests c ON c.id = s.contest_id WHERE s.contest_id = ?1 AND ?2 >= c.uploads_close_at')
    .bind(contestId, now)
    .first<{ seed: string }>();
  return r?.seed ?? null;
}

/** Whether the seed is public at `now`: the "revealed" flag in cache versions (research R4). */
export function isRevealed(uploadsCloseAt: number, now: number): boolean {
  return now >= uploadsCloseAt;
}
