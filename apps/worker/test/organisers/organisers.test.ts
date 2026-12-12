/**
 * 024: organisers in the site. The role and its safeguards (US4), the guard (FR-006, FR-007),
 * approvals with the command line's effect and audit rows (US1, FR-012), contests through the same
 * services (US2, FR-017), and organiser email (US3) with a fake `send_email` binding.
 */
import { env } from 'cloudflare:test';
import { AVATAR_FIXTURES } from '../../../../tests/fixtures/avatars/fixtures.js';
import { beforeEach, describe, expect, it } from 'vitest';
import { setFunAwards } from '../../src/results/fun.js';
import monthly2028 from '../../../../contests/presets/monthly-2028.json';
import { issueRecovery } from '../../src/entrants/recovery.js';
import { exportFor } from '../../src/entrants/export.js';
import { deleteAccount } from '../../src/entrants/deletion.js';
import type { OrganiserMailer } from '../../src/env.js';
import { organiserDigestJob } from '../../src/organisers/digest-job.js';
import { addOrganiser, removeOrganiser } from '../../src/organisers/role.js';
import { createD1RefStore } from '../../src/refdata/d1-store.js';
import { syncFromText } from '../../src/refdata/sync-job.js';
import { client, DAY, registerAs, setSetting, T0, type Client } from '../client.js';
import { countingDb, resetDb } from '../helpers.js';

const db = () => env.DB;
const audit = async (action: string) =>
  (await db().prepare('SELECT actor, action, target, reason, detail_json FROM audit_log WHERE action = ?1 ORDER BY id').bind(action).all()).results;

async function organiser(callsign: string, opts: Parameters<typeof registerAs>[1] = {}): Promise<Client> {
  const { c } = await registerAs(callsign, opts);
  await addOrganiser(db(), { callsign, actor: 'organiser:cli', reason: 'test', now: T0 });
  return c;
}

/** A fake binding: records sends; addresses in `refuse` fail as the free plan does for unverified ones. */
function mailer(refuse: string[] = []) {
  const sent: { to: string; subject: string; text: string }[] = [];
  const m: OrganiserMailer = {
    async send(msg) {
      if (refuse.includes(msg.to)) throw Object.assign(new Error('recipient not allowed'), { code: 'E_RECIPIENT_PLAN_RESTRICTED' });
      sent.push(msg);
      return {};
    },
  };
  return { m, sent, env: { EMAIL: m, ORGANISER_EMAIL_FROM: 'organisers@club.example' } };
}

beforeEach(async () => {
  await resetDb();
  await setSetting('registration.mode', 'open');
});

describe('the role', () => {
  it('needs a registered, active entrant, refuses duplicates, audits and notices every change', async () => {
    await expect(addOrganiser(db(), { callsign: 'M0NONE', actor: 'cli', reason: 'x', now: T0 })).rejects.toMatchObject({
      details: { reason: 'not_registered' },
    });
    await registerAs('M0AAA');
    await addOrganiser(db(), { callsign: 'm0aaa', actor: 'cli', reason: 'first', now: T0 });
    await expect(addOrganiser(db(), { callsign: 'M0AAA', actor: 'cli', reason: 'x', now: T0 })).rejects.toMatchObject({
      details: { reason: 'already_organiser' },
    });
    expect(await audit('organiser.grant')).toEqual([expect.objectContaining({ actor: 'organiser:cli', target: 'M0AAA', reason: 'first' })]);
    expect((await db().prepare('SELECT kind, text FROM organiser_notices').all()).results).toEqual([
      { kind: 'organiser.grant', text: 'M0AAA was made an organiser by cli.' },
    ]);
  });

  it("won't remove the last organiser unless forced (the command line's recovery)", async () => {
    await organiser('M0AAA');
    await expect(removeOrganiser(db(), { callsign: 'M0AAA', actor: 'organiser:M0AAA', reason: 'x', now: T0 })).rejects.toMatchObject({
      details: { reason: 'last_organiser' },
    });
    await removeOrganiser(db(), { callsign: 'M0AAA', actor: 'cli', reason: 'compromised key', now: T0, force: true });
    expect((await db().prepare('SELECT COUNT(*) AS n FROM organisers').first<{ n: number }>())!.n).toBe(0);
  });

  it('goes with the account, and is in the data download', async () => {
    const c = await organiser('M0AAA');
    await c.post('/organiser/me/email', { email: 'me@club.example' });
    const id = (await db().prepare("SELECT id FROM players WHERE callsign = 'M0AAA'").first<{ id: number }>())!.id;
    expect((await exportFor(db(), id, T0))!.organiser).toEqual({ since: expect.any(String), email: 'me@club.example' });
    await deleteAccount(db(), { playerId: id, callsign: 'M0AAA', actor: 'entrant:1', reason: 'gone', now: T0 });
    expect(await db().prepare('SELECT * FROM organisers').first()).toBeNull();
  });
});

describe('the guard', () => {
  it('answers 404 to signed-out visitors and entrants, on reads and writes', async () => {
    const { c: entrant } = await registerAs('M0BBB');
    for (const who of [client(), entrant]) {
      expect((await who.get('/organiser')).status).toBe(404);
      expect((await who.get('/organiser/aliases')).status).toBe(404);
      expect((await who.post('/organiser/recovery', { callsign: 'M0BBB', reason: 'x' })).status).toBe(404);
    }
    expect((await entrant.get('/me/roles')).json).toEqual({ organiser: false, avatar: null });
  });

  it('takes effect on the next request after a removal', async () => {
    const a = await organiser('M0AAA');
    await organiser('M0BBB');
    expect((await a.get('/organiser')).status).toBe(200);
    await removeOrganiser(db(), { callsign: 'M0AAA', actor: 'cli', reason: 'x', now: T0 });
    expect((await a.get('/organiser')).status).toBe(404);
  });

  it('refuses another origin, and needs a reason', async () => {
    const a = await organiser('M0AAA');
    expect((await a.req('POST', '/organiser/recovery', { callsign: 'M0AAA', reason: 'x' }, { Origin: 'https://evil.example' })).status).toBe(403);
    expect((await a.post('/organiser/recovery', { callsign: 'M0AAA' })).json.error.code).toBe('VALIDATION_FAILED');
  });
});

describe('approvals', () => {
  it('027: counts photos waiting for approval, linking to the organiser page and the command', async () => {
    const a = await organiser('M0AAA');
    const uri = (n: string) => `data:image/webp;base64,${AVATAR_FIXTURES[n]!}`;
    const photo = { large: uri('large.webp'), small: uri('small.webp') };
    const before = (await a.get('/me/roles')).json.waiting as number;
    for (const call of ['M0BBB', 'M0CCC']) expect((await (await registerAs(call)).c.post('/me/avatar', photo)).status).toBe(201);
    expect((await a.get('/me/roles')).json.waiting).toBe(before + 1);
    const o = await a.get('/organiser');
    expect(o.json.waiting).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'avatars-waiting',
          text: '2 photos waiting for approval (avatars pending)',
          command: 'npm run admin -- avatars pending --env remote',
          site: '/organiser#avatars',
          count: 2,
        }),
      ]),
    );
  });

  it('lists what is waiting, and approves an alias exactly as the command line does', async () => {
    const a = await organiser('M0AAA');
    const { c: b } = await registerAs('M0BBB');
    await b.post('/me/aliases', { callsign: 'M7BBB' });
    const roles = await a.get('/me/roles');
    expect(roles.json).toMatchObject({ organiser: true, waiting: expect.any(Number) });
    const o = await a.get('/organiser');
    expect(o.json.waiting).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'aliases-waiting', site: '/organiser#aliases', count: 1 })]));
    const list = await a.get('/organiser/aliases');
    expect(list.json.requests).toEqual([expect.objectContaining({ callsign: 'M0BBB', alias: 'M7BBB' })]);
    const r = await a.post(`/organiser/aliases/${list.json.requests[0].id}/approve`, { reason: 'portable' });
    expect(r.status).toBe(200);
    expect(await audit('alias.approve')).toEqual([expect.objectContaining({ actor: 'organiser:M0AAA', target: 'M7BBB', reason: 'portable' })]);
    expect((await a.post(`/organiser/aliases/${list.json.requests[0].id}/reject`, { reason: 'again' })).status).toBe(404);
  });

  it('issues a recovery code once, uncached, with the same audit row as the command line', async () => {
    const a = await organiser('M0AAA');
    await registerAs('M0BBB');
    const r = await a.post('/organiser/recovery', { callsign: 'm0bbb', reason: 'lost key, checked by phone' });
    expect(r.status).toBe(200);
    expect(r.headers.get('Cache-Control')).toBe('no-store');
    expect(r.json).toMatchObject({ callsign: 'M0BBB', code: expect.any(String), restored: false });
    const viaCli = await issueRecovery(db(), { callsign: 'M0BBB', actor: 'M0AAA', reason: 'lost key, checked by phone', now: T0 });
    expect(viaCli.code).not.toBe(r.json.code);
    const rows = await audit('recovery.issue');
    expect(rows.map((x) => ({ actor: x.actor, target: x.target, reason: x.reason }))).toEqual([
      { actor: 'organiser:M0AAA', target: 'M0BBB', reason: 'lost key, checked by phone' },
      { actor: 'organiser:M0AAA', target: 'M0BBB', reason: 'lost key, checked by phone' },
    ]);
  });

  it('shows a held members sync with its removals, and rejects it without touching the list', async () => {
    const a = await organiser('M0AAA');
    const s = createD1RefStore(db());
    const calls = ['G0AAA', 'G0BBB', 'G0CCC', 'G0DDD', 'G0EEE', 'G0FFF', 'G0GGG', 'G0HHH', 'G0III', 'G0JJJ'];
    const text = (cs: string[]) => ['Callsign', ...cs].join('\n') + '\n';
    await syncFromText(s, { list: 'members', source: 'members-csv' }, { text: text(calls), column: 'Callsign', now: T0 - DAY });
    const r = await syncFromText(s, { list: 'members', source: 'members-csv' }, { text: text(calls.slice(0, 6)), column: 'Callsign', now: T0 });
    expect(r.outcome).toBe('held');
    const held = await a.get('/organiser/members/held');
    expect(held.json.runs).toEqual([expect.objectContaining({ runId: r.runId, removes: ['G0GGG', 'G0HHH', 'G0III', 'G0JJJ'], adds: [] })]);
    expect((await a.post(`/organiser/members/${r.runId}/reject`, { reason: 'sheet half-edited' })).status).toBe(200);
    expect((await s.getSyncRun(r.runId))?.status).toBe('superseded');
    expect(await s.countOpen('members')).toBe(10);
    expect(await audit('members.reject')).toEqual([
      expect.objectContaining({ actor: 'organiser:M0AAA', target: `members:${r.runId}`, reason: 'sheet half-edited' }),
    ]);
    expect((await a.post(`/organiser/members/${r.runId}/confirm`, { reason: 'x' })).json.error.code).toBe('ORGANISER_REFUSED');
  });
});

describe('contests', () => {
  const doc = { ...monthly2028, id: 'monthly-2099', title: 'Monthly 2099' };

  it('checks without storing, drafts, publishes with a typed confirmation, and amends with a reason', async () => {
    const a = await organiser('M0AAA');
    const bad = await a.post('/organiser/contests/check', { rules: { ...doc, period: {} } });
    expect(bad.json.ok).toBe(false);
    expect(bad.json.errors.length).toBeGreaterThan(0);
    const good = await a.post('/organiser/contests/check', { rules: JSON.stringify(doc) });
    expect(good.json).toMatchObject({ ok: true, id: 'monthly-2099' });
    expect(await db().prepare("SELECT id FROM contests WHERE id = 'monthly-2099'").first()).toBeNull();

    expect((await a.post('/organiser/contests/draft', { rules: doc, reason: 'next year' })).status).toBe(201);
    // 026 T029: a draft has no fun-award settings to show.
    expect((await a.get('/organiser/contests/monthly-2099')).json.funAwards).toBeNull();
    expect((await a.post('/organiser/contests/monthly-2099/publish', { reason: 'go', confirm: 'wrong' })).json.error.code).toBe('VALIDATION_FAILED');
    const pub = await a.post('/organiser/contests/monthly-2099/publish', { reason: 'go', confirm: 'monthly-2099' });
    expect(pub.json).toMatchObject({ id: 'monthly-2099', status: 'published' });
    expect((await audit('contest.register')).map((r) => [r.actor, JSON.parse(r.detail_json as string).status])).toEqual([
      ['organiser:M0AAA', 'draft'],
      ['organiser:M0AAA', 'published'],
    ]);

    const one = await a.get('/organiser/contests/monthly-2099');
    expect(one.json).toMatchObject({ status: 'published', rules: { id: 'monthly-2099' }, finalise: null, funAwards: { enabled: false, leftOut: [] } });
    await setFunAwards(db(), { contestId: 'monthly-2099', enabled: true, leftOut: ['night-owl', 'marathon'], actor: 'organiser:M0AAA', reason: 'r', now: 1 });
    expect((await a.get('/organiser/contests/monthly-2099')).json.funAwards).toEqual({ enabled: true, leftOut: ['night-owl', 'marathon'] });
    const amended = { ...doc, tagline: 'Amended tagline.' };
    const stale = await a.post('/organiser/contests/monthly-2099/amend', { rules: amended, reason: 'typo', confirm: 'monthly-2099', fromHash: 'old' });
    expect(stale.json.error.code).toBe('ORGANISER_REFUSED');
    const am = await a.post('/organiser/contests/monthly-2099/amend', {
      rules: amended,
      reason: 'typo',
      confirm: 'monthly-2099',
      fromHash: one.json.rulesHash,
    });
    expect(am.status).toBe(200);
    expect(await audit('contest.amend')).toEqual([expect.objectContaining({ actor: 'organiser:M0AAA', target: 'monthly-2099', reason: 'typo' })]);
  });

  it('refuses a draft over a published contest, and an advance when nothing is due', async () => {
    const a = await organiser('M0AAA');
    await a.post('/organiser/contests/draft', { rules: doc, reason: 'x' });
    await a.post('/organiser/contests/monthly-2099/publish', { reason: 'x', confirm: 'monthly-2099' });
    const again = await a.post('/organiser/contests/draft', { rules: doc, reason: 'x' });
    expect(again.json.error).toMatchObject({ code: 'ORGANISER_REFUSED', message: expect.stringContaining('already published') });
    const adv = await a.post('/organiser/contests/monthly-2099/advance', { reason: 'x', confirm: 'monthly-2099' });
    expect(adv.json.error.message).toMatch(/^Nothing is due: monthly-2099 becomes open on /);
  });
});

describe('organisers and email', () => {
  it('grants with a typed confirmation, emails every organiser, and guards the last one', async () => {
    const mail = mailer();
    const a = await organiser('M0AAA', { env: mail.env });
    await registerAs('M0BBB');
    await a.post('/organiser/me/email', { email: 'A@Club.Example' });
    expect(mail.sent.at(-1)).toMatchObject({ to: 'A@club.example', subject: 'Worked All: organiser email works' });
    expect((await a.post('/organiser/organisers', { callsign: 'M0BBB', reason: 'committee', confirm: 'M0XXX' })).status).toBe(400);
    expect((await a.post('/organiser/organisers', { callsign: 'm0bbb', reason: 'committee', confirm: 'M0BBB' })).status).toBe(200);
    expect(mail.sent.at(-1)).toMatchObject({ to: 'A@club.example', text: expect.stringContaining('M0BBB was made an organiser by M0AAA.') });
    expect((await a.post('/organiser/organisers/M0BBB/remove', { reason: 'stepped down', confirm: 'M0BBB' })).status).toBe(200);
    const last = await a.post('/organiser/organisers/M0AAA/remove', { reason: 'x', confirm: 'M0AAA' });
    expect(last.json.error).toMatchObject({ code: 'ORGANISER_REFUSED', details: { reason: 'last_organiser' } });
    // The address is never in the audit trail.
    expect(JSON.stringify(await audit('organiser.email'))).not.toContain('club.example');
  });

  it("masks other organisers' addresses and says when Cloudflare won't deliver yet", async () => {
    const mail = mailer(['b@club.example']);
    const a = await organiser('M0AAA', { env: mail.env });
    const b = await organiser('M0BBB', { env: mail.env });
    await a.post('/organiser/me/email', { email: 'a@club.example' });
    expect((await b.post('/organiser/me/email', { email: 'b@club.example' })).json.emailStatus).toBe('unverified');
    const o = await a.get('/organiser');
    expect(o.json.organisers).toEqual([
      expect.objectContaining({ callsign: 'M0AAA', email: 'a@club.example', you: true }),
      expect.objectContaining({ callsign: 'M0BBB', email: 'b…@club.example', you: false }),
    ]);
    expect(o.json.email).toEqual({ available: true });
    expect((await client().get('/organiser')).status).toBe(404);
  });

  it('works without email set up', async () => {
    const a = await organiser('M0AAA');
    const r = await a.post('/organiser/me/email', { email: 'a@club.example' });
    expect(r.json).toEqual({ email: 'a@club.example', emailStatus: null });
    expect((await a.get('/organiser')).json.email).toEqual({ available: false });
  });

  it('sends a daily digest only when something is new', async () => {
    const mail = mailer();
    const a = await organiser('M0AAA', { env: mail.env });
    await a.post('/organiser/me/email', { email: 'a@club.example' });
    mail.sent.length = 0;
    const { c: b } = await registerAs('M0BBB');
    await b.post('/me/aliases', { callsign: 'M7BBB' });
    const e = { ...env, ...mail.env } as never;
    await organiserDigestJob({ env: e, now: T0 + DAY });
    expect(mail.sent).toEqual([expect.objectContaining({ to: 'a@club.example', text: expect.stringContaining('1 alias request waiting') })]);
    await organiserDigestJob({ env: e, now: T0 + 2 * DAY });
    expect(mail.sent).toHaveLength(1);
  });
});

describe('the free-plan budget (plan: at most 20 D1 queries per organiser request)', () => {
  it('the organiser page, the header count, a rules check and a draft', async () => {
    const counted = countingDb(env.DB);
    const a = await organiser('M0AAA', { env: { DB: counted.db } });
    const doc = { ...monthly2028, id: 'monthly-2099', title: 'Monthly 2099' };
    const steps: [string, () => Promise<unknown>][] = [
      ['GET /organiser', () => a.get('/organiser')],
      ['GET /me/roles', () => a.get('/me/roles')],
      ['POST check', () => a.post('/organiser/contests/check', { rules: doc })],
      ['POST draft', () => a.post('/organiser/contests/draft', { rules: doc, reason: 'x' })],
      ['GET contest', () => a.get('/organiser/contests/monthly-2099')],
    ];
    for (const [name, run] of steps) {
      counted.reset();
      await run();
      expect([name, counted.queries()]).toEqual([name, expect.any(Number)]);
      expect(counted.queries(), name).toBeLessThanOrEqual(20);
    }
  });
});
