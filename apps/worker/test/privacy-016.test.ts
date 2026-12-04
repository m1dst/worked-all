/**
 * 016 T024 (FR-017, constitution VII; research R5): an entrant's own references (where they
 * operated from) are shown to them and the organiser only. No public response holds them, and bonus
 * credits change no public entity list or count.
 */
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { client, registerAs, registerContest } from './client.js';
import { resetDb } from './helpers.js';
import { JUDGING_NOW, setStatus } from './results-helpers.js';
import { finishAll, NOW, playerId, setupWae, upload, wae2027 } from './scoring-helpers.js';
import { finalise } from '../src/results/finalise.js';

const ID = 'pp-privacy';
const contest = {
  schema: wae2027.schema,
  id: ID,
  title: 'Parks & Peaks privacy',
  period: wae2027.period,
  entry: wae2027.entry,
  contacts: { bands: 'all', modes: 'all', station: { operatorCredit: true } },
  dimensions: { ref: { firstOf: ['potaRef', 'wwffRef', 'sotaRef'] }, activated: { firstOf: ['myPotaRef', 'myWwffRef', 'mySotaRef'] } },
  entity: { of: 'ref', label: 'reference' },
  countOncePer: ['entity'],
  points: { value: 1 },
  aggregate: { kind: 'sum' },
  bonuses: [{ kind: 'eachValue', of: 'activated', points: 5, label: 'Places activated' }],
  leaderboards: [{ id: 'overall', title: 'Overall' }],
  awards: [{ id: 'winner', title: 'Parks & Peaks Winner', leaderboard: 'overall', places: 2 }],
};
const OWN = ['GB-0010', 'G/SP-004', 'GFF-0077'];
const qso = (call: string, day: number, extra: Record<string, string>, station: string) => ({
  call,
  date: `202703${String(day).padStart(2, '0')}`,
  time: '1200',
  band: '20m',
  mode: 'CW',
  station,
  ...extra,
});

describe('own references never reach a public page (016)', () => {
  it('crawls every public, results and certificate endpoint', async () => {
    await resetDb();
    await setupWae(['G4OED', 'M1DST']);
    await registerContest(contest, 'open');
    const g = (await registerAs('G4OED', { now: NOW })).c;
    const m = (await registerAs('M1DST', { now: NOW })).c;
    const r1 = await upload(g, [
      qso('DL1ABC', 1, { potaRef: 'GB-0001', myPotaRef: OWN[0]! }, 'G4OED'),
      qso('DK2XY', 2, { mySotaRef: OWN[1]! }, 'G4OED'),
      qso('F5VKT', 3, { myWwffRef: OWN[2]! }, 'G4OED'),
    ]);
    await finishAll(g, r1.importId);
    const r2 = await upload(m, [qso('DL1ABC', 1, { potaRef: 'GB-0001' }, 'M1DST'), qso('OE1ABC', 2, { sotaRef: 'G/LD-001' }, 'M1DST')]);
    await finishAll(m, r2.importId);

    const pid = await playerId('G4OED');
    const credits = (await env.DB.prepare('SELECT key FROM credits WHERE contest_id = ?1 AND player_id = ?2').bind(ID, pid).all<{ key: string }>()).results.map(
      (r) => r.key,
    );
    expect(credits.filter((k) => k.startsWith('#'))).toHaveLength(3); // the bonus credits exist

    const c = client({ now: NOW });
    const bodies: string[] = [];
    const get = async (path: string) => {
      const r = await c.get(path);
      bodies.push(JSON.stringify(r.json));
      return r.json;
    };
    for (const p of ['/home', '/hall-of-fame', `/contests/${ID}`, `/contests/${ID}/changelog`, `/contests/${ID}/activity`, `/contests/${ID}/boards/overall`])
      await get(p);
    const page = await get(`/contests/${ID}/entrants/G4OED`);
    await get(`/contests/${ID}/entrants/M1DST`);

    // The entrant page's collection counts references only: GB-0001, not the places activated.
    expect(JSON.stringify(page)).toContain('GB-0001');
    expect(JSON.stringify(page)).not.toContain('undefined');

    await setStatus(ID, 'judging');
    await finalise(env.DB, { contestId: ID, actor: 'judge', reason: 'r', now: JUDGING_NOW });
    const after = client({ now: JUDGING_NOW + 60 });
    for (const p of [`/contests/${ID}/results`, `/contests/${ID}/results/revisions/1`, `/contests/${ID}/results/boards/overall?revision=1`])
      bodies.push(JSON.stringify((await after.get(p)).json));
    const refs = (await env.DB.prepare('SELECT ref FROM certificates').all<{ ref: string }>()).results.map((r) => r.ref);
    expect(refs.length).toBeGreaterThan(0);
    for (const ref of refs) for (const p of [`/certificates/${ref}`, `/verify/${ref}`]) bodies.push(JSON.stringify((await after.get(p)).json));

    const all = bodies.join('\n');
    expect(all).toContain('G4OED'); // the crawl saw public data
    for (const own of OWN) expect(all, own).not.toContain(own);
  }, 120_000);

  it('the entrant page counts the same references with or without the bonus', async () => {
    await resetDb();
    await setupWae(['G4OED']);
    await registerContest(contest, 'open');
    await registerContest({ ...contest, id: 'pp-plain', bonuses: undefined }, 'open');
    const g = (await registerAs('G4OED', { now: NOW })).c;
    const r = await upload(g, [qso('DL1ABC', 1, { potaRef: 'GB-0001', myPotaRef: 'GB-0010' }, 'G4OED'), qso('DK2XY', 2, { mySotaRef: 'G/SP-004' }, 'G4OED')]);
    await finishAll(g, r.importId);
    const c = client({ now: NOW });
    const grid = async (id: string) => JSON.stringify(((await c.get(`/contests/${id}/entrants/G4OED`)).json as { grid?: unknown }).grid ?? null);
    const withBonus = await grid(ID);
    expect(withBonus).toContain('GB-0001');
    expect(withBonus).toEqual(await grid('pp-plain'));
  });
});
