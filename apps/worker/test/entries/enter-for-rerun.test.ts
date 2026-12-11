/**
 * 025 T006 (research R4): the organiser's entry for a re-run. Allowed while the contest is closed or
 * in judging (an organiser entry otherwise refused from judging on, 007 FR-003), never once final;
 * the eligibility check always runs; the run's own `rerun.import` row is the audit.
 */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { enterForRerun } from '../../src/entries/service.js';
import { CONTEST, RERUN_NOW, scrabbleIn } from '../rerun/helpers.js';

const JAN_5 = Date.parse('2026-01-05T12:00:00Z') / 1000;

async function player(callsign: string): Promise<number> {
  const r = await env.DB.prepare("INSERT INTO players (callsign, status, created_at, updated_at) VALUES (?1, 'active', ?2, ?2) RETURNING id")
    .bind(callsign, RERUN_NOW)
    .first<{ id: number }>();
  return r!.id;
}

const status = (s: string) => env.DB.prepare('UPDATE contests SET status = ?2 WHERE id = ?1').bind(CONTEST, s).run();

async function run(callsign: string, playerId: number, extra: { group?: string } = {}) {
  const r = await enterForRerun(env.DB, {
    contestId: CONTEST,
    entrant: { playerId, callsign },
    organiser: 'test',
    firstUploadAt: JAN_5,
    now: RERUN_NOW,
    ...extra,
  });
  if (r.ok && r.stmts.length) await env.DB.batch(r.stmts);
  return r;
}

describe('enterForRerun', () => {
  beforeEach(() => scrabbleIn('judging'));

  it('enters an eligible member in a contest in judging, with the list group, the organiser and the first contact', async () => {
    const id = await player('G0TST');
    const r = await run('G0TST', id);
    expect(r).toMatchObject({ ok: true, group: 'SWINDON', status: 'active' });
    const row = await env.DB.prepare('SELECT status, grp, entered_by, first_upload_at FROM entries WHERE contest_id = ?1 AND player_id = ?2')
      .bind(CONTEST, id)
      .first();
    expect(row).toEqual({ status: 'active', grp: 'SWINDON', entered_by: 'organiser', first_upload_at: JAN_5 });
  });

  it('is allowed while the contest is closed', async () => {
    await status('closed');
    expect((await run('G4AND', await player('G4AND'))).ok).toBe(true);
  });

  it('refuses a final contest, one still taking uploads, and a draft', async () => {
    const id = await player('G0TST');
    await status('final');
    expect(await run('G0TST', id)).toMatchObject({ ok: false, code: 'RESULTS_FINAL' });
    await status('open');
    await env.DB.prepare('UPDATE contests SET uploads_close_at = ?2 WHERE id = ?1')
      .bind(CONTEST, RERUN_NOW + 86_400)
      .run();
    expect(await run('G0TST', id)).toMatchObject({ ok: false, code: 'CONTEST_NOT_CLOSED' });
    await status('draft');
    expect(await run('G0TST', id)).toMatchObject({ ok: false, code: 'NOT_FOUND' });
  });

  it('always checks eligibility, even for the organiser', async () => {
    const r = await run('M0XYZ', await player('M0XYZ'));
    expect(r).toMatchObject({ ok: false, code: 'NOT_ELIGIBLE' });
    expect(!r.ok && r.rule).toMatch(/^You can enter if /);
    expect((await env.DB.prepare('SELECT count(*) AS n FROM entries').first<{ n: number }>())?.n).toBe(0);
  });

  it('writes no entry.enter audit row (the run records rerun.import)', async () => {
    await run('G0TST', await player('G0TST'));
    expect((await env.DB.prepare("SELECT count(*) AS n FROM audit_log WHERE action LIKE 'entry.%'").first<{ n: number }>())?.n).toBe(0);
  });

  it('writes nothing for an entrant already entered', async () => {
    const id = await player('G0TST');
    await run('G0TST', id);
    const again = await run('G0TST', id);
    expect(again).toMatchObject({ ok: true, stmts: [] });
  });
});
