/** 005 T010: winner merging is order-independent, and the SQL upsert agrees with it. */
import { env } from 'cloudflare:test';
import fc from 'fast-check';
import { beforeEach, describe, expect, it } from 'vitest';
import type { CandidateCredit } from '@worked-all/rules-engine';
import {
  applyDiffStmts,
  decodeWinners,
  diffWinners,
  encodeWinners,
  mergeWinners,
  storedWinners,
  upsertWinnersStmt,
  type Winners,
} from '../../src/scoring/winners.js';
import { resetDb } from '../helpers.js';

const db = () => env.DB;
const C = 'wae-2027';
let player = 0;

const cand = (key: string, qsoAt: number, fingerprint: string, over: Partial<CandidateCredit> = {}): CandidateCredit => ({
  board: 'main',
  key,
  qsoAt,
  fingerprint,
  call: `DL${fingerprint}`,
  points: 1,
  dims: { entity: key, band: '20m' },
  ...over,
});

const arbCandidate = fc
  .record({
    board: fc.constantFrom('main', 'cw'),
    key: fc.constantFrom('DL', 'F', 'G', 'I', 'EA'),
    qsoAt: fc.integer({ min: 0, max: 5 }),
    fp: fc.constantFrom('a', 'b', 'c', 'd', 'e', 'f'),
  })
  .map(({ board, key, qsoAt, fp }) => cand(key, qsoAt, fp, { board, points: board === 'cw' ? 2 : 1 }));

const sorted = (w: Winners) => [...w.entries()].sort(([a], [b]) => (a < b ? -1 : 1));

beforeEach(async () => {
  await resetDb();
  await db()
    .prepare(
      "INSERT INTO contests (id, title, status, rules_json, rules_hash, starts_at, ends_at, uploads_close_at, created_at, updated_at) VALUES (?1, 'T', 'open', '{}', 'h', 0, 1, 2, 0, 0)",
    )
    .bind(C)
    .run();
  await db().prepare("INSERT INTO players (callsign, status, created_at, updated_at) VALUES ('G4OED', 'active', 0, 0)").run();
  player = (await db().prepare("SELECT id FROM players WHERE callsign = 'G4OED'").first<{ id: number }>())!.id;
});

describe('mergeWinners', () => {
  it('keeps the earliest contact per board and key, then the smaller fingerprint', () => {
    const w = mergeWinners(new Map(), [cand('DL', 5, 'b'), cand('DL', 3, 'z'), cand('DL', 3, 'c'), cand('F', 1, 'a'), cand('DL', 3, 'c', { board: 'cw' })]);
    expect(sorted(w).map(([k, c]) => [k, c.qsoAt, c.fingerprint])).toEqual([
      ['cw|DL', 3, 'c'],
      ['main|DL', 3, 'c'],
      ['main|F', 1, 'a'],
    ]);
  });

  it('is independent of order and partition (property)', () => {
    fc.assert(
      fc.property(fc.array(arbCandidate, { maxLength: 40 }), fc.array(fc.nat({ max: 39 }), { maxLength: 5 }), (cs, cuts) => {
        const whole = mergeWinners(new Map(), cs);
        const shuffled = [...cs].reverse();
        const parts: CandidateCredit[][] = [];
        let from = 0;
        for (const cut of [...new Set(cuts)].sort((a, b) => a - b)) {
          parts.push(shuffled.slice(from, cut));
          from = cut;
        }
        parts.push(shuffled.slice(from));
        const split = parts.reduce((s, p) => mergeWinners(s, p), new Map() as Winners);
        expect(sorted(split)).toEqual(sorted(whole));
      }),
      { numRuns: 300 },
    );
  });
});

describe('diffWinners', () => {
  it('returns inserts, updates and deletes', () => {
    const stored = mergeWinners(new Map(), [cand('DL', 1, 'a'), cand('F', 1, 'a'), cand('G', 1, 'a')]);
    const next = mergeWinners(new Map(), [cand('DL', 1, 'a'), cand('F', 2, 'b'), cand('I', 1, 'a')]);
    const d = diffWinners(stored, next);
    expect(d.inserts.map((c) => c.key)).toEqual(['I']);
    expect(d.updates.map((c) => [c.key, c.fingerprint])).toEqual([['F', 'b']]);
    expect(d.deletes).toEqual([{ board: 'main', key: 'G' }]);
    expect(diffWinners(next, next)).toEqual({ inserts: [], updates: [], deletes: [] });
  });

  it('round-trips through the job state encoding', () => {
    const w = mergeWinners(new Map(), [cand('DL', 1, 'a', { bucket: 'x', multiplierLabel: 'DL' }), cand('F|x', 2, 'b', { board: 'cw' })]);
    expect(sorted(decodeWinners(encodeWinners(w)))).toEqual(sorted(w));
    expect(decodeWinners(null).size).toBe(0);
  });
});

describe('credits table', () => {
  it('the upsert leaves credits equal to mergeWinners, for any batch order (property)', async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(fc.array(arbCandidate, { maxLength: 12 }), { minLength: 1, maxLength: 4 }), async (batches) => {
        await db().prepare('DELETE FROM credits').run();
        for (const b of batches) {
          const s = upsertWinnersStmt(db(), C, player, b);
          if (s) await s.run();
        }
        const expected = mergeWinners(new Map(), batches.flat());
        expect(sorted(await storedWinners(db(), C, player))).toEqual(sorted(expected));
      }),
      { numRuns: 30 },
    );
  });

  it('applies a diff exactly', async () => {
    await upsertWinnersStmt(db(), C, player, [cand('DL', 1, 'a'), cand('F', 1, 'a'), cand('G', 1, 'a')])!.run();
    const next = mergeWinners(new Map(), [
      cand('DL', 1, 'a'),
      cand('F', 2, 'b', { points: 3, multiplierLabel: 'F' }),
      cand('I', 1, 'a', { bucket: '2027-01' }),
    ]);
    await db().batch(applyDiffStmts(db(), C, player, diffWinners(await storedWinners(db(), C, player), next)));
    expect(sorted(await storedWinners(db(), C, player))).toEqual(sorted(next));
    expect(upsertWinnersStmt(db(), C, player, [])).toBeNull();
  });
});
