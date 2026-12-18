/** 037 T011: the home notice commands (contracts/commands.md). Example addresses only. T0 is 2027-01-10 12:00 UTC. */
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { client, T0 } from '../../apps/worker/test/client.js';
import { runCommand } from './commands.js';

const run = (argv: string[]) => runCommand({ db: env.DB, now: T0, actor: 'org' }, argv);
const audits = async () =>
  (await env.DB.prepare("SELECT action, actor, target, reason, detail_json FROM audit_log WHERE action LIKE 'settings.notice%' ORDER BY id").all()).results;
const stored = async () =>
  (await env.DB.prepare("SELECT value_json FROM settings WHERE key = 'home.notice'").first<{ value_json: string }>())?.value_json ?? null;

const SET = [
  'settings',
  'notice',
  'set',
  '--title',
  'Example Contest 2027',
  '--text',
  'The club’s next contest runs on its own site.',
  '--url',
  'https://example.org',
];

describe('settings notice set', () => {
  it('stores the notice, replies with what the home page shows, serves it and audits it', async () => {
    const r = await run([...SET, '--link-text', 'Go to Example', '--until', '2027-12-31', '--reason', 'point members there']);
    expect(r.code).toBe(0);
    expect(r.text).toBe(
      [
        'The home page now shows a notice:',
        '  Example Contest 2027 (On another site)',
        '  The club’s next contest runs on its own site.',
        '  Go to Example → https://example.org',
        '  until 2027-12-31 (UTC)',
      ].join('\n'),
    );
    const notice = {
      title: 'Example Contest 2027',
      text: 'The club’s next contest runs on its own site.',
      url: 'https://example.org',
      linkText: 'Go to Example',
      until: '2027-12-31',
    };
    expect(r.json).toEqual({ notice, showing: true });
    expect((await client().get('/config')).json.notice).toEqual({
      title: notice.title,
      text: notice.text,
      url: notice.url,
      linkText: notice.linkText,
    });
    expect(await audits()).toEqual([
      { action: 'settings.notice', actor: 'organiser:org', target: 'home.notice', reason: 'point members there', detail_json: JSON.stringify(notice) },
    ]);
  });

  it('replaces the whole notice when set again', async () => {
    await run([...SET, '--link-text', 'Old wording', '--until', '2027-12-31', '--reason', 'r']);
    const r = await run(['settings', 'notice', 'set', '--title', 'Other', '--text', 'New text.', '--url', 'https://example.net', '--reason', 'r2']);
    expect(r.code).toBe(0);
    expect(r.text).toContain('  Go to Other → https://example.net');
    expect(r.text).not.toContain('until');
    expect(JSON.parse((await stored())!)).toEqual({ title: 'Other', text: 'New text.', url: 'https://example.net' });
  });

  it('trims what it stores', async () => {
    await run(['settings', 'notice', 'set', '--title', '  T  ', '--text', ' x ', '--url', ' https://example.org ', '--reason', 'r']);
    expect(JSON.parse((await stored())!)).toEqual({ title: 'T', text: 'x', url: 'https://example.org' });
  });

  it('warns when the last day has already passed', async () => {
    const r = await run([...SET, '--until', '2027-01-09', '--reason', 'r']);
    expect(r.code).toBe(0);
    expect(r.text).toContain("That day has passed, so the home page won't show it.");
    expect(r.json.showing).toBe(false);
    expect((await client().get('/config')).json.notice).toBeNull();
  });

  it.each([
    [['--title', 'a'.repeat(81)], /The title can be at most 80 characters \(this one is 81\)/],
    [['--text', 'a'.repeat(201)], /The text can be at most 200 characters/],
    [['--link-text', 'a'.repeat(41)], /The link wording can be at most 40 characters/],
    [['--url', 'ftp://example.org'], /^ftp:\/\/example\.org isn't a usable address/],
    [['--until', '2027-02-30'], /^2027-02-30 isn't a date; give the last day to show the notice as YYYY-MM-DD\./],
  ])('refuses %j, storing nothing', async (extra, message) => {
    const r = await run([...SET, ...extra, '--reason', 'r']);
    expect(r.code).toBe(1);
    expect(r.text).toMatch(message);
    expect(await stored()).toBeNull();
    expect(await audits()).toEqual([]);
  });

  it('gives usage errors for missing values', async () => {
    for (const drop of ['--title', '--text', '--url']) {
      const i = SET.indexOf(drop);
      const argv = [...SET.slice(0, i), ...SET.slice(i + 2), '--reason', 'r'];
      expect((await run(argv)).code, drop).toBe(2);
    }
    expect((await run(SET)).code).toBe(2);
    expect((await run(['settings', 'notice', 'clear'])).code).toBe(2);
    expect((await run(['settings', 'notice', 'shout'])).code).toBe(2);
    expect((await run(['settings', 'notice'])).code).toBe(2);
    expect(await stored()).toBeNull();
  });
});

describe('settings notice show and clear', () => {
  it('says when no notice is set', async () => {
    const r = await run(['settings', 'notice', 'show']);
    expect(r.code).toBe(0);
    expect(r.text).toBe('No notice set.');
    expect(r.json).toEqual({ notice: null, showing: false });
  });

  it('shows the notice that is showing', async () => {
    await run([...SET, '--reason', 'r']);
    const r = await run(['settings', 'notice', 'show']);
    expect(r.text.split('\n')[0]).toBe('Showing:');
    expect(r.text).toContain('  Go to Example Contest 2027 → https://example.org');
    expect(r.json.showing).toBe(true);
  });

  it('says when the notice has lapsed', async () => {
    await run([...SET, '--until', '2027-01-09', '--reason', 'r']);
    const r = await run(['settings', 'notice', 'show']);
    expect(r.text).toBe("Lapsed on 2027-01-09; the home page doesn't show it.");
    expect(r.json.showing).toBe(false);
  });

  it('says when a stored notice is unusable', async () => {
    await env.DB.prepare('INSERT INTO settings (key, value_json, updated_at) VALUES (\'home.notice\', \'{"title":""}\', 0)').run();
    const r = await run(['settings', 'notice', 'show']);
    expect(r.text).toBe("A notice is stored but isn't usable; the home page doesn't show it.");
    expect(r.json).toEqual({ notice: null, showing: false });
  });

  it('clears the notice, audited', async () => {
    await run([...SET, '--reason', 'r']);
    const r = await run(['settings', 'notice', 'clear', '--reason', 'contest over']);
    expect(r.code).toBe(0);
    expect(r.text).toBe('The notice is cleared; the home page no longer shows it.');
    expect(r.json).toEqual({ notice: null, showing: false });
    expect(await stored()).toBeNull();
    expect((await client().get('/config')).json.notice).toBeNull();
    expect((await audits()).at(-1)).toEqual({
      action: 'settings.notice-clear',
      actor: 'organiser:org',
      target: 'home.notice',
      reason: 'contest over',
      detail_json: null,
    });
  });
});
