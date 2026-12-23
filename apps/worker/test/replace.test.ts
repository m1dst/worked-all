/** 005 T038 (US3): "my log replaces what I uploaded before", per contest. */
import { env } from 'cloudflare:test';
import { loadCompiledTable } from '@sdarc/radio-kit/dxcc';
import type { ListSnapshot } from '@worked-all/rules-engine';
import { previewRecords, type Bootstrap } from '../../web/src/upload/preview.js';
import { beforeEach, describe, expect, it } from 'vitest';
import g4oed1180 from './fixtures/logs/g4oed-1180.adi?raw';
import g4oed1200 from './fixtures/logs/g4oed-1200.adi?raw';
import { registerAs, registerContest, setSetting, type Client } from './client.js';
import { resetDb } from './helpers.js';
import { BATCH, expectRebuildEqual, finishAll, NOW, playerId, recordsOf, setupWae, token, upload, wae2027 } from './scoring-helpers.js';

const full = recordsOf(g4oed1200);
const shorter = recordsOf(g4oed1180);
let c: Client;
let pid: number;
const count = async (sql: string, ...b: unknown[]) =>
  (await env.DB.prepare(sql)
    .bind(...b)
    .first<{ n: number }>())!.n;

/** Finishes an import, stepping any rebuild job to the end through the API, as the browser does. */
async function finishAndStep(client: Client, importId: string) {
  const out = [];
  for (let i = 0; i < 10; i++) {
    const f = await client.post(`/imports/${importId}/finish`, {});
    expect(f.status).toBe(200);
    if (!f.json.contest) break;
    if (f.json.contest.job) {
      let s;
      for (let k = 0; k < 50; k++) {
        s = await client.post(`/scoring-jobs/${f.json.contest.job.id}/step`, {});
        expect(s.status).toBe(200);
        if (s.json.status === 'done') break;
      }
      out.push({ ...f.json.contest, step: s!.json });
    } else out.push(f.json.contest);
    if (!f.json.pending.length) break;
  }
  return out;
}

beforeEach(async () => {
  await resetDb();
  await setupWae(['G4OED']);
  // A second open contest the replace doesn't choose.
  await registerContest({ ...wae2027, id: 'wae-other' }, 'open');
  ({ c } = await registerAs('G4OED', { now: NOW }));
  pid = await playerId('G4OED');
  const { importId } = await upload(c, full);
  await finishAll(c, importId);
  c.now = NOW + 60;
});

describe('replace', () => {
  it('removes the contacts missing from the new log, only at the end, for the chosen contest only', async () => {
    const t = token();
    const n = Math.ceil(shorter.length / BATCH);
    for (let i = 0; i < n - 1; i++) {
      const r = await c.post('/imports', {
        importToken: t,
        batchIndex: i,
        batchCount: n,
        mode: 'replace',
        replaceContests: ['wae-2027'],
        records: shorter.slice(i * BATCH, (i + 1) * BATCH),
      });
      expect(r.status).toBe(200);
      expect(await count('SELECT COUNT(*) AS n FROM contact_exclusions')).toBe(0);
    }
    const last = await c.post('/imports', {
      importToken: t,
      batchIndex: n - 1,
      batchCount: n,
      mode: 'replace',
      replaceContests: ['wae-2027'],
      records: shorter.slice((n - 1) * BATCH),
    });
    expect(last.json.import).toMatchObject({ status: 'completed', recordsRemoved: 20 });
    expect(await count("SELECT COUNT(*) AS n FROM contact_exclusions WHERE contest_id = 'wae-2027'")).toBe(20);
    expect(await count("SELECT COUNT(*) AS n FROM contact_exclusions WHERE contest_id = 'wae-other'")).toBe(0);

    const results = await finishAndStep(c, last.json.import.id);
    const wae = results.find((r) => r.id === 'wae-2027')!;
    expect(wae.job).toBeTruthy();
    expect(wae.step).toMatchObject({ status: 'done', contactsTotal: expect.any(Number) });
    await expectRebuildEqual('wae-2027', pid, c.now);
    // The 20 still count in the contest the replace didn't choose.
    await expectRebuildEqual('wae-other', pid, c.now);
    const excluded = (await env.DB.prepare("SELECT fingerprint FROM contact_exclusions WHERE contest_id = 'wae-2027' LIMIT 1").first<{
      fingerprint: string;
    }>())!.fingerprint;
    expect(await count('SELECT COUNT(*) AS n FROM contacts WHERE fingerprint = ?1', excluded)).toBe(1);

    // Sending one of them again later lifts its exclusion and it counts again.
    const dropped = full.find(
      (r) => !shorter.some((s) => s.call === r.call && s.date === r.date && s.time === r.time && s.band === r.band && s.mode === r.mode),
    )!;
    c.now += 60;
    const again = await upload(c, [dropped]);
    await finishAll(c, again.importId);
    expect(await count("SELECT COUNT(*) AS n FROM contact_exclusions WHERE contest_id = 'wae-2027'")).toBe(19);
    await expectRebuildEqual('wae-2027', pid, c.now);
  });

  it('039 T014: the page steps under its own lease, and leaves a job the runner holds alone', async () => {
    const { importId } = await upload(c, shorter, { mode: 'replace', replaceContests: ['wae-2027'] });
    const f = await c.post(`/imports/${importId}/finish`, { contest: 'wae-2027' });
    const job = f.json.contest.job.id as number;
    const row = () =>
      env.DB.prepare('SELECT status, contacts_done, cursor, leased_by, leased_until FROM scoring_jobs WHERE id = ?1')
        .bind(job)
        .first<Record<string, unknown>>();
    await env.DB.prepare("UPDATE scoring_jobs SET leased_by = 'runner', leased_until = ?2 WHERE id = ?1")
      .bind(job, c.now + 30)
      .run();
    const before = await row();
    const held = await c.post(`/scoring-jobs/${job}/step`, {});
    expect(held.status).toBe(200);
    expect(Object.keys(held.json).sort()).toEqual(['contactsDone', 'contactsTotal', 'status']);
    expect(held.json).toMatchObject({ status: before!.status, contactsDone: before!.contacts_done });
    expect(await row()).toEqual(before);

    await env.DB.prepare('UPDATE scoring_jobs SET leased_by = NULL, leased_until = NULL WHERE id = ?1').bind(job).run();
    const stepped = await c.post(`/scoring-jobs/${job}/step`, {});
    expect(stepped.status).toBe(200);
    const after = (await row())!;
    if (stepped.json.status === 'done') expect(after).toMatchObject({ leased_by: null, leased_until: null });
    else expect(after).toMatchObject({ leased_by: 'page', leased_until: c.now + 60 });
  });

  it("refuses another entrant's job and a contest not taking uploads", async () => {
    const { importId } = await upload(c, shorter, { mode: 'replace', replaceContests: ['wae-2027'] });
    const f = await c.post(`/imports/${importId}/finish`, { contest: 'wae-2027' });
    const job = f.json.contest.job.id;
    await setSetting('registration.mode', 'open');
    const other = await registerAs('M0OTH', { now: NOW });
    expect((await other.c.post(`/scoring-jobs/${job}/step`, {})).json.error.code).toBe('NOT_FOUND');
    const bad = await c.post('/imports', { importToken: token(), batchIndex: 0, batchCount: 1, mode: 'replace', replaceContests: ['nope'], records: [] });
    expect(bad.json.error.code).toBe('VALIDATION_FAILED');
  });

  it("the preview's removal count and score after equal the server's (SC-003)", async () => {
    const boot = (await c.get('/scoring/bootstrap')).json as Bootstrap;
    const b = boot.contests.find((x) => x.id === 'wae-2027')!;
    const cty = (await c.get(`/refdata/country/${b.versions.country}`)).json;
    const lists: Record<string, ListSnapshot> = {};
    for (const v of Object.values(b.versions.lists)) {
      const [name, rev] = v.split('@');
      lists[v] = (await c.get(`/refdata/lists/${name}/${rev}`)).json;
    }
    const held = (await c.get('/scoring/held/wae-2027')).json.fingerprints as string[];
    const p = previewRecords(shorter, {
      callsign: 'G4OED',
      aliases: [],
      bootstrap: boot,
      countryTable: loadCompiledTable(cty.table),
      lists,
      now: c.now,
      replace: { 'wae-2027': held },
    });
    const pw = p.contests.find((x) => x.id === 'wae-2027')!;
    expect(pw.removed).toBe(20);
    const { importId } = await upload(c, p.toSend, { mode: 'replace', replaceContests: ['wae-2027'] });
    const results = await finishAndStep(c, importId);
    expect(results.find((r) => r.id === 'wae-2027')!.step.score).toEqual(pw.scoreAfter);
  });
});
