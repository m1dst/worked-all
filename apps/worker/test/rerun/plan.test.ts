/** 025 T009: the checks before a re-run (contracts/cli.md, "Refusals"); every refusal writes nothing. */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { planRerun } from '../../src/rerun/plan.js';
import { readSource } from '../../src/rerun/source.js';
import { registerContest } from '../client.js';
import { CONTEST, digest, RERUN_NOW, refStore, scrabble2026, scrabbleIn, SETUP_AT, sourceFiles } from './helpers.js';

const plan = async (over: Partial<Parameters<typeof planRerun>[2]> = {}, files = sourceFiles()) =>
  planRerun(env.DB, refStore(), { contestId: CONTEST, source: await readSource(files), now: RERUN_NOW, ...over });
const codes = (p: Awaited<ReturnType<typeof plan>>) => p.problems.map((x) => x.code);
const player = (callsign: string, status = 'active') =>
  env.DB.prepare('INSERT INTO players (callsign, status, created_at, updated_at) VALUES (?1, ?2, 0, 0) RETURNING id')
    .bind(callsign, status)
    .first<{ id: number }>();

describe('planRerun', () => {
  beforeEach(() => scrabbleIn('judging'));

  it('plans the fixture with no problem: three new records, all eligible, contacts in the window', async () => {
    const before = await digest();
    const p = await plan();
    expect(p.problems).toEqual([]);
    expect(p.entrants.map((e) => [e.callsign, e.account, e.group, e.eligible])).toEqual([
      ['G0TST', 'new', 'SWINDON', true],
      ['G4AND', 'new', 'ANDOVER', true],
      ['M0KYB', 'new', 'SWINDON', true],
    ]);
    const g0tst = p.entrants[0]!;
    expect(g0tst.accepted).toHaveLength(8);
    expect(g0tst.refused).toEqual({ OUTSIDE_OPEN_CONTESTS: 1 });
    expect(g0tst.firstContactAt).toBe(Date.parse('2026-01-05T12:00:00Z') / 1000);
    expect(await digest()).toBe(before);
  });

  it('reports an existing account as existing', async () => {
    await player('G4AND');
    expect((await plan()).entrants.find((e) => e.callsign === 'G4AND')?.account).toBe('existing');
  });

  it('refuses a final contest (RESULTS_FINAL)', async () => {
    await env.DB.prepare("UPDATE contests SET status = 'final' WHERE id = ?1").bind(CONTEST).run();
    expect(codes(await plan())).toContain('RESULTS_FINAL');
  });

  it('refuses an ineligible entrant (NOT_ELIGIBLE), with the rule', async () => {
    const f = sourceFiles();
    const p = await plan(
      {},
      { entrants: JSON.stringify([...JSON.parse(f.entrants), { callsign: 'M0XYZ' }]), logs: { ...f.logs, 'log-M0XYZ.adi': f.logs['log-G0TST.adi']! } },
    );
    expect(p.problems).toEqual([expect.objectContaining({ code: 'NOT_ELIGIBLE', callsign: 'M0XYZ', message: expect.stringMatching(/You can enter if/) })]);
  });

  it("refuses declarations the contest doesn't have (SOURCE_INVALID), naming the entrant", async () => {
    const f = sourceFiles();
    const listed = JSON.parse(f.entrants) as object[];
    listed[0] = { ...listed[0], declarations: { power: '100W' } };
    const p = await plan({}, { ...f, entrants: JSON.stringify(listed) });
    expect(p.problems).toEqual([expect.objectContaining({ code: 'SOURCE_INVALID', callsign: 'G0TST', message: expect.stringMatching(/power/) })]);
  });

  it('refuses logs and entrants that do not match (UNMATCHED_FILES)', async () => {
    const f = sourceFiles();
    expect(codes(await plan({}, { ...f, logs: { ...f.logs, 'log-M0NEW.adi': '' } }))).toEqual(['UNMATCHED_FILES']);
  });

  it("refuses an entrant's own entry (OWN_ENTRY), but not one from an earlier run", async () => {
    const { id } = (await player('G0TST'))!;
    await env.DB.prepare("INSERT INTO entries (contest_id, player_id, status, entered_at, entered_by, updated_at) VALUES (?1, ?2, 'active', 0, 'entrant', 0)")
      .bind(CONTEST, id)
      .run();
    expect(codes(await plan())).toEqual(['OWN_ENTRY']);
    await env.DB.prepare("INSERT INTO rerun_entrants (contest_id, player_id, created_player, import_id, imported_at) VALUES (?1, ?2, 1, 'i', 0)")
      .bind(CONTEST, id)
      .run();
    const p = await plan();
    expect(codes(p)).toEqual([]);
    expect(p.entrants[0]).toMatchObject({ account: 'existing', resumed: true });
  });

  it('refuses a deleted account unless it is to be restored (ACCOUNT_DELETED)', async () => {
    await player('M0KYB', 'deleted');
    expect(codes(await plan())).toEqual(['ACCOUNT_DELETED']);
    const p = await plan({ restore: ['m0kyb'] });
    expect(codes(p)).toEqual([]);
    expect(p.entrants.find((e) => e.callsign === 'M0KYB')?.account).toBe('restore');
  });

  it('refuses contacts that would also count in another contest not yet final (OTHER_CONTESTS), unless named', async () => {
    await registerContest({ ...scrabble2026, id: 'other-2026', title: 'Other 2026' }, 'open', SETUP_AT);
    await env.DB.prepare("UPDATE contests SET status = 'judging' WHERE id = 'other-2026'").run();
    const p = await plan();
    expect(codes(p)).toEqual(['OTHER_CONTESTS']);
    expect(p.otherContests).toEqual(['other-2026']);
    expect(codes(await plan({ alsoCountsFor: ['other-2026'] }))).toEqual([]);
    await env.DB.prepare("UPDATE contests SET status = 'final' WHERE id = 'other-2026'").run();
    expect(codes(await plan())).toEqual([]);
  });

  it('counts contacts already stored for an existing account', async () => {
    const first = await plan();
    const { id } = (await player('G0TST'))!;
    const fp = first.entrants[0]!.accepted[0]!.eq.fingerprint;
    await env.DB.prepare(
      "INSERT INTO contacts (player_id, fingerprint, station_call, station_source, worked_call, qso_at, band, mode, created_at, updated_at) VALUES (?1, ?2, 'G0TST', 'station_callsign', 'K1ABC', 1767614400, '20M', 'CW', 0, 0)",
    )
      .bind(id, fp)
      .run();
    const p = await plan();
    expect(p.entrants[0]).toMatchObject({ alreadyStored: 1 });
    expect(p.toStore).toBe(first.toStore - 1);
  });
});
