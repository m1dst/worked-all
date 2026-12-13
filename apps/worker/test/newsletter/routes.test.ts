/** 031 T012, T025 (contracts/http.md): the newsletter's organiser routes. */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import type { IssueFacts } from '../../src/newsletter/facts.js';
import { renderStored } from '../../src/newsletter/issues.js';
import { loadNewsletterSettings } from '../../src/newsletter/settings.js';
import { addOrganiser } from '../../src/organisers/role.js';
import { registerAs, setSetting, T0, type Client } from '../client.js';
import { resetDb } from '../helpers.js';
import { recordingMailer } from './helpers.js';

const db = () => env.DB;
/** Sunday 10 January 2027, 21:00 UTC: the issue for 2027-W01 has been prepared. */
const NOW = T0 + 9 * 3600;
const WEEK = '2027-W01';
const LIST = 'club@groups.example';

async function organiser(callsign: string, mail?: ReturnType<typeof recordingMailer>): Promise<Client> {
  const { c } = await registerAs(callsign, mail ? { env: mail.env } : {});
  await addOrganiser(db(), { callsign, actor: 'organiser:cli', reason: 'test', now: T0 });
  c.now = NOW;
  return c;
}

const facts: IssueFacts = {
  week: WEEK,
  from: '2027-01-04',
  to: '2027-01-10',
  gatheredAt: NOW,
  quiet: false,
  numbers: { contacts: { now: 321, before: 300 }, uploaders: { now: 4, before: 3 }, uploads: { now: 9, before: 7 } },
  leaderboards: [{ title: 'Scheme one', path: '/contests/one' }],
};

async function seedIssue(state = 'prepared', week = WEEK) {
  const f = JSON.stringify({ ...facts, week });
  await db()
    .prepare('INSERT INTO newsletter_issues (week, state, facts_json, gathered_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?4)')
    .bind(week, state, f, NOW)
    .run();
  const stmt = await renderStored(db(), { week, facts_json: f }, await loadNewsletterSettings(db()), NOW);
  await stmt!.run();
}

const audit = async () =>
  (await db().prepare("SELECT action, target, reason, detail_json FROM audit_log WHERE action LIKE 'newsletter.%' ORDER BY id").all()).results;

beforeEach(async () => {
  await resetDb();
  await setSetting('registration.mode', 'open');
});

describe('the address (US1)', () => {
  it('is set, tested and removed; the audit never holds it', async () => {
    const mail = recordingMailer();
    const a = await organiser('M0AAA', mail);
    expect((await a.get('/organiser/newsletter')).json).toMatchObject({
      email: { available: true },
      address: { set: false, masked: null, status: null },
      quiet: 'skip',
      note: null,
      issue: null,
      nextSend: '2027-01-11T07:00:00Z',
    });
    expect((await a.post('/organiser/newsletter/address', { address: 'nope', reason: 'list' })).json.error.code).toBe('VALIDATION_FAILED');
    expect((await a.post('/organiser/newsletter/address', { address: LIST })).json.error.code).toBe('VALIDATION_FAILED');
    expect((await a.post('/organiser/newsletter/address', { address: 'club@Groups.Example', reason: 'the club list' })).status).toBe(200);
    expect((await loadNewsletterSettings(db())).origin).toBe('https://wa.test');

    const t = await a.post('/organiser/newsletter/test', {});
    expect(t.json).toEqual({ status: 'ok' });
    expect(mail.sent.at(-1)).toMatchObject({ to: LIST, from: { email: 'worked-all@club.example', name: 'Our club Worked All' } });
    expect(mail.sent.at(-1)!.html).toContain('This is a test');
    expect((await a.get('/organiser/newsletter')).json.address).toEqual({ set: true, masked: 'c…@groups.example', status: 'ok' });

    expect((await a.post('/organiser/newsletter/address/remove', { reason: 'moving lists' })).status).toBe(200);
    expect((await a.get('/organiser/newsletter')).json.address.set).toBe(false);
    const rows = await audit();
    expect(rows.map((r) => r.action)).toEqual(['newsletter.address', 'newsletter.test', 'newsletter.address']);
    expect(JSON.stringify(rows)).not.toContain('groups.example');
  });

  it('says when Cloudflare needs the address verified, and limits tests to 5 a day', async () => {
    const mail = recordingMailer({ refuse: [LIST] });
    const a = await organiser('M0AAA', mail);
    await a.post('/organiser/newsletter/address', { address: LIST, reason: 'list' });
    expect((await a.post('/organiser/newsletter/test', {})).json).toEqual({ status: 'unverified', code: 'E_RECIPIENT_PLAN_RESTRICTED' });
    expect((await a.get('/organiser/newsletter')).json.address.status).toBe('unverified');
    for (let i = 0; i < 4; i++) await a.post('/organiser/newsletter/test', {});
    expect((await a.post('/organiser/newsletter/test', {})).json.error.code).toBe('RATE_LIMITED');
  });

  it('a failing send reads failed', async () => {
    const mail = recordingMailer({ failing: 1 });
    const a = await organiser('M0AAA', mail);
    await a.post('/organiser/newsletter/address', { address: LIST, reason: 'list' });
    expect((await a.post('/organiser/newsletter/test', {})).json).toEqual({ status: 'failed', code: 'E_INTERNAL_SERVER_ERROR' });
  });

  it('without the binding: available false, and tests refused', async () => {
    const a = await organiser('M0AAA');
    expect((await a.get('/organiser/newsletter')).json.email.available).toBe(false);
    await a.post('/organiser/newsletter/address', { address: LIST, reason: 'list' });
    expect((await a.post('/organiser/newsletter/test', {})).json.error.code).toBe('EMAIL_UNAVAILABLE');
  });

  it('quiet weeks: skip or short', async () => {
    const a = await organiser('M0AAA');
    expect((await a.post('/organiser/newsletter/settings', { quiet: 'loud', reason: 'x' })).json.error.code).toBe('VALIDATION_FAILED');
    expect((await a.post('/organiser/newsletter/settings', { quiet: 'short', reason: 'keep in touch' })).json).toEqual({ quiet: 'short' });
    expect((await a.get('/organiser/newsletter')).json.quiet).toBe('short');
  });

  it('is 404 for anyone but an organiser', async () => {
    const { c } = await registerAs('M0ZZZ');
    c.now = NOW;
    expect((await c.get('/organiser/newsletter')).status).toBe(404);
    expect((await c.post('/organiser/newsletter/address', { address: LIST, reason: 'x' })).status).toBe(404);
    expect((await c.get(`/organiser/newsletter/preview?week=${WEEK}`)).status).toBe(404);
  });
});

describe('preview, note, hold and send (US3)', () => {
  it('serves the preview as its own document with its own CSP', async () => {
    const a = await organiser('M0AAA', recordingMailer());
    await a.post('/organiser/newsletter/address', { address: LIST, reason: 'list' });
    expect((await a.get(`/organiser/newsletter/preview?week=${WEEK}`)).status).toBe(404);
    await seedIssue();
    const html = await a.get(`/organiser/newsletter/preview?week=${WEEK}`);
    expect(html.status).toBe(200);
    expect(html.headers.get('Content-Type')).toBe('text/html; charset=utf-8');
    expect(html.headers.get('Content-Security-Policy')).toBe("default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; frame-ancestors 'self'");
    expect(html.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(html.json).toContain('321');
    const text = await a.get(`/organiser/newsletter/preview?week=${WEEK}&format=text`);
    expect(text.headers.get('Content-Type')).toBe('text/plain; charset=utf-8');
    expect(text.json).toContain('THE WEEK IN NUMBERS');
    expect((await a.get('/organiser/newsletter')).json.issue).toMatchObject({ week: WEEK, state: 'prepared', subject: 'Worked All this week: 4–10 January' });
  });

  it('a note shows in a prepared issue at once, and its text stays out of the audit log', async () => {
    const a = await organiser('M0AAA', recordingMailer());
    await a.post('/organiser/newsletter/address', { address: LIST, reason: 'list' });
    await seedIssue();
    expect((await a.post('/organiser/newsletter/note', { text: 'x'.repeat(1001), reason: 'n' })).json.error.code).toBe('VALIDATION_FAILED');
    expect((await a.post('/organiser/newsletter/note', { text: 'Field Day on Saturday!', reason: 'news' })).json).toEqual({
      note: { week: WEEK, text: 'Field Day on Saturday!' },
    });
    expect((await a.get(`/organiser/newsletter/preview?week=${WEEK}`)).json).toContain('Field Day on Saturday!');
    expect(JSON.stringify(await audit())).not.toContain('Field Day');
    await a.post('/organiser/newsletter/note', { text: '', reason: 'never mind' });
    expect((await a.get(`/organiser/newsletter/preview?week=${WEEK}`)).json).not.toContain('Field Day');
  });

  it('hold and release move only the right states', async () => {
    const a = await organiser('M0AAA', recordingMailer());
    await a.post('/organiser/newsletter/address', { address: LIST, reason: 'list' });
    expect((await a.post('/organiser/newsletter/hold', { week: WEEK, reason: 'x' })).json.error.code).toBe('NOT_FOUND');
    await seedIssue();
    expect((await a.post('/organiser/newsletter/release', { week: WEEK, reason: 'x' })).json.error).toMatchObject({ code: 'WRONG_STATE' });
    expect((await a.post('/organiser/newsletter/hold', { week: WEEK, reason: 'a wrong figure' })).json).toEqual({ week: WEEK, state: 'held' });
    expect((await a.get('/organiser/newsletter')).json.issue).toMatchObject({ state: 'held', heldBy: 'organiser:M0AAA', reason: 'a wrong figure' });
    expect((await a.post('/organiser/newsletter/release', { week: WEEK, reason: 'fixed' })).json).toEqual({ week: WEEK, state: 'prepared' });
    expect((await audit()).map((r) => r.action)).toEqual(['newsletter.address', 'newsletter.hold', 'newsletter.release']);
  });

  it('two organisers pressing Send now at once send it once', async () => {
    const mail = recordingMailer();
    const a = await organiser('M0AAA', mail);
    const b = await organiser('M0BBB', mail);
    await a.post('/organiser/newsletter/address', { address: LIST, reason: 'list' });
    await seedIssue('held');
    expect((await a.post('/organiser/newsletter/send', { week: WEEK, reason: 'now' })).json.error.code).toBe('VALIDATION_FAILED');
    const results = await Promise.all([
      a.post('/organiser/newsletter/send', { week: WEEK, reason: 'now', confirm: true }),
      b.post('/organiser/newsletter/send', { week: WEEK, reason: 'now', confirm: true }),
    ]);
    const outcomes = results.map((r) => r.json.status ?? r.json.error.code).sort();
    expect(outcomes).toEqual(['ALREADY_SENT', 'sent']);
    expect(mail.sent.filter((m) => m.to === LIST)).toHaveLength(1);
    expect((await a.post('/organiser/newsletter/send', { week: WEEK, reason: 'again', confirm: true })).json.error.code).toBe('ALREADY_SENT');
    expect((await a.get('/organiser/newsletter')).json.issue).toMatchObject({ state: 'sent', sentAt: '2027-01-10T21:00:00Z' });
  });

  it('a failed Send now leaves it prepared for one more try', async () => {
    const mail = recordingMailer({ failing: 1 });
    const a = await organiser('M0AAA', mail);
    await a.post('/organiser/newsletter/address', { address: LIST, reason: 'list' });
    await seedIssue();
    expect((await a.post('/organiser/newsletter/send', { week: WEEK, reason: 'now', confirm: true })).json).toEqual({
      status: 'failed',
      code: 'E_INTERNAL_SERVER_ERROR',
    });
    expect((await a.get('/organiser/newsletter')).json.issue.state).toBe('prepared');
    expect((await a.post('/organiser/newsletter/send', { week: WEEK, reason: 'again', confirm: true })).json).toEqual({ status: 'sent' });
  });

  it("Send me a copy goes to the organiser's own address", async () => {
    const mail = recordingMailer();
    const a = await organiser('M0AAA', mail);
    await a.post('/organiser/newsletter/address', { address: LIST, reason: 'list' });
    await seedIssue();
    expect((await a.post('/organiser/newsletter/copy', { week: WEEK })).json.error.code).toBe('NO_EMAIL');
    await a.post('/organiser/me/email', { email: 'me@club.example' });
    expect((await a.post('/organiser/newsletter/copy', { week: WEEK })).json).toEqual({ status: 'ok' });
    expect(mail.sent.at(-1)).toMatchObject({ to: 'me@club.example', subject: 'Worked All this week: 4–10 January' });
    expect(mail.sent.filter((m) => m.to === LIST)).toHaveLength(0);
  });
});
