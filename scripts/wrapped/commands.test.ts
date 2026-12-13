/** 029 T011 (contracts/cli.md): `admin wrapped <year> [publish|off|preview-picture]`. */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { registerAs } from '../../apps/worker/test/client.js';
import { resetDb } from '../../apps/worker/test/helpers.js';
import { playerId, setupWae } from '../../apps/worker/test/scoring-helpers.js';
import type { AdminContext } from '../admin/context.js';
import { runAdminCommand } from '../admin/commands.js';
import { route, writes } from '../admin/dispatch.js';

const NOW = Date.UTC(2027, 11, 3, 12) / 1000;
const ctx: AdminContext = { db: env.DB, now: NOW, actor: 'organiser:owner', environment: 'local', database: 'test', readFile: async () => '' };
let picture: Uint8Array | null = null;
const run = (argv: string[]) => runAdminCommand(ctx, 'wrapped', null, argv, { backups: () => [], wrappedPicture: async () => picture });
const T = (m: number, d: number, h = 12) => Date.UTC(2027, m - 1, d, h) / 1000;
let seq = 0;

async function contacts(call: string, n: number, worked = ['DL1TST', 'F4TST', 'EI4TST'], at = T(3, 1)) {
  const pid = await playerId(call);
  const stmts = Array.from({ length: n }, (_, i) =>
    env.DB.prepare(
      "INSERT INTO contacts (player_id, fingerprint, station_call, station_source, worked_call, qso_at, band, mode, created_at, updated_at) VALUES (?1, ?2, ?3, 'station_callsign', ?4, ?5, '20m', 'SSB', 0, 0)",
    ).bind(pid, `f${++seq}`, call, worked[i % worked.length], at + i * 3600),
  );
  for (let i = 0; i < stmts.length; i += 200) await env.DB.batch(stmts.slice(i, i + 200));
}
const rows = async (t: string) => (await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${t}`).first<{ n: number }>())!.n;
const audits = async () =>
  (await env.DB.prepare("SELECT action, target, reason, detail_json FROM audit_log WHERE action LIKE 'wrapped.%' ORDER BY id").all()).results;

describe('admin wrapped', () => {
  beforeEach(async () => {
    await resetDb();
    seq = 0;
    picture = null;
    await setupWae(['G4WRA', 'G4WRB', 'G4WRC', 'G4WRD']);
    for (const c of ['G4WRA', 'G4WRB', 'G4WRC', 'G4WRD']) await registerAs(c, { now: T(1, 2) });
    await contacts('G4WRA', 12);
    await contacts('G4WRB', 5);
    await contacts('G4WRC', 20, ['JA1TST', 'K1TST']);
    await env.DB.prepare("UPDATE players SET wrapped_choice = 'none' WHERE callsign = 'G4WRD'").run();
    await contacts('G4WRD', 3);
  });

  it('routes as an admin group; only publish, off and preview-picture write', () => {
    expect(route(['wrapped', '2027'])).toEqual({ kind: 'admin', group: 'wrapped', command: null, argv: ['2027'] });
    expect(writes('wrapped', null, ['2027'])).toBe(false);
    for (const a of ['publish', 'off', 'preview-picture']) expect(writes('wrapped', null, ['2027', a])).toBe(true);
  });

  it('refuses a bad year, a period outside the year, --from after --to, and publish without a reason', async () => {
    expect((await run(['27'])).code).toBe(2);
    expect((await run(['2027', '--to', '2028-01-05'])).code).toBe(2);
    expect((await run(['2027', '--from', '2027-06-01', '--to', '2027-05-01'])).code).toBe(2);
    expect((await run(['2027', '--from', '2027-02-30'])).code).toBe(2);
    expect((await run(['2027', 'publish'])).code).toBe(2);
    expect((await run(['2027', 'sideways'])).code).toBe(2);
  });

  it('previews without writing: members, short ones, opted out, cards and the club card', async () => {
    const r = await run(['2027']);
    expect(r.code).toBe(0);
    expect(r.text).toMatch(/Year on the Air 2027: 2027-01-01 to 2027-11-30 \(UTC\)/);
    expect(r.text).toMatch(/Members with a story: 3 \(1 short\)/);
    expect(r.text).toMatch(/Left out by their choice: G4WRD/);
    expect(r.text).toMatch(/Club card: 3 members, 37 contacts/);
    expect(r.text).toMatch(/Preview: nothing was written/);
    expect([await rows('wrapped_years'), await rows('wrapped_members'), await audits()]).toEqual([0, 0, []]);
  });

  it('publishes one row per member and one for the club, audited; republish replaces; off removes', async () => {
    picture = new Uint8Array([137, 80, 78, 71]);
    const r = await run(['2027', 'publish', '--reason', 'Christmas dinner']);
    expect(r.code).toBe(0);
    expect(r.text).toMatch(/Published: 3 member stories and the club card/);
    expect(r.text).toMatch(/Link-preview picture: made/);
    expect([await rows('wrapped_years'), await rows('wrapped_members'), await rows('wrapped_club')]).toEqual([1, 3, 1]);
    const y = await env.DB.prepare('SELECT showing, members, og_version, length(og_png) AS bytes FROM wrapped_years').first();
    expect(y).toEqual({ showing: 1, members: 3, og_version: 1, bytes: 4 });
    const fig = JSON.parse(
      (await env.DB.prepare("SELECT figures_json FROM wrapped_members m JOIN players p ON p.id = m.player_id WHERE p.callsign = 'G4WRC'").first<{
        figures_json: string;
      }>())!.figures_json,
    );
    expect(fig).toMatchObject({ v: 1, callsign: 'G4WRC', contacts: 20 });
    expect(await env.DB.prepare("SELECT 1 FROM wrapped_members m JOIN players p ON p.id = m.player_id WHERE p.callsign = 'G4WRD'").first()).toBeNull();

    await contacts('G4WRB', 10, ['PA1TST'], T(4, 1));
    const again = await run(['2027', 'publish', '--reason', 'late uploads']);
    expect(again.text).toMatch(/Republished/);
    expect(await rows('wrapped_members')).toBe(3);
    const a = await audits();
    expect(a.map((x) => [x.action, x.reason])).toEqual([
      ['wrapped.publish', 'Christmas dinner'],
      ['wrapped.picture', 'Christmas dinner'],
      ['wrapped.publish', 'late uploads'],
      ['wrapped.picture', 'late uploads'],
    ]);
    expect(JSON.parse(a[0]!.detail_json as string)).toEqual({
      members: 3,
      club: true,
      countryVersion: expect.any(String),
      from: '2027-01-01',
      to: '2027-11-30',
      republish: false,
    });
    expect(JSON.parse(a[2]!.detail_json as string)).toMatchObject({ republish: true });

    const off = await run(['2027', 'off', '--reason', 'done']);
    expect(off.text).toMatch(/taken down: 3 member stories/);
    expect([await rows('wrapped_years'), await rows('wrapped_members'), await rows('wrapped_club')]).toEqual([0, 0, 0]);
    expect((await audits()).at(-1)).toMatchObject({ action: 'wrapped.off', target: '2027', reason: 'done' });
    expect((await run(['2027', 'off', '--reason', 'again'])).text).toMatch(/no 2027 edition to take down/);
  });

  it('publishes without a picture when no browser is installed, and says how to add one', async () => {
    const r = await run(['2027', 'publish', '--reason', 'x']);
    expect(r.code).toBe(0);
    expect(r.text).toMatch(/npx playwright install chromium/);
    expect((await env.DB.prepare('SELECT og_png FROM wrapped_years').first<{ og_png: unknown }>())!.og_png).toBeNull();
  });

  it('leaves out the club card with fewer than 3 members taking part', async () => {
    await env.DB.prepare("UPDATE players SET wrapped_choice = 'none' WHERE callsign IN ('G4WRB', 'G4WRC')").run();
    const r = await run(['2027', 'publish', '--reason', 'x']);
    expect(r.text).toMatch(/Club card: not shown/);
    expect(await rows('wrapped_club')).toBe(0);
  });
});
