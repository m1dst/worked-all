/** 006 T028 (US4, SC-006): the Hall of Fame and archived schemes. */
import { env } from 'cloudflare:test';
import { validateArchive } from '@worked-all/refdata';
import { beforeEach, describe, expect, it } from 'vitest';
import wac2015 from '../fixtures/archive/wac-2015.json';
import wam2016 from '../fixtures/archive/wam-2016.json';
import { client, registerContest } from '../client.js';
import { resetDb } from '../helpers.js';
import { NOW, setupWae, wae2027 } from '../scoring-helpers.js';
import { importArchive, removeArchiveRow } from '../../src/archive/store.js';

const load = async (json: unknown) => {
  const v = validateArchive(json);
  if (!v.ok) throw new Error('fixture invalid');
  await importArchive(env.DB, v.archive, { actor: 'organiser:t', reason: 'r', now: NOW });
};
const pub = () => client({ now: NOW });

beforeEach(async () => {
  await resetDb();
  await setupWae([]);
  await registerContest(
    {
      ...wae2027,
      id: 'wae-2026',
      title: 'Worked All Europe 2026',
      period: { start: '2026-01-01T00:00:00Z', end: '2026-12-01T00:00:00Z', uploadsCloseAt: '2026-12-05T00:00:00Z' },
    },
    'closed',
  );
  await load(wac2015);
  await load(wam2016);
});

describe('GET /hall-of-fame', () => {
  it('lists every scheme by year, newest first, with archived winners (ties included) and site contests by state', async () => {
    const r = await pub().get('/hall-of-fame');
    expect(r.status).toBe(200);
    expect(r.json.years.map((y: { year: number }) => y.year)).toEqual([2027, 2026, 2016, 2015]);
    expect(r.json.years[0].schemes).toEqual([{ kind: 'site', id: 'wae-2027', title: 'Worked All Europe 2027', status: 'In progress' }]);
    expect(r.json.years[1].schemes[0]).toMatchObject({ id: 'wae-2026', status: 'Results pending' });
    const wac = r.json.years[3].schemes[0];
    expect(wac).toEqual({
      kind: 'archive',
      id: 'wac-2015',
      title: 'Worked All Countries 2015 (synthetic test data)',
      winners: [
        { table: '100W category', callsigns: ['G0ZAA'], flags: ['gb-eng'] },
        { table: '10W category', callsigns: ['M0ZHH'], flags: ['gb-eng'] },
      ],
    });
  });

  it('an archived scheme equals its file row for row, and the cache follows changes', async () => {
    const r = await pub().get('/hall-of-fame/wac-2015');
    expect(r.json).toMatchObject({
      id: 'wac-2015',
      year: 2015,
      sourceUrl: 'https://example.test/results/wac-2015',
      note: 'Synthetic test data, not real results.',
    });
    // Each row as filed, plus its callsign's flag (owner, 2026-12-13).
    expect(r.json.tables.map((t: { rows: unknown[] }) => t.rows)).toMatchObject(
      wac2015.tables.map((t) => t.rows.map((x) => ({ ...x, extra: (x as { extra?: string[] }).extra ?? [] }))),
    );
    expect(r.json.tables[0].rows[0]).toMatchObject({ callsign: 'G0ZAA', flag: 'gb-eng' });
    expect(JSON.stringify(r.json)).not.toContain('organiser:');
    await removeArchiveRow(env.DB, { id: 'wac-2015', table: 0, callsign: 'G0ZAA', actor: 'organiser:t', reason: 'asked', now: NOW });
    expect(JSON.stringify((await pub().get('/hall-of-fame/wac-2015')).json)).not.toContain('G0ZAA');
    const hof = (await pub().get('/hall-of-fame')).json;
    expect(hof.years.find((y: { year: number }) => y.year === 2015).schemes[0].winners[0].callsigns).toEqual(['M0ZBB', 'G0ZCC']);
    expect((await pub().get('/hall-of-fame/nope-1')).status).toBe(404);
  });
});
