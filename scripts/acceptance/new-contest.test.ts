/**
 * 014 T009 (AC3: "A brand-new contest can be created, previewed against a real log, and opened with
 * no code change"; FR-005; research R7).
 *
 * A contest written by hand goes through the organiser's commands as data only:
 * - "Worked All Continents 2027" (continent × band, members, one board, one award), not copied
 *   from a preset;
 * - check, preview against a log, draft, publish, then open at its start.
 *
 * "No code change" holds because the contest is only this JSON, in the organiser's own (in-memory)
 * folder. The commands write the database, never the repository. The tracked-file proof is AC9's,
 * which runs in Node.
 */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import m1dst300 from '../../apps/worker/test/fixtures/logs/m1dst-300.adi?raw';
import { T0 } from '../../apps/worker/test/client.js';
import { setupWae } from '../../apps/worker/test/scoring-helpers.js';
import { contestCheck, contestDraft, contestPublish } from '../admin/contest.js';
import { contestPreview } from '../admin/preview.js';
import { adminContext, memFiles } from '../admin/test-helpers.js';
import { runCommand } from '../results/commands.js';

const ID = 'continents-2027';
const START = Date.UTC(2027, 1, 1) / 1000;
/** Written by hand for this check: no preset has this entity, valid set and board. */
const continents = {
  $schema: '../schema/contest@1.schema.json',
  schema: 'worked-all/contest@1',
  id: ID,
  title: 'Worked All Continents 2027',
  tagline: 'Every continent on every band.',
  period: { start: '2027-02-01T00:00:00Z', end: '2027-12-01T00:00:00Z', uploadsCloseAt: '2027-12-05T00:00:00Z' },
  entry: { entrants: { callsign: { inList: 'members' } } },
  contacts: { bands: 'all', modes: 'all', station: { operatorCredit: true } },
  entity: { of: 'continent', label: 'continent', validSet: { values: ['AF', 'AN', 'AS', 'EU', 'NA', 'OC', 'SA'] } },
  countOncePer: ['entity', 'band'],
  points: { value: 1 },
  aggregate: { kind: 'sum' },
  leaderboards: [{ id: 'overall', title: 'Overall' }],
  awards: [{ id: 'winner', title: 'Continents Champion', leaderboard: 'overall', places: 1 }],
  awardPolicy: { oneAwardPerEntrant: false },
  ranking: { tieBreak: ['score:desc', 'reachedAt:asc'] },
};
const FILE = 'data/private/contests/continents-2027.json';
const status = async () => (await env.DB.prepare('SELECT status FROM contests WHERE id = ?1').bind(ID).first<{ status: string }>())?.status;

describe('AC3: a brand-new contest, end to end, as data', () => {
  beforeEach(() => setupWae(['M1DST']));

  it('check, preview against a log, draft, publish and open, with no code change', async () => {
    const files = memFiles({ [FILE]: JSON.stringify(continents, null, 2), 'logs/m1dst.adi': m1dst300 });
    const ctx = (now: number) => adminContext(now, { files });

    const check = await contestCheck(ctx(T0), [FILE]);
    expect(check.code, check.text).toBe(0);
    expect(check.text).toContain('valid');

    const before = await env.DB.prepare('SELECT COUNT(*) AS n FROM contests').first<{ n: number }>();
    const preview = await contestPreview(ctx(T0), [FILE, '--logs', 'logs']);
    expect(preview.code, preview.text).toBe(0);
    expect(preview.text).toMatch(/M1DST/);
    expect(await env.DB.prepare('SELECT COUNT(*) AS n FROM contests').first()).toEqual(before);

    expect((await contestDraft(ctx(T0), [FILE, '--reason', 'A new scheme for 2027'])).code).toBe(0);
    expect(await status()).toBe('draft');
    expect((await contestPublish(ctx(T0 + 60), [ID, '--reason', 'Agreed', '--yes'])).code).toBe(0);
    expect(await status()).toBe('published');

    const opened = await runCommand({ db: env.DB, now: START + 1, actor: 'organiser:test' }, ['advance', ID, '--reason', 'Opening day']);
    expect(opened.code, opened.text).toBe(0);
    expect(await status()).toBe('open');
    // Only the organiser's own file was involved: nothing else was written to the folder.
    expect([...files.store.keys()].sort()).toEqual([FILE, 'logs/m1dst.adi']);
  });
});
