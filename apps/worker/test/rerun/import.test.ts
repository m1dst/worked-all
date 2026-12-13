/**
 * 025 T018/T020 (US2): a real run stores entrants, entries and contacts as an upload would, then
 * rebuilds; a second run changes nothing; uploads to the contest stay refused.
 */
import { env } from 'cloudflare:test';
import { parseAdif, recordToQsoInput } from '@sdarc/radio-kit/adif';
import { beforeEach, describe, expect, it } from 'vitest';
import { readSource } from '../../src/rerun/source.js';
import { dryRun, runImport } from '../../src/rerun/run.js';
import { createScoringStore } from '../../src/scoring/store.js';
import { registerContest } from '../client.js';
import { CONTEST, digest, playerIdOf, RERUN_NOW, refStore, scrabble2026, scrabbleIn, SETUP_AT, sourceFiles } from './helpers.js';

const input = async (files = sourceFiles()) => ({
  contestId: CONTEST,
  source: await readSource(files),
  now: RERUN_NOW,
  organiser: 'test',
  reason: 'Re-run 2026 from the logs',
});
const count = async (sql: string, ...args: unknown[]) =>
  (await env.DB.prepare(sql)
    .bind(...args)
    .first<{ n: number }>())!.n;
const scoresOf = async () =>
  (
    await env.DB.prepare(
      'SELECT p.callsign, s.board, s.total, s.breakdown_json FROM scores s JOIN players p ON p.id = s.player_id WHERE s.contest_id = ?1 ORDER BY 1, 2',
    )
      .bind(CONTEST)
      .all<{ callsign: string; board: string; total: number; breakdown_json: string }>()
  ).results;

describe('runImport', () => {
  beforeEach(() => scrabbleIn('judging'));

  it('gives the dry run’s scores for every entrant and board (SC-002)', async () => {
    const dry = await dryRun(env.DB, refStore(), await input());
    const r = await runImport(env.DB, refStore(), await input());
    expect(r).toMatchObject({ ok: true, done: true, stoppedForBudget: false });
    const stored = await scoresOf();
    for (const s of dry.scores)
      for (const b of s.boards) {
        const row = stored.find((x) => x.callsign === s.callsign && x.board === b.board);
        expect(row?.total, `${s.callsign} ${b.board}`).toBe(b.total);
        expect(JSON.parse(row!.breakdown_json)).toEqual(b.breakdown);
      }
    expect(stored.find((x) => x.callsign === 'G0TST' && x.board === 'year')?.total).toBe(295);
  });

  it('creates records with no credential, entries by the organiser, and one completed import each', async () => {
    await runImport(env.DB, refStore(), await input());
    expect(await count("SELECT count(*) AS n FROM players WHERE status = 'active'")).toBe(3);
    expect(await count('SELECT count(*) AS n FROM credentials')).toBe(0);
    const g0tst = (await playerIdOf('G0TST'))!;
    expect(
      await env.DB.prepare('SELECT status, grp, entered_by, first_upload_at FROM entries WHERE contest_id = ?1 AND player_id = ?2')
        .bind(CONTEST, g0tst)
        .first(),
    ).toEqual({
      status: 'active',
      grp: 'SWINDON',
      entered_by: 'organiser',
      first_upload_at: Date.parse('2026-01-05T12:00:00Z') / 1000,
    });
    const imp = await env.DB.prepare('SELECT id, mode, status, source, records_accepted FROM imports WHERE player_id = ?1')
      .bind(g0tst)
      .first<Record<string, unknown>>();
    expect(imp).toMatchObject({ mode: 'merge', status: 'completed', source: `Organiser re-run: ${CONTEST}`, records_accepted: 8 });
    expect(await count('SELECT count(*) AS n FROM contacts WHERE player_id = ?1 AND first_import_id = ?2 AND created_at = qso_at', g0tst, imp!.id)).toBe(8);
    expect(await env.DB.prepare('SELECT created_player, contacts, complete, import_id FROM rerun_entrants WHERE player_id = ?1').bind(g0tst).first()).toEqual({
      created_player: 1,
      contacts: 8,
      complete: 1,
      import_id: imp!.id,
    });
  });

  it('records the public note and one audit row, and writes no activity (FR-016)', async () => {
    await runImport(env.DB, refStore(), await input());
    expect((await env.DB.prepare('SELECT note FROM contest_reruns WHERE contest_id = ?1').bind(CONTEST).first<{ note: string }>())?.note).toMatch(
      /^Played on the club's earlier scoring service in 2026; re-run on this site from the members' logs\.$/,
    );
    const audit = (await env.DB.prepare("SELECT actor, target, reason, detail_json FROM audit_log WHERE action = 'rerun.import'").all<Record<string, string>>())
      .results;
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ actor: 'organiser:test', target: CONTEST, reason: 'Re-run 2026 from the logs' });
    expect(JSON.parse(audit[0]!.detail_json!)).toMatchObject({
      entrantsCreated: 3,
      entriesCreated: 3,
      contactsStored: expect.any(Number),
      stoppedForBudget: false,
      files: { 'entrants.json': expect.stringMatching(/^[0-9a-f]{64}$/), 'log-G0TST.adi': expect.stringMatching(/^[0-9a-f]{64}$/) },
    });
    expect(await count("SELECT count(*) AS n FROM audit_log WHERE action LIKE 'entry.%'")).toBe(0);
    expect(await count('SELECT count(*) AS n FROM activity')).toBe(0);
    // 030: nor the organiser's activity summaries: a re-run is the organiser's load, not members' uploads.
    for (const t of ['activity_weeks', 'member_activity', 'import_scheme_counts']) expect(await count(`SELECT count(*) AS n FROM ${t}`), t).toBe(0);
  });

  it('keeps an organiser’s note from the first run when a later run gives none', async () => {
    await runImport(env.DB, refStore(), { ...(await input()), note: 'Scored again from the logs.' });
    await runImport(env.DB, refStore(), await input());
    expect((await env.DB.prepare('SELECT note FROM contest_reruns').first<{ note: string }>())?.note).toBe('Scored again from the logs.');
  });

  it('reuses an existing account and leaves other contests alone', async () => {
    await env.DB.prepare("INSERT INTO players (callsign, status, created_at, updated_at) VALUES ('G4AND', 'active', 0, 0)").run();
    await registerContest({ ...scrabble2026, id: 'other-2026', title: 'Other' }, 'open', SETUP_AT);
    await env.DB.prepare("UPDATE contests SET status = 'final' WHERE id = 'other-2026'").run();
    await runImport(env.DB, refStore(), await input());
    expect(await count("SELECT count(*) AS n FROM players WHERE callsign = 'G4AND'")).toBe(1);
    expect(
      await env.DB.prepare("SELECT created_player FROM rerun_entrants WHERE player_id = (SELECT id FROM players WHERE callsign = 'G4AND')").first(),
    ).toEqual({
      created_player: 0,
    });
    expect(await count("SELECT count(*) AS n FROM scores WHERE contest_id = 'other-2026'")).toBe(0);
  });

  it('changes nothing the second time (SC-003)', async () => {
    await runImport(env.DB, refStore(), await input());
    const tables = async () =>
      JSON.stringify(
        await Promise.all(
          ['contacts', 'entries', 'players', 'imports', 'credits', 'rerun_entrants'].map(
            async (t) => (await env.DB.prepare(`SELECT * FROM ${t} ORDER BY 1, 2`).all()).results,
          ),
        ),
      );
    const before = await tables();
    const again = await runImport(env.DB, refStore(), await input());
    expect(again).toMatchObject({ ok: true, done: true, stored: 0, created: 0, entered: 0 });
    expect(again.ok && again.plan.toStore).toBe(0);
    expect(await tables()).toBe(before);
  });

  it('writes nothing on a blocking problem', async () => {
    const f = sourceFiles();
    const before = await digest();
    const r = await runImport(env.DB, refStore(), await input({ ...f, logs: { ...f.logs, 'log-M0NEW.adi': '' } }));
    expect(r).toMatchObject({ ok: false });
    expect(await digest()).toBe(before);
  });

  it('leaves the contest refusing uploads from imported members (SC-006)', async () => {
    await runImport(env.DB, refStore(), await input());
    const id = (await playerIdOf('G0TST'))!;
    const store = createScoringStore(env.DB, refStore(), { playerId: id, callsign: 'G0TST' }, RERUN_NOW);
    const records = parseAdif(sourceFiles().logs['log-G0TST.adi']!).records.map((r) => recordToQsoInput(r, { extended: true }));
    const p = await store.prepare(records, { playerId: id, now: RERUN_NOW, request: {} as never });
    expect(p.accepted).toHaveLength(0);
    expect(new Set(p.rejections.map((x) => x.code))).toEqual(new Set(['OUTSIDE_OPEN_CONTESTS']));
  });
});
