/**
 * 034 T023 (US3; FR-007, SC-003): while a period's secret bonuses are unrevealed, its table gives
 * nothing about them away — no counts, sizes or names, and no neutral "Secret bonus" either. At the
 * reveal (the first request after it rebuilds) everything appears, named by the revealed rule.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { client, registerAs, T0 } from '../client.js';
import { resetDb } from '../helpers.js';
import { clearPublicMemo } from '../../src/public/cache.js';
import { finishAll, recordsOf, upload } from '../scoring-helpers.js';
import { SECRET_CLOSE, SECRET_ID, SECRET_LOG, setupSecretContest } from '../secrets-helpers.js';

const SECRET_WORDS = /Friday at five|Fridays from|Nine o|Valentine|Secret bonus|secret bonus ×/i;

beforeEach(async () => {
  clearPublicMemo();
  await resetDb();
  await setupSecretContest();
  const { c } = await registerAs('G4OED', { now: T0 });
  const { importId } = await upload(c, recordsOf(SECRET_LOG));
  await finishAll(c, importId);
});

describe('a period table with secret bonuses', () => {
  it('before the reveal: contacts and the best contact only, and the board says when they are revealed', async () => {
    const r = await client({ now: T0 }).get(`/contests/${SECRET_ID}/boards/jan`);
    expect(r.status).toBe(200);
    expect(r.json.board.bonuses).toEqual({ kind: 'secret', revealsAt: '2027-03-05T00:00:00Z' });
    // K1ABC: 13 × 3 = 39 is January's best contact; nothing says it earned a bonus.
    expect(r.json.rows[0].detail).toEqual({ contacts: 3, best: { call: 'K1ABC', points: 39, flag: 'us' } });
    expect(JSON.stringify(r.json)).not.toMatch(SECRET_WORDS);
  });

  it('at the reveal: the counts, the list and the bonus’s own name appear (the cache rebuilds)', async () => {
    await client({ now: SECRET_CLOSE - 1 }).get(`/contests/${SECRET_ID}/boards/jan`);
    const r = await client({ now: SECRET_CLOSE }).get(`/contests/${SECRET_ID}/boards/jan`);
    expect(r.json.board.bonuses.kind).toBe('listed');
    expect(r.json.board.bonuses.items.map((b: { times: number; label: string }) => [b.times, b.label])).toEqual([
      [3, 'Friday at five'],
      [2, 'Nine o’clock'],
    ]);
    expect(r.json.rows[0].detail).toEqual({
      contacts: 3,
      bonuses: { '2': 1, '3': 1 },
      best: { call: 'K1ABC', points: 39, times: 3, label: 'Friday at five', flag: 'us' },
    });
  });

  it('the whole-contest table is unchanged', async () => {
    const r = await client({ now: T0 }).get(`/contests/${SECRET_ID}/boards/year`);
    expect('bonuses' in r.json.board).toBe(false);
    for (const row of r.json.rows) expect('detail' in row).toBe(false);
  });
});
