/** 028 T024 (US2; contracts/cli.md): `entrants home-countries`, the backfill of entries' home countries. */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { registerAs } from '../../apps/worker/test/client.js';
import { resetDb } from '../../apps/worker/test/helpers.js';
import { NOW, playerId, setupWae } from '../../apps/worker/test/scoring-helpers.js';
import { runCommand } from './commands.js';

const run = (argv: string[]) => runCommand({ db: env.DB, now: NOW, actor: 'organiser@club' }, argv);
const homes = async () =>
  Object.fromEntries(
    (
      await env.DB.prepare('SELECT p.callsign, e.home_entity AS h FROM entries e JOIN players p ON p.id = e.player_id ORDER BY p.callsign').all<{
        callsign: string;
        h: string | null;
      }>()
    ).results.map((r) => [r.callsign, r.h]),
  );
const version = async () => (await env.DB.prepare("SELECT scores_version AS v FROM contest_versions WHERE contest_id = 'wae-2027'").first<{ v: number }>())?.v;

beforeEach(async () => {
  await resetDb();
  await setupWae(['G4AAA', 'GM4BBB', 'G4CCC']);
  for (const [call, home] of [
    ['G4AAA', null], // to set
    ['GM4BBB', 'G'], // to change
    ['G4CCC', 'G'], // already right
  ] as const) {
    await registerAs(call, { now: NOW });
    await env.DB.prepare(
      "INSERT INTO entries (contest_id, player_id, status, entered_at, entered_by, updated_at, home_entity) VALUES ('wae-2027', ?1, 'active', 0, 'entrant', 0, ?2)",
    )
      .bind(await playerId(call), home)
      .run();
  }
});

describe('entrants home-countries', () => {
  it('a dry run writes nothing and reports what it would do', async () => {
    const before = await homes();
    const r = await run(['entrants', 'home-countries', 'wae-2027']);
    expect(r.code).toBe(0);
    expect(r.json).toEqual([
      {
        contest: 'wae-2027',
        set: 1,
        changed: 1,
        right: 1,
        sample: [
          { callsign: 'G4AAA', from: null, to: 'G' },
          { callsign: 'GM4BBB', from: 'G', to: 'GM' },
        ],
      },
    ]);
    expect(r.text).toMatch(/wae-2027: 1 to set, 1 to change, 1 already right/);
    expect(r.text).toMatch(/G4AAA: — → G/);
    expect(r.text).toMatch(/Dry run/);
    expect(await homes()).toEqual(before);
  });

  it('--apply needs a reason', async () => {
    expect((await run(['entrants', 'home-countries', 'wae-2027', '--apply'])).code).toBe(2);
    expect((await run(['entrants', 'home-countries'])).code).toBe(2);
  });

  it('--apply writes only the changes, bumps the public version, audits, and a second run changes nothing', async () => {
    const v0 = await version();
    const r = await run(['entrants', 'home-countries', '--all', '--apply', '--reason', 'Flags beside callsigns']);
    expect(r.code).toBe(0);
    expect(await homes()).toEqual({ G4AAA: 'G', GM4BBB: 'GM', G4CCC: 'G' });
    expect(await version()).not.toBe(v0);
    expect(
      await env.DB.prepare("SELECT actor, action, target, reason, detail_json FROM audit_log WHERE action = 'entrants.home_countries'")
        .all()
        .then((x) => x.results),
    ).toEqual([
      { actor: 'organiser:organiser@club', action: 'entrants.home_countries', target: 'wae-2027', reason: 'Flags beside callsigns', detail_json: '{"rows":2}' },
    ]);

    const v1 = await version();
    const again = await run(['entrants', 'home-countries', '--all', '--apply', '--reason', 'again']);
    expect(again.json).toEqual([{ contest: 'wae-2027', set: 0, changed: 0, right: 3, sample: [] }]);
    expect(await version()).toBe(v1);
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'entrants.home_countries'").first<{ n: number }>())!.n).toBe(1);
  });

  it('--all skips a contest with no country file applied yet; naming that contest still refuses', async () => {
    await env.DB.prepare(
      "INSERT INTO contests (id, title, status, rules_json, rules_hash, starts_at, ends_at, uploads_close_at, created_at, updated_at) SELECT 'later-2028', 'Later', status, rules_json, rules_hash, starts_at, ends_at, uploads_close_at, created_at, updated_at FROM contests WHERE id = 'wae-2027'",
    ).run();
    const r = await run(['entrants', 'home-countries', '--all']);
    expect(r.code).toBe(0);
    expect(r.json).toEqual([expect.objectContaining({ contest: 'wae-2027', set: 1, changed: 1, right: 1 })]);
    expect(r.text).toMatch(/later-2028: skipped, no country file yet/);
    await expect(run(['entrants', 'home-countries', 'later-2028'])).rejects.toThrow(/reference-data|country file/);
  });
});
