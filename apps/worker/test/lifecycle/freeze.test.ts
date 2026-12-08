/**
 * 007 T015 (US1; FR-003; research R2): from judging on, contacts stop counting for the contest and
 * entry changes and rules amendments are refused; in final, the same with "is final".
 */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { registerContest } from '../client.js';
import { resetDb } from '../helpers.js';
import { JUDGING_NOW, seasonInJudging, setStatus } from '../results-helpers.js';
import { playerId, recordsOf, upload, wae2027 } from '../scoring-helpers.js';
import m1dst300 from '../fixtures/logs/m1dst-300.adi?raw';
import { enter, setGroup, withdraw } from '../../src/entries/service.js';

const credits = async () => (await env.DB.prepare("SELECT COUNT(*) AS n FROM credits WHERE contest_id = 'wae-2027'").first<{ n: number }>())!.n;

describe('freezes from judging on', () => {
  let clients: Awaited<ReturnType<typeof seasonInJudging>>;
  beforeEach(async () => {
    await resetDb();
    clients = await seasonInJudging();
  });

  for (const [status, code, text] of [
    ['judging', 'RESULTS_PENDING', 'Results for Worked All Europe 2027 are being prepared.'],
    ['final', 'ENTRY_CLOSED', 'Worked All Europe 2027 is final: its entries can no longer change.'],
  ] as const) {
    it(`entrants and the organiser can't change entries (${status})`, async () => {
      await setStatus('wae-2027', status);
      const { g } = clients;
      for (const [path, body] of [
        ['/contests/wae-2027/entry', {}],
        ['/contests/wae-2027/entry/declarations', { declarations: {} }],
        ['/contests/wae-2027/entry/withdraw', {}],
      ] as const) {
        const r = await g.post(path, body);
        expect(r.status, path).toBe(409);
        expect(r.json.error, path).toMatchObject({ code, message: text });
      }
      const pid = await playerId('G4OED');
      const organiser = { kind: 'organiser' as const, name: 'test' };
      await expect(
        withdraw(env.DB, { contestId: 'wae-2027', entrant: { playerId: pid, callsign: 'G4OED' }, actor: organiser as never, now: JUDGING_NOW }),
      ).rejects.toMatchObject({ code });
      await expect(
        enter(env.DB, { contestId: 'wae-2027', entrant: { playerId: pid, callsign: 'G4OED' }, actor: organiser as never, now: JUDGING_NOW } as never),
      ).rejects.toMatchObject({ code });
      await expect(
        setGroup(env.DB, {
          contestId: 'wae-2027',
          entrant: { playerId: pid, callsign: 'G4OED' },
          organiser: 'test',
          group: 'ANDOVER',
          reason: 'x',
          now: JUDGING_NOW,
        }),
      ).rejects.toMatchObject({ code });
    });
  }

  it('uploaded and hand-entered contacts no longer count; the preview leaves the contest out', async () => {
    const before = await credits();
    const { g } = clients;
    const more = recordsOf(m1dst300).map((r) => ({ ...r, station: 'G4OED', operator: undefined }));
    await upload(g, more).catch(() => undefined);
    const hand = await g.post('/contacts', { record: { call: 'DL1HND', date: '20270301', time: '1200', band: '20m', mode: 'CW' } });
    // No contest is open now, so a hand-entered contact can't count anywhere and is refused.
    expect(hand.status).toBe(400);
    expect(JSON.stringify(hand.json.error)).toContain('OUTSIDE_OPEN_CONTESTS');
    expect(await credits()).toBe(before);
    const boot = await g.get('/scoring/bootstrap');
    expect(boot.status).toBe(200);
    expect(JSON.stringify(boot.json.contests ?? [])).not.toContain('wae-2027');
  });

  it("the rules can't be re-registered in judging or final", async () => {
    await expect(registerContest(wae2027, 'open')).rejects.toThrow(/judging/);
    await setStatus('wae-2027', 'final');
    await expect(registerContest(wae2027, 'closed')).rejects.toThrow(/final/);
    expect(await env.DB.prepare("SELECT status FROM contests WHERE id = 'wae-2027'").first()).toEqual({ status: 'final' });
  });
});
