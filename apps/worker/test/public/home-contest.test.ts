/** 006 T016–T017 (US2): home, contest overview, rules, changelog and activity. */
import { env } from 'cloudflare:test';
import { compileContest, renderRules, type Contest } from '@worked-all/rules-engine';
import { beforeEach, describe, expect, it } from 'vitest';
import g4oed1200 from '../fixtures/logs/g4oed-1200.adi?raw';
import m1dst300 from '../fixtures/logs/m1dst-300.adi?raw';
import { client, registerAs, registerContest, type Client } from '../client.js';
import { resetDb } from '../helpers.js';
import { finishAll, NOW, playerId, recordsOf, setupWae, upload, wae2027 } from '../scoring-helpers.js';
import { refDataFor } from '../../src/refdata/contest-policy.js';
import { createD1RefStore } from '../../src/refdata/d1-store.js';
import { deleteAccount } from '../../src/entrants/deletion.js';
import { withdraw } from '../../src/entries/service.js';
import { createJob, getJob, stepJob } from '../../src/scoring/jobs.js';
import { scoringStep } from '../../src/scoring/scheduled.js';

let g: Client;
let m: Client;
const pub = () => client({ now: NOW });
const activityCount = async () => (await env.DB.prepare('SELECT COUNT(*) AS n FROM activity').first<{ n: number }>())!.n;

beforeEach(async () => {
  await resetDb();
  await setupWae(['G4OED', 'M1DST']);
  await registerContest({ ...wae2027, id: 'wae-2028', title: 'Worked All Europe 2028' }, 'published');
  ({ c: g } = await registerAs('G4OED', { now: NOW }));
  ({ c: m } = await registerAs('M1DST', { now: NOW }));
  for (const [c, adif] of [
    [g, g4oed1200],
    [m, m1dst300],
  ] as const) {
    const { importId } = await upload(c, recordsOf(adif));
    await finishAll(c, importId);
  }
});

describe('home and contest pages (US2)', () => {
  it('GET /home lists open and published contests with the top five and activity', async () => {
    const r = await pub().get('/home');
    expect(r.status).toBe(200);
    const ids = r.json.contests.map((c: { id: string }) => c.id);
    expect(ids).toEqual(['wae-2027', 'wae-2028']);
    const wae = r.json.contests[0];
    expect(wae).toMatchObject({ status: 'open', takingUploads: true, entrants: 2, board: { id: 'overall' } });
    expect(wae.top.map((t: { callsign: string }) => t.callsign).sort()).toEqual(['G4OED', 'M1DST']);
    expect(r.json.contests[1]).toMatchObject({ status: 'published', takingUploads: false, top: [] });
    expect(r.json.activity.length).toBeGreaterThan(0);
    expect(r.json.activity[0]).toEqual({ contest: 'wae-2027', callsign: expect.stringMatching(/G4OED|M1DST/), label: expect.any(String), on: '2027-12-02' });
  });

  it('GET /contests/:id gives the overview; drafts and unknown ids are not found', async () => {
    const r = await pub().get('/contests/wae-2027');
    expect(r.json).toMatchObject({ id: 'wae-2027', status: 'open', entrants: 2, rule: expect.stringMatching(/members or invited list/) });
    expect(r.json.boards.map((b: { id: string }) => b.id)).toEqual(['overall', 'swindon', 'andover']);
    expect(r.json.boards[0].entrants).toBe(2);
    await registerContest({ ...wae2027, id: 'wae-draft' }, 'draft');
    expect((await pub().get('/contests/wae-draft')).status).toBe(404);
    expect((await pub().get('/contests/nope')).status).toBe(404);
  });

  it('GET /contests/:id/rules equals the engine rules for the published document', async () => {
    const r = await pub().get('/contests/wae-2027/rules');
    const want = renderRules(compileContest(wae2027 as unknown as Contest, await refDataFor(createD1RefStore(env.DB), 'wae-2027', NOW)));
    // 028: the site adds the list of countries beside the engine's rules (tested in flags/lists).
    const { countries, ...rules } = r.json;
    expect(rules).toEqual(JSON.parse(JSON.stringify(want)));
    expect(countries.length).toBeGreaterThan(0);
  });

  it('GET /contests/:id/changelog lists entries newest first', async () => {
    await env.DB.prepare(
      "INSERT INTO changelog_entries (contest_id, at, kind, text) VALUES ('wae-2027', ?1, 'country-file', 'Country file updated. 3 entrants'' totals changed.')",
    )
      .bind(NOW + 99)
      .run();
    const r = await pub().get('/contests/wae-2027/changelog');
    expect(r.json[0]).toMatchObject({ kind: 'country-file', text: "Country file updated. 3 entrants' totals changed." });
  });
});

describe('activity (US2, research R5)', () => {
  it('a finish writes up to 10 labels, once; jobs write none; labels never carry worked callsigns', async () => {
    const lines = (await pub().get('/contests/wae-2027/activity')).json as { callsign: string; label: string }[];
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.filter((l) => l.callsign === 'G4OED').length).toBeLessThanOrEqual(10);
    const worked = (await env.DB.prepare('SELECT DISTINCT worked_call AS c FROM contacts').all<{ c: string }>()).results.map((r) => r.c);
    for (const l of lines) for (const w of worked) expect(l.label).not.toContain(w);

    const before = await activityCount();
    const imp = (await g.get('/me/imports')).json.imports[0].id as string;
    await g.post(`/imports/${imp}/finish`, { contest: 'wae-2027' });
    expect(await activityCount()).toBe(before);
    const job = await createJob(env.DB, { contestId: 'wae-2027', playerId: await playerId('G4OED'), cause: 'organiser', now: NOW });
    for (let j = await getJob(env.DB, job.id); j && j.status !== 'done'; j = await getJob(env.DB, job.id))
      await stepJob(env.DB, createD1RefStore(env.DB), j, NOW);
    expect(await activityCount()).toBe(before);
  });

  it('withdrawn and deleted entrants leave the public activity', async () => {
    await withdraw(env.DB, {
      contestId: 'wae-2027',
      entrant: { playerId: await playerId('M1DST'), callsign: 'M1DST' },
      actor: { kind: 'entrant', playerId: await playerId('M1DST') },
      now: NOW,
    });
    expect(JSON.stringify((await pub().get('/contests/wae-2027/activity')).json)).not.toContain('M1DST');
    await deleteAccount(env.DB, { playerId: await playerId('G4OED'), callsign: 'G4OED', actor: 'organiser:t', reason: 'r', now: NOW });
    for (let i = 0; i < 20; i++) if (!(await scoringStep(env.DB, createD1RefStore(env.DB), NOW)).again) break;
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM activity a JOIN players p ON p.id = a.player_id WHERE p.callsign = 'G4OED'").first()).toEqual({
      n: 0,
    });
    expect(JSON.stringify((await pub().get('/home')).json)).not.toMatch(/G4OED|M1DST/);
  });
});
