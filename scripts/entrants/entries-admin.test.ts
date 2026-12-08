/** 004 T068 (US6 AS3; FR-017, FR-019, FR-027): the organiser corrects entries. */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import wae2027 from '../../contests/presets/wae-2027.json';
import { markFirstUploadStmt } from '../../apps/worker/src/entries/service.js';
import { DAY, loadLists, registerAs, registerContest, setSetting, T0 } from '../../apps/worker/test/client.js';
import { runCommand } from './commands.js';

const run = (argv: string[], now = T0) => runCommand({ db: env.DB, now, actor: 'org' }, argv);
const counties = {
  ...wae2027,
  id: 'counties',
  title: 'Counties (test)',
  entry: { ...wae2027.entry, declarations: [{ id: 'power', label: 'Power', options: ['10W', '100W'], lock: 'on-first-upload' }] },
};
const UPLOADS_CLOSE = Date.UTC(2027, 11, 5) / 1000;

beforeEach(async () => {
  await setSetting('registration.mode', 'open');
  await loadLists({ members: ['M1DST'], invited: [{ value: 'M0ANA', group: 'ANDOVER' }] });
  await registerContest(wae2027, 'open');
  await registerContest(counties, 'open');
});

describe('entries commands', () => {
  it('set-group moves an entry to another club: audited, in the public changelog, re-score requested (US6 AS3)', async () => {
    const { c } = await registerAs('M0ANA');
    await c.post('/contests/wae-2027/entry', {});
    const r = await run(['entries', 'set-group', 'wae-2027', 'M0ANA', 'swindon', '--reason', 'Moved clubs in March']);
    expect(r.code).toBe(0);
    expect(await env.DB.prepare('SELECT grp FROM entries').first()).toEqual({ grp: 'SWINDON' });
    expect(await env.DB.prepare("SELECT kind, text FROM changelog_entries WHERE contest_id = 'wae-2027'").first()).toEqual({
      kind: 'entrant-group',
      text: "An entrant's club was corrected: Moved clubs in March",
    });
    expect(await env.DB.prepare("SELECT actor, reason FROM audit_log WHERE action = 'entry.set-group'").first()).toEqual({
      actor: 'organiser:org',
      reason: 'Moved clubs in March',
    });
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM rescore_requests WHERE kind = 'entrant'").first<{ n: number }>())!.n).toBe(1);
    await run(['entries', 'set-group', 'wae-2027', 'M0ANA', 'ANDOVER', '--reason', 'personal matter', '--private']);
    expect((await env.DB.prepare('SELECT text FROM changelog_entries ORDER BY id DESC').first<{ text: string }>())!.text).toBe(
      "An entrant's club was corrected.",
    );
  });

  it('set-declaration overrides a lock but not an unknown option', async () => {
    const { c } = await registerAs('M1DST');
    await c.post('/contests/counties/entry', { declarations: { power: '10W' } });
    const id = (await env.DB.prepare("SELECT id FROM players WHERE callsign = 'M1DST'").first<{ id: number }>())!.id;
    await markFirstUploadStmt(env.DB, 'counties', id, T0 + DAY).run();
    expect((await run(['entries', 'set-declaration', 'counties', 'M1DST', 'power=100W', '--reason', 'declared wrongly'])).code).toBe(0);
    expect(await env.DB.prepare('SELECT declarations_json FROM entries').first()).toEqual({ declarations_json: '{"power":"100W"}' });
    expect(await env.DB.prepare('SELECT old_value, new_value, actor, reason FROM declaration_changes ORDER BY id DESC').first()).toEqual({
      old_value: '10W',
      new_value: '100W',
      actor: 'organiser:org',
      reason: 'declared wrongly',
    });
    const bad = await run(['entries', 'set-declaration', 'counties', 'M1DST', 'power=5W', '--reason', 'x']);
    expect(bad.code).toBe(1);
    expect(bad.text).toMatch(/isn't one of the power options/);
  });

  it('withdraw and restore, with a changelog entry for the organiser’s withdrawal', async () => {
    const { c } = await registerAs('M1DST');
    await c.post('/contests/wae-2027/entry', {});
    expect((await run(['entries', 'withdraw', 'wae-2027', 'M1DST', '--reason', 'entered by mistake'])).code).toBe(0);
    expect(await env.DB.prepare('SELECT status, withdrawn_by FROM entries').first()).toEqual({ status: 'withdrawn', withdrawn_by: 'organiser' });
    expect(await env.DB.prepare('SELECT kind, text FROM changelog_entries').first()).toEqual({
      kind: 'entrant-withdrawn',
      text: 'M1DST was withdrawn by the organiser: entered by mistake',
    });
    expect((await run(['entries', 'restore', 'wae-2027', 'M1DST', '--reason', 'my error'])).code).toBe(0);
    expect(await env.DB.prepare('SELECT status FROM entries').first()).toEqual({ status: 'active' });
  });

  it('add works after uploads close, and is refused once the contest is final', async () => {
    await registerAs('M1DST');
    const late = await run(['entries', 'add', 'wae-2027', 'M1DST', '--reason', 'paper log arrived'], UPLOADS_CLOSE + DAY);
    expect(late.code).toBe(0);
    expect(await env.DB.prepare('SELECT entered_by FROM entries').first()).toEqual({ entered_by: 'organiser' });
    await env.DB.prepare("UPDATE contests SET status = 'final'").run();
    await registerAs('G4OED');
    const final = await run(['entries', 'add', 'wae-2027', 'G4OED', '--reason', 'x'], UPLOADS_CLOSE + 2 * DAY);
    expect(final.code).toBe(1);
    expect(final.text).toMatch(/final/);
  });

  it('needs a reason', async () => {
    await registerAs('M1DST');
    expect((await run(['entries', 'withdraw', 'wae-2027', 'M1DST'])).code).toBe(2);
  });
});
