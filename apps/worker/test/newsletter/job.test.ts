/** 031 T022 (research R3, R4; FR-008–FR-011, SC-004): the weekly newsletter job. */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import type { WorkerEnv } from '../../src/env.js';
import { newsletterJob } from '../../src/newsletter/job.js';
import { loadIssue } from '../../src/newsletter/issues.js';
import { loadNewsletterSettings, setAddressStmts, setNoteStmts, setQuietStmts } from '../../src/newsletter/settings.js';
import { siteAttention } from '../../src/organisers/attention.js';
import { createD1RefStore } from '../../src/refdata/d1-store.js';
import type { JobResult } from '../../src/refdata/jobs.js';
import { resetDb } from '../helpers.js';
import { recordingMailer } from './helpers.js';

const db = () => env.DB;
const at = (iso: string) => Date.parse(iso) / 1000;
const WEEK = '2027-W09';
const PREPARE = at('2027-03-07T20:00:00Z');
const SEND = at('2027-03-08T07:00:00Z');
const LIST = 'club@groups.example';
const who = { actor: 'organiser:G4TST', reason: 'test', now: PREPARE - 86_400 };

const run = (now: number, mail?: ReturnType<typeof recordingMailer>) =>
  newsletterJob({ store: createD1RefStore(db()), env: { ...(env as unknown as WorkerEnv), ...(mail?.env ?? {}) }, now, fetch, cursor: null });

/** Runs the job as the scheduler would: again while it asks to, five minutes apart. */
async function settle(now: number, mail?: ReturnType<typeof recordingMailer>): Promise<JobResult[]> {
  const out: JobResult[] = [];
  for (let i = 0; i < 20; i++) {
    const r = await run(now + i * 300, mail);
    out.push(r);
    if (!r.again) break;
  }
  return out;
}

async function setUp(opts: { uploads?: number } = {}) {
  await db().batch(setAddressStmts(db(), LIST, 'https://wa.club.example', who));
  if (opts.uploads !== 0)
    await db()
      .prepare("INSERT INTO activity_weeks (contest_id, week, uploads, uploaders, accepted) VALUES ('*', ?1, ?2, 2, 57), ('*', '2027-W08', 1, 1, 12)")
      .bind(WEEK, opts.uploads ?? 3)
      .run();
}

beforeEach(() => resetDb(env.DB));

describe('newsletter job', () => {
  it('does nothing without the address or the binding', async () => {
    const mail = recordingMailer();
    expect((await run(PREPARE, mail)).outcome).toBe('off');
    await setUp();
    expect((await run(PREPARE)).outcome).toBe('off');
    expect(await loadIssue(db(), WEEK)).toBeNull();
  });

  it('prepares on Sunday evening, a few sections a run, sending nothing', async () => {
    const mail = recordingMailer();
    await setUp();
    const runs = await settle(PREPARE, mail);
    expect(runs.length).toBeGreaterThan(1);
    expect(runs.slice(0, -1).every((r) => r.again)).toBe(true);
    expect(runs.at(-1)).toMatchObject({ outcome: 'prepared' });
    expect(runs.at(-1)!.again).toBeUndefined();
    const issue = (await loadIssue(db(), WEEK))!;
    expect(issue).toMatchObject({ state: 'prepared', cursor: null, subject: 'Worked All this week: 1–7 March' });
    expect(issue.html).toContain('57');
    expect(mail.sent).toEqual([]);
  });

  it('gathers again on Monday morning and sends once, clearing the note', async () => {
    const mail = recordingMailer();
    await setUp();
    await db().batch(setNoteStmts(db(), 'See you at Field Day', WEEK, who));
    await settle(PREPARE, mail);
    // A late upload on Sunday evening counts on Monday.
    await db().prepare("UPDATE activity_weeks SET accepted = 99 WHERE contest_id = '*' AND week = ?1").bind(WEEK).run();
    const runs = await settle(SEND, mail);
    expect(runs.at(-1)).toMatchObject({ outcome: 'sent' });
    expect(mail.sent).toHaveLength(1);
    expect(mail.sent[0]).toMatchObject({ to: LIST, subject: 'Worked All this week: 1–7 March' });
    expect(mail.sent[0]!.html).toContain('99');
    expect(mail.sent[0]!.html).toContain('See you at Field Day');
    expect((await loadIssue(db(), WEEK))!.state).toBe('sent');
    expect((await loadNewsletterSettings(db())).note).toBeNull();
    expect((await db().prepare("SELECT actor FROM audit_log WHERE action = 'newsletter.sent'").all()).results).toEqual([{ actor: 'job' }]);
    // Running again sends nothing more.
    await settle(SEND + 3600, mail);
    expect(mail.sent).toHaveLength(1);
  });

  it('a held issue is not sent', async () => {
    const mail = recordingMailer();
    await setUp();
    await settle(PREPARE, mail);
    await db().prepare("UPDATE newsletter_issues SET state = 'held' WHERE week = ?1").bind(WEEK).run();
    expect((await settle(SEND, mail)).at(-1)!.outcome).toBe('held');
    expect(mail.sent).toEqual([]);
  });

  it('a quiet week sends nothing by default, or a short issue', async () => {
    const mail = recordingMailer();
    await setUp({ uploads: 0 });
    expect((await settle(PREPARE, mail)).at(-1)!.outcome).toBe('skipped');
    expect((await loadIssue(db(), WEEK))!.state).toBe('skipped');
    await settle(SEND, mail);
    expect(mail.sent).toEqual([]);

    await resetDb(env.DB);
    await setUp({ uploads: 0 });
    await db().batch(setQuietStmts(db(), 'short', who));
    await settle(PREPARE, mail);
    expect((await settle(SEND, mail)).at(-1)!.outcome).toBe('sent');
    expect(mail.sent).toHaveLength(1);
    expect(mail.sent[0]!.html).not.toContain('contacts');
  });

  it('a failed send is tried once more, then failed with a notice and a digest item', async () => {
    const mail = recordingMailer({ failing: 2 });
    await setUp();
    await settle(PREPARE, mail);
    const runs = await settle(SEND, mail);
    expect(runs.map((r) => r.outcome).slice(-2)).toEqual(['retry', 'failed']);
    expect(await loadIssue(db(), WEEK)).toMatchObject({ state: 'failed', attempts: 2, failure: 'E_INTERNAL_SERVER_ERROR' });
    expect((await db().prepare("SELECT kind, text FROM organiser_notices WHERE kind = 'newsletter.failed'").all()).results).toEqual([
      { kind: 'newsletter.failed', text: `The newsletter for ${WEEK} couldn't be sent (E_INTERNAL_SERVER_ERROR).` },
    ]);
    const { items } = await siteAttention(db(), SEND + 3600);
    expect(items).toContainEqual(expect.objectContaining({ code: `newsletter-failed:${WEEK}`, site: '/organiser/newsletter' }));
    expect(JSON.stringify(await db().prepare("SELECT * FROM audit_log WHERE action LIKE 'newsletter.%'").all())).not.toContain('groups.example');
  });

  it("doesn't start a week's issue more than a day after its send time", async () => {
    const mail = recordingMailer();
    await setUp();
    expect((await run(SEND + 2 * 86_400, mail)).outcome).toBe('idle');
    expect(await loadIssue(db(), WEEK)).toBeNull();
  });

  it('stores no address but the list’s own setting (SC-004)', async () => {
    const mail = recordingMailer();
    await setUp();
    await settle(PREPARE, mail);
    await settle(SEND, mail);
    const issue = (await loadIssue(db(), WEEK))!;
    for (const v of [issue.facts_json, issue.html, issue.text]) expect(v).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.]+/);
  });
});
