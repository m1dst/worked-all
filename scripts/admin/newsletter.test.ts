/** 031 T024 (contracts/cli.md): `newsletter show` and `newsletter preview`, both read only. */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { resetDb } from '../../apps/worker/test/helpers.js';
import { setAddressStmts, setNoteStmts } from '../../apps/worker/src/newsletter/settings.js';
import { route, writes } from './dispatch.js';
import { newsletterCommand } from './newsletter.js';
import { adminContext, memFiles } from './test-helpers.js';

/** Wednesday 3 March 2027, 12:00 UTC (ISO week 2027-W09). */
const NOW = Date.UTC(2027, 2, 3, 12) / 1000;
const who = { actor: 'organiser:G4TST', reason: 'list', now: NOW };
const rowCount = async () =>
  (await env.DB.prepare('SELECT (SELECT COUNT(*) FROM newsletter_issues) + (SELECT COUNT(*) FROM audit_log) AS n').first<{ n: number }>())!.n;

beforeEach(() => resetDb(env.DB));

describe('newsletter (admin)', () => {
  it('routes as a read-only group', () => {
    expect(route(['newsletter', 'show'])).toMatchObject({ kind: 'admin', group: 'newsletter', command: 'show' });
    expect(writes('newsletter', 'show')).toBe(false);
    expect(writes('newsletter', 'preview', ['--week', '2027-W09'])).toBe(false);
  });

  it('show: the address masked, never in full', async () => {
    let r = await newsletterCommand(adminContext(NOW), 'show', []);
    expect(r.text).toContain('not set');
    await env.DB.batch(setAddressStmts(env.DB, 'club@groups.example', 'https://wa.club.example', who));
    await env.DB.batch(setNoteStmts(env.DB, 'Field Day!', '2027-W09', who));
    r = await newsletterCommand(adminContext(NOW), 'show', ['--json']);
    expect(r.code).toBe(0);
    expect(r.text).toContain('c…@groups.example');
    expect(r.text).not.toContain('club@groups.example');
    expect(r.json).toMatchObject({ address: 'c…@groups.example', note: { week: '2027-W09', length: 10 }, issue: null, nextSend: '2027-03-08T07:00:00Z' });
  });

  it('preview: writes the HTML and the text beside it, storing nothing', async () => {
    await env.DB.batch(setAddressStmts(env.DB, 'club@groups.example', 'https://wa.club.example', who));
    await env.DB.prepare("INSERT INTO activity_weeks (contest_id, week, uploads, uploaders, accepted) VALUES ('*', '2027-W09', 3, 2, 57)").run();
    await env.DB.prepare("INSERT INTO settings (key, value_json, updated_at) VALUES ('newsletter.quiet', '\"short\"', 0)").run();
    const before = await rowCount();
    const files = memFiles();
    const r = await newsletterCommand(adminContext(NOW, { files }), 'preview', ['--week', '2027-W09', '--out', 'data/private/n.html']);
    expect(r.code).toBe(0);
    expect(r.text).toContain('Subject: Worked All this week: 1–7 March');
    expect(String(files.store.get('data/private/n.html'))).toContain('<!DOCTYPE html>');
    expect(String(files.store.get('data/private/n.txt'))).toContain('WORKED ALL THIS WEEK');
    expect(await rowCount()).toBe(before);
  });

  it('refuses a file git could commit, and a bad week', async () => {
    const r = await newsletterCommand(adminContext(NOW), 'preview', ['--out', 'public/n.html']);
    expect(r.code).toBe(1);
    await expect(newsletterCommand(adminContext(NOW), 'preview', ['--week', '2027-9'])).rejects.toThrow(/ISO week/);
  });
});
