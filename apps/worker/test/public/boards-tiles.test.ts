/** 023 T053: a board with callsignTiles carries the letter values it is scored by (ADR-0023). */
import { describe, expect, it } from 'vitest';
import { client, registerContest, T0 } from '../client.js';
import { resetDb } from '../helpers.js';
import { secretContest } from '../secrets-helpers.js';

describe('board tiles', () => {
  it('sends the letter values only for a board that shows tiles', async () => {
    await resetDb();
    const c = secretContest();
    delete c.secretBonuses;
    c.leaderboards = [
      { id: 'year', title: 'The year', aggregate: { kind: 'segments', combine: 'sum' }, callsignTiles: true },
      { id: 'jan', title: 'January', segment: 'jan' },
    ];
    await registerContest(c, 'open');
    const year = await client({ now: T0 }).get(`/contests/${c.id}/boards/year`);
    expect(year.status).toBe(200);
    expect(year.json.board.tiles).toEqual({ values: expect.objectContaining({ K: 5, Q: 10 }), digits: 'face' });
    const jan = await client({ now: T0 }).get(`/contests/${c.id}/boards/jan`);
    expect(jan.json.board.tiles).toBeUndefined();
  });
});
