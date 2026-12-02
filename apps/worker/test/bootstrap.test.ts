/** 005 T018: preview data, the country table and list snapshots. */
import { beforeEach, describe, expect, it } from 'vitest';
import g4oed1200 from './fixtures/logs/g4oed-1200.adi?raw';
import { client, registerAs, registerContest } from './client.js';
import { resetDb } from './helpers.js';
import { MAX_BATCHES, RECORDS_PER_BATCH } from '../src/scoring/limits.js';
import { finishAll, NOW, recordsOf, setupWae, upload, wae2027 } from './scoring-helpers.js';

beforeEach(async () => {
  await resetDb();
  await setupWae(['G4OED']);
});

describe('GET /scoring/bootstrap', () => {
  it('lists the contests open to the entrant with everything the preview needs', async () => {
    await registerContest({ ...wae2027, id: 'wae-draft' }, 'draft');
    const { c } = await registerAs('G4OED', { now: NOW });
    const before = await c.get('/scoring/bootstrap');
    expect(before.status).toBe(200);
    expect(before.json.contests.map((x: { id: string }) => x.id)).toEqual(['wae-2027']);
    const w = before.json.contests[0];
    expect(w).toMatchObject({
      id: 'wae-2027',
      rulesHash: expect.any(String),
      versions: { country: expect.any(String), lists: { members: expect.stringMatching(/^members@\d+$/) } },
      entry: { status: null, eligible: true, declarationsNeeded: [] },
      context: { callsign: 'G4OED', aliases: [], lists: ['members'] },
      winners: [],
      scores: {},
      uploadsCloseAt: '2027-12-05T00:00:00Z',
    });
    expect(w.rules.id).toBe('wae-2027');
    expect(before.json).toMatchObject({ limits: { recordsPerBatch: RECORDS_PER_BATCH, maxBatches: MAX_BATCHES }, uploadsOpen: true });

    const { importId } = await upload(c, recordsOf(g4oed1200).slice(0, 300));
    await finishAll(c, importId);
    const after = (await c.get('/scoring/bootstrap')).json.contests[0];
    expect(after.entry.status).toBe('active');
    expect(after.winners.length).toBeGreaterThan(10);
    expect(after.winners[0]).toMatchObject({
      board: expect.any(String),
      key: expect.any(String),
      qsoAt: expect.any(Number),
      fingerprint: expect.stringContaining('G4OED|'),
      points: expect.any(Number),
      dims: expect.any(Object),
    });
    expect(after.scores.overall).toBeGreaterThan(0);
  });

  it('needs a session', async () => {
    expect((await client({ now: NOW }).get('/scoring/bootstrap')).status).toBe(401);
  });
});

describe('reference data', () => {
  it('serves the country table publicly and immutably, credited to AD1C', async () => {
    const { c } = await registerAs('G4OED', { now: NOW });
    const version = (await c.get('/scoring/bootstrap')).json.contests[0].versions.country;
    const r = await client({ now: NOW }).get(`/refdata/country/${version}`);
    expect(r.status).toBe(200);
    expect(r.headers.get('Cache-Control')).toBe('public, max-age=31536000, immutable');
    expect(r.json.source).toMatchObject({ name: 'AD1C country files', url: 'https://www.country-files.com/' });
    expect(r.json.table).toBeTruthy();
    expect((await client({ now: NOW }).get('/refdata/country/1999-01-01')).status).toBe(404);
  });

  it('serves list snapshots to signed-in entrants only', async () => {
    const { c } = await registerAs('G4OED', { now: NOW });
    const v: string = (await c.get('/scoring/bootstrap')).json.contests[0].versions.lists.members;
    const [name, rev] = v.split('@');
    const r = await c.get(`/refdata/lists/${name}/${rev}`);
    expect(r.status).toBe(200);
    expect(r.headers.get('Cache-Control')).toBe('private, max-age=31536000, immutable');
    expect(r.json).toMatchObject({ name: 'members', version: v, entries: [expect.objectContaining({ value: 'G4OED' })] });
    expect((await client({ now: NOW }).get(`/refdata/lists/${name}/${rev}`)).status).toBe(401);
    expect((await c.get('/refdata/lists/members/9999')).status).toBe(404);
  });
});
