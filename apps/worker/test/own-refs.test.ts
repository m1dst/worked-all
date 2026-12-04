/**
 * 016 T022 (US2; research R2, R12): the entrant's own references travel with an upload through
 * `POST /imports`, are stored with the contact, score the activation bonus, and survive replace
 * uploads, repeat uploads and rebuilds exactly as a full rebuild says.
 */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { registerAs, registerContest, type Client } from './client.js';
import { resetDb } from './helpers.js';
import { expectRebuildEqual, finishAll, NOW, playerId, setupWae, token, upload, wae2027 } from './scoring-helpers.js';

const ID = 'pp-test';
const contest = {
  schema: wae2027.schema,
  id: ID,
  title: 'Parks & Peaks test',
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
};

/** A contact as the upload page sends it (016: with its optional fields). */
const qso = (call: string, day: number, extra: Record<string, string> = {}) => ({
  call,
  date: `202703${String(day).padStart(2, '0')}`,
  time: '1200',
  band: '20m',
  mode: 'CW',
  station: 'G4OED',
  ...extra,
});

let c: Client;
let pid: number;

const total = async () =>
  (await env.DB.prepare("SELECT total FROM scores WHERE contest_id = ?1 AND player_id = ?2 AND board = 'overall'").bind(ID, pid).first<{ total: number }>())
    ?.total;
const stored = async (call: string) =>
  env.DB.prepare('SELECT pota_ref, my_pota_ref, my_sota_ref, my_wwff_ref FROM contacts WHERE player_id = ?1 AND worked_call = ?2').bind(pid, call).first();
const bonusHolder = async (key: string) =>
  (
    await env.DB.prepare(
      'SELECT k.worked_call AS call FROM credits c JOIN contacts k ON k.player_id = c.player_id AND k.fingerprint = c.fingerprint WHERE c.contest_id = ?1 AND c.player_id = ?2 AND c.key = ?3',
    )
      .bind(ID, pid, key)
      .first<{ call: string }>()
  )?.call;

async function send(records: object[], opts: Parameters<typeof upload>[2] = {}) {
  const r = await upload(c, records, opts);
  await finishAndStep(r.importId);
  c.now += 60;
  return r;
}

/** Finishes an import, stepping any rebuild job to the end, as the browser does. */
async function finishAndStep(importId: string) {
  for (let i = 0; i < 10; i++) {
    const f = await c.post(`/imports/${importId}/finish`, {});
    expect(f.status).toBe(200);
    if (!f.json.contest) break;
    if (f.json.contest.job)
      for (let k = 0; k < 50; k++) {
        const s = await c.post(`/scoring-jobs/${f.json.contest.job.id}/step`, {});
        expect(s.status).toBe(200);
        if (s.json.status === 'done') break;
      }
    if (!f.json.pending.length) break;
  }
}

beforeEach(async () => {
  await resetDb();
  await setupWae(['G4OED']);
  await registerContest(contest, 'open');
  ({ c } = await registerAs('G4OED', { now: NOW }));
  pid = await playerId('G4OED');
});

describe('own references through POST /imports', () => {
  it('are stored upper-cased with the contact, and score the activation', async () => {
    await send([qso('DL1ABC', 1, { potaRef: 'gb-0001', myPotaRef: 'gb-0010' }), qso('DK2XY', 2, { mySotaRef: 'g/sp-004' })]);
    expect(await stored('DL1ABC')).toEqual({ pota_ref: 'GB-0001', my_pota_ref: 'GB-0010', my_sota_ref: null, my_wwff_ref: null });
    expect(await stored('DK2XY')).toMatchObject({ my_sota_ref: 'G/SP-004' });
    expect(await total()).toBe(1 + 2 * 5);
    await expectRebuildEqual(ID, pid);
  });

  it('a contact without them is stored with none and scores as before', async () => {
    await send([qso('DL1ABC', 1, { potaRef: 'GB-0001' })]);
    expect(await stored('DL1ABC')).toEqual({ pota_ref: 'GB-0001', my_pota_ref: null, my_sota_ref: null, my_wwff_ref: null });
    expect(await total()).toBe(1);
    await expectRebuildEqual(ID, pid);
  });

  it('an over-long own reference is refused like an over-long POTA_REF', async () => {
    const long = 'G'.repeat(33);
    const a = await upload(c, [qso('DL1ABC', 1, { potaRef: long })]);
    const b = await upload(c, [qso('DL1ABC', 2, { myPotaRef: long })]);
    expect(a.responses[0].rejections).toEqual([{ index: 0, code: 'MALFORMED_RECORD' }]);
    expect(b.responses[0].rejections).toEqual(a.responses[0].rejections);
  });
});

describe('replacing a log', () => {
  const a = qso('DL1ABC', 1, { myPotaRef: 'GB-0010' });
  const b = qso('DK2XY', 2, { myPotaRef: 'GB-0010' });
  const d = qso('F5VKT', 3, { mySotaRef: 'G/SP-004' });
  beforeEach(async () => {
    await send([a, b, d]);
    expect(await total()).toBe(10);
    expect(await bonusHolder('#0|GB-0010')).toBe('DL1ABC');
  });

  it('keeps an activation another contact still makes, now taken by the next-earliest', async () => {
    await send([b, d], { mode: 'replace', replaceContests: [ID] });
    expect(await total()).toBe(10);
    expect(await bonusHolder('#0|GB-0010')).toBe('DK2XY');
    await expectRebuildEqual(ID, pid);
  });

  it('removes an activation no remaining contact makes', async () => {
    await send([d], { mode: 'replace', replaceContests: [ID] });
    expect(await total()).toBe(5);
    expect(await bonusHolder('#0|GB-0010')).toBeUndefined();
    await expectRebuildEqual(ID, pid);
  });
});

describe('repeat uploads', () => {
  it('fill an empty own reference, and rescore to include it', async () => {
    await send([qso('DL1ABC', 1, { potaRef: 'GB-0001' })]);
    expect(await total()).toBe(1);
    await send([qso('DL1ABC', 1, { potaRef: 'GB-0001', myPotaRef: 'GB-0010' })]);
    expect(await stored('DL1ABC')).toMatchObject({ my_pota_ref: 'GB-0010' });
    expect(await total()).toBe(6);
    await expectRebuildEqual(ID, pid);
  });

  it("don't overwrite a stored own reference, and score with the stored one", async () => {
    await send([qso('DL1ABC', 1, { myPotaRef: 'GB-0010' })]);
    await send([qso('DL1ABC', 1, { myPotaRef: 'GB-0099' })]);
    expect(await stored('DL1ABC')).toMatchObject({ my_pota_ref: 'GB-0010' });
    expect(await bonusHolder('#0|GB-0099')).toBeUndefined();
    expect(await total()).toBe(5);
    await expectRebuildEqual(ID, pid);
  });

  it('fill a worked reference first sent before the upload carried it, consistently with a rebuild', async () => {
    await send([qso('DL1ABC', 1)]);
    expect((await total()) ?? 0).toBe(0);
    await send([qso('DL1ABC', 1, { potaRef: 'GB-0001' })]);
    expect(await stored('DL1ABC')).toMatchObject({ pota_ref: 'GB-0001' });
    expect(await total()).toBe(1);
    await expectRebuildEqual(ID, pid);
  });
});

describe('contacts stored before 016', () => {
  it('score exactly as before (no own reference)', async () => {
    const { importId } = await upload(c, [qso('DL1ABC', 1, { potaRef: 'GB-0001' })], { importToken: token() });
    await finishAll(c, importId);
    await env.DB.prepare('UPDATE contacts SET my_pota_ref = NULL, my_sota_ref = NULL, my_wwff_ref = NULL WHERE player_id = ?1').bind(pid).run();
    const want = await expectRebuildEqual(ID, pid);
    expect(want.score).toEqual({ overall: 1 });
  });
});
