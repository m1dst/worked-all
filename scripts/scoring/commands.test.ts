/** 005 T031: the organiser's scoring commands, over the test D1. */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { resetDb } from '../../apps/worker/test/helpers.js';
import { scriptedSeason, SEASON_END } from '../../apps/worker/test/season-005.js';
import { dayOf } from '../../apps/worker/src/scoring/usage.js';
import { parseArgs, runCommand, runnerBoundIn, writesData } from './commands.js';

const ctx = (runnerBound = false) => ({ db: env.DB, now: SEASON_END, actor: 'tester', runnerBound });
const run = (...argv: string[]) => runCommand(ctx(), argv);
const runBound = (...argv: string[]) => runCommand(ctx(true), argv);

/** Today's ledger, as the guards read it. */
async function usage(rowsRead: number, rowsWritten = 0) {
  await env.DB.prepare(
    `INSERT INTO usage_daily (day, rows_written, scoring_rows_read) VALUES (?1, ?2, ?3)
       ON CONFLICT (day) DO UPDATE SET rows_written = excluded.rows_written, scoring_rows_read = excluded.scoring_rows_read`,
  )
    .bind(dayOf(SEASON_END), rowsWritten, rowsRead)
    .run();
}
const queueRequest = () =>
  env.DB.prepare(
    'INSERT INTO rescore_requests (contest_id, kind, detail_json, created_at) VALUES (\'wae-2027\', \'list\', \'{"list":"members","revision":9,"values":["G4OED"]}\', 1)',
  ).run();
const switchValue = async () =>
  (await env.DB.prepare("SELECT value_json FROM settings WHERE key = 'scoring.runner'").first<{ value_json: string }>())?.value_json ?? null;
const runnerAudit = async () =>
  (
    await env.DB.prepare("SELECT actor, action, target, reason, detail_json FROM audit_log WHERE action = 'scoring.runner.set' ORDER BY id").all<{
      actor: string;
      action: string;
      target: string;
      reason: string;
      detail_json: string;
    }>()
  ).results;

beforeEach(async () => {
  await resetDb();
  await scriptedSeason();
});

describe('npm run scoring', () => {
  it('rebuild says identical after the season, finds tampering, and --apply fixes it with an audit row', async () => {
    const same = await run('rebuild', 'wae-2027');
    expect(same.code).toBe(0);
    expect(same.text).toMatch(/wae-2027: identical \(3 entrants\)/);

    await env.DB.prepare(
      "UPDATE credits SET points = points + 1 WHERE (contest_id, player_id, board, key) = (SELECT contest_id, player_id, board, key FROM credits WHERE board = 'overall' ORDER BY contest_id, player_id, board, key LIMIT 1)",
    ).run();
    const diff = await run('rebuild', 'wae-2027');
    expect(diff.code).toBe(1);
    expect(diff.text).toMatch(/difference/);
    expect(diff.text).toMatch(/G4OED|M1DST/);

    expect((await run('rebuild', 'wae-2027', '--apply')).code).toBe(2);
    const fixed = await run('rebuild', 'wae-2027', '--apply', '--reason', 'tampering test');
    expect(fixed.code).toBe(0);
    expect((await run('rebuild', 'wae-2027')).code).toBe(0);
    expect(await env.DB.prepare("SELECT actor, action, target, reason FROM audit_log WHERE action = 'scoring.rebuild'").first()).toEqual({
      actor: 'organiser:tester',
      action: 'scoring.rebuild',
      target: 'wae-2027',
      reason: 'tampering test',
    });
  });

  it('requests, jobs and step', async () => {
    expect((await run('requests')).text).toBe('No pending re-score requests.');
    const jobs = await run('jobs', '--contest', 'wae-2027', '--status', 'done');
    expect(jobs.code).toBe(0);
    expect((jobs.json as unknown[]).length).toBeGreaterThan(0);
    await env.DB.prepare(
      'INSERT INTO rescore_requests (contest_id, kind, detail_json, created_at) VALUES (\'wae-2027\', \'list\', \'{"list":"members","revision":9,"values":["G4OED"]}\', 1)',
    ).run();
    expect((await run('requests')).text).toMatch(/list\s+.*not started/);
    const s = await run('step', '--max', '50');
    expect(s.json).toMatchObject({ idle: true });
    expect((await run('requests')).text).toBe('No pending re-score requests.');
    expect((await run('nonsense')).code).toBe(2);
  });

  it('explain prints the engine explanation of one contact', async () => {
    const fp = (await env.DB.prepare("SELECT c.fingerprint FROM credits c WHERE c.board = 'overall' LIMIT 1").first<{ fingerprint: string }>())!.fingerprint;
    const call = fp.split('|')[0]!;
    const r = await run('explain', 'wae-2027', call, fp);
    expect(r.code).toBe(0);
    expect(r.text).toMatch(/overall: counted/);
  });

  // 039 T028 (FR-016, research R9): the pace of what is queued.
  describe('requests: the pace', () => {
    it("is the runner's when the installation has it and the switch is on, from today's reads left", async () => {
      await queueRequest();
      await usage(600_000);
      const r = await runBound('requests');
      expect(r.code).toBe(0);
      expect(r.text).toContain("Pace: scoring runner, about 950,000 re-checks a day (1.9 M of today's 2.5 M reads left).");
      expect(r.text).toMatch(/\n {6}(About \d+ (minute|hour|day)s?|Under a minute) for what is queued\.$/);
    });

    it("is the scheduled run's when the installation has no runner, or the switch is off", async () => {
      await queueRequest();
      await usage(0);
      expect((await run('requests')).text).toContain('Pace: scheduled run only, about 288,000 re-checks a day.');
      await env.DB.prepare("INSERT INTO settings (key, value_json, updated_at) VALUES ('scoring.runner', ?1, 1)").bind(JSON.stringify('off')).run();
      expect((await runBound('requests')).text).toContain('Pace: scheduled run only, about 288,000 re-checks a day.');
    });

    it('says when a guard is the limit, and when scoring resumes', async () => {
      await queueRequest();
      await usage(2_500_000);
      const reads = await runBound('requests');
      expect(reads.text).toContain("Pace: paused until 00:00 UTC: today's 2.5 M scoring reads are used. Then scoring runner, about 1,250,000 re-checks a day.");
      await usage(0, 90_000);
      const writes = await run('requests');
      expect(writes.text).toContain(
        "Pace: paused until 00:00 UTC: today's 90,000 rows written are used. Then scheduled run only, about 288,000 re-checks a day.",
      );
      expect((writes.json as { pace: unknown }).pace).toMatchObject({ by: 'cron', paused: 'writes' });
    });

    it('stays quiet with nothing queued, and its JSON keeps the same shape', async () => {
      const r = await runBound('requests');
      expect(r.text).toBe('No pending re-score requests.');
      expect(r.json).toEqual({ requests: [], pace: null });
    });

    // Follow-up to 039: the estimate counts only the entrants a request will re-score.
    describe('what is queued', () => {
      const queued = async () => ((await runBound('requests')).json as { pace: { queued: number } }).pace.queued;
      const contactsOf = async (where: string) =>
        (
          await env.DB.prepare(
            `SELECT COUNT(*) AS n FROM contacts c JOIN entries e ON e.player_id = c.player_id WHERE e.contest_id = 'wae-2027' AND e.status <> 'withdrawn' ${where}`,
          ).first<{ n: number }>()
        )!.n;
      const entrant = async () =>
        (await env.DB.prepare("SELECT player_id FROM entries WHERE contest_id = 'wae-2027' AND status <> 'withdrawn' ORDER BY player_id LIMIT 1").first<{
          player_id: number;
        }>())!.player_id;
      const queueEntrant = (player: number, cause: string) =>
        env.DB.prepare(
          "INSERT INTO rescore_requests (contest_id, kind, detail_json, created_at) VALUES ('wae-2027', 'entrant', json_object('player', ?1, 'cause', ?2), 1)",
        )
          .bind(player, cause)
          .run();
      const setStatus = (status: string) => env.DB.prepare("UPDATE contests SET status = ?1 WHERE id = 'wae-2027'").bind(status).run();

      beforeEach(async () => {
        await setStatus('judging');
        await usage(0);
      });

      it('an entrant request counts only that entrant', async () => {
        const player = await entrant();
        await queueEntrant(player, 'organiser');
        const own = await contactsOf(`AND e.player_id = ${player}`);
        expect(own).toBeGreaterThan(0);
        expect(own).toBeLessThan(await contactsOf(''));
        expect(await queued()).toBe(own);
      });

      it('a list request counts every entrant, and an entrant it also names is counted once', async () => {
        await queueRequest();
        await queueEntrant(await entrant(), 'organiser');
        expect(await queued()).toBe(await contactsOf(''));
      });

      it('a request that makes no jobs counts nothing: a final or draft contest, a withdrawal, a deletion', async () => {
        await queueEntrant(await entrant(), 'withdrawal');
        await queueEntrant(await entrant(), 'deletion');
        expect(await queued()).toBe(0);
        await queueRequest();
        await setStatus('final');
        expect(await queued()).toBe(0);
        await setStatus('draft');
        expect(await queued()).toBe(0);
      });
    });
  });

  // 039 T031 (FR-012): the runner switch.
  describe('runner on|off', () => {
    it('needs on or off, and a reason', async () => {
      expect((await run('runner')).code).toBe(2);
      expect((await run('runner', 'maybe', '--reason', 'r')).code).toBe(2);
      const noReason = await run('runner', 'off');
      expect(noReason.code).toBe(2);
      expect(noReason.text).toMatch(/--reason/);
      expect(await switchValue()).toBeNull();
      expect(await runnerAudit()).toEqual([]);
    });

    it('switches off and on with one audit row each, and prints the state line', async () => {
      const off = await run('runner', 'off', '--reason', 'testing the fallback');
      expect(off.code).toBe(0);
      expect(off.text).toBe('Scoring runner off. The scheduled run scores alone, every 5 minutes.');
      expect(await switchValue()).toBe('"off"');
      const on = await runCommand({ ...ctx(), actor: 'g4oed' }, ['runner', 'on', '--reason', 'done testing']);
      expect(on.code).toBe(0);
      expect(on.text).toMatch(/^Scoring runner on\. /);
      expect(await switchValue()).toBe('"on"');
      const rows = await runnerAudit();
      expect(rows.map((r) => ({ ...r, detail_json: JSON.parse(r.detail_json) }))).toEqual([
        {
          actor: 'organiser:tester',
          action: 'scoring.runner.set',
          target: 'scoring.runner',
          reason: 'testing the fallback',
          detail_json: { from: 'on', to: 'off' },
        },
        { actor: 'organiser:g4oed', action: 'scoring.runner.set', target: 'scoring.runner', reason: 'done testing', detail_json: { from: 'off', to: 'on' } },
      ]);
    });

    it('setting the current value again changes nothing and writes no audit row', async () => {
      const same = await run('runner', 'on', '--reason', 'already on');
      expect(same.code).toBe(0);
      expect(same.text).toBe('Scoring runner already on. Nothing changed.');
      expect(await switchValue()).toBeNull();
      await run('runner', 'off', '--reason', 'r');
      const again = await run('runner', 'off', '--reason', 'r again');
      expect(again.text).toBe('Scoring runner already off. Nothing changed.');
      expect(await runnerAudit()).toHaveLength(1);
    });

    it('asks before writing to the live database, as the other writes do (--env remote)', () => {
      expect(writesData(parseArgs(['runner', 'off', '--reason', 'r']))).toBe(true);
      expect(writesData(parseArgs(['step']))).toBe(true);
      expect(writesData(parseArgs(['requests']))).toBe(false);
    });
  });

  it("knows whether an installation's config declares the runner", () => {
    expect(runnerBoundIn('{ "durable_objects": { "bindings": [{ "name": "SCORING_RUNNER", "class_name": "ScoringRunner" }] } }')).toBe(true);
    expect(runnerBoundIn('{\n  // "name": "SCORING_RUNNER"\n  "name": "worked-all"\n}')).toBe(false);
    expect(runnerBoundIn('{ "name": "worked-all" }')).toBe(false);
  });
});
