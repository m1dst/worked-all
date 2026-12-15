/** 023 T053: a board with callsignTiles carries the letter values it is scored by (ADR-0023). */
import { describe, expect, it } from 'vitest';
import { client, registerContest, T0 } from '../client.js';
import { resetDb } from '../helpers.js';
import { breakdownColumns } from '../../src/public/boards.js';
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

  it('shows plain callsigns beside breakdown columns, and period headings start with a capital (owner, 2026-12-14)', async () => {
    await resetDb();
    const c = secretContest();
    delete c.secretBonuses;
    c.leaderboards = [
      { id: 'year', title: 'The year', aggregate: { kind: 'segments', combine: 'sum' }, breakdown: ['segment'], callsignTiles: true },
      { id: 'jan', title: 'January', segment: 'jan' },
    ];
    await registerContest(c, 'open');
    const year = await client({ now: T0 }).get(`/contests/${c.id}/boards/year`);
    expect(year.status).toBe(200);
    expect(year.json.board.tiles).toBeUndefined();
    for (const col of year.json.board.breakdown as { key: string; label: string }[]) expect(col.label).toBe(col.key.charAt(0).toUpperCase() + col.key.slice(1));
  });

  it('labels period columns with a capital and leaves other columns as they were', () => {
    const contest = { period: { segments: [{ id: 'jan' }, { id: 'feb' }] } } as unknown as Parameters<typeof breakdownColumns>[0];
    expect(breakdownColumns(contest, ['jan', 'feb', 'CW', 'VOICE'])).toEqual([
      { key: 'jan', label: 'Jan' },
      { key: 'feb', label: 'Feb' },
      { key: 'CW', label: 'CW' },
      { key: 'VOICE', label: 'Voice' },
    ]);
  });
});
