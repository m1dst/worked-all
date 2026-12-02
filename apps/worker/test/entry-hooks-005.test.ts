/** 005 T016: entry hooks on upload (004 FR-018, FR-020, FR-021). */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import g4oed1200 from './fixtures/logs/g4oed-1200.adi?raw';
import { registerAs, registerContest, setSetting } from './client.js';
import { resetDb } from './helpers.js';
import { NOW, playerId, recordsOf, setupWae, upload, wae2027 } from './scoring-helpers.js';

const records = recordsOf(g4oed1200);

beforeEach(async () => {
  await resetDb();
  await setupWae(['G4OED']);
});

describe('entry hooks', () => {
  it('enters an eligible member on the first accepted batch and records the first upload once', async () => {
    const { c } = await registerAs('G4OED', { now: NOW });
    const pid = await playerId('G4OED');
    const first = await upload(c, records.slice(0, 250));
    expect(first.responses[0].contests[0]).toMatchObject({ id: 'wae-2027', entered: true });
    expect(await env.DB.prepare('SELECT status, entered_by, first_upload_at FROM entries WHERE player_id = ?1').bind(pid).first()).toEqual({
      status: 'active',
      entered_by: 'auto',
      first_upload_at: NOW,
    });
    c.now = NOW + 3600;
    const second = await upload(c, records.slice(250, 500));
    expect(second.responses[0].contests[0].entered).toBeUndefined();
    expect(await env.DB.prepare('SELECT first_upload_at FROM entries WHERE player_id = ?1').bind(pid).first()).toEqual({ first_upload_at: NOW });
  });

  it("an ineligible entrant's contacts aren't stored for the contest, with the rule", async () => {
    await setSetting('registration.mode', 'open');
    const { c } = await registerAs('M0OUT', { now: NOW });
    const r = await upload(
      c,
      records.slice(0, 50).map((x) => ({ ...x, station: undefined })),
    );
    expect(r.responses[0].contests).toEqual([{ id: 'wae-2027', newCredits: 0, held: 'not-eligible', rule: expect.stringMatching(/members or invited list/) }]);
    expect(r.responses[0].batch.accepted).toBe(0);
    expect(new Set(r.responses[0].rejections.map((x: { code: string }) => x.code))).toEqual(new Set(['OUTSIDE_OPEN_CONTESTS']));
    expect((await env.DB.prepare('SELECT COUNT(*) AS n FROM contacts').first<{ n: number }>())!.n).toBe(0);
  });

  it('an incomplete entry holds its contacts without credits', async () => {
    const withPower = {
      ...wae2027,
      id: 'wae-power',
      entry: { ...wae2027.entry, declarations: [{ id: 'power', label: 'Power', options: ['QRP', 'LOW', 'HIGH'], lock: 'never' }] },
    };
    await registerContest(withPower, 'open');
    await env.DB.prepare("UPDATE contests SET status = 'closed' WHERE id = 'wae-2027'").run();
    await env.DB.prepare("UPDATE contests SET uploads_close_at = 0 WHERE id = 'wae-2027'").run();
    const { c } = await registerAs('G4OED', { now: NOW });
    const r = await upload(c, records.slice(0, 250));
    expect(r.responses[0].contests).toEqual([{ id: 'wae-power', newCredits: 0, entered: true, held: 'incomplete' }]);
    expect(r.responses[0].batch.accepted).toBeGreaterThan(100);
    expect((await env.DB.prepare('SELECT COUNT(*) AS n FROM credits').first<{ n: number }>())!.n).toBe(0);
    expect(await env.DB.prepare("SELECT status FROM entries WHERE contest_id = 'wae-power'").first()).toEqual({ status: 'incomplete' });
  });
});
