/** 003 T024: the audit trail records who, when, what and why, and is append-only (FR-041). */
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import * as audit from '../src/refdata/audit.js';
import { createD1RefStore } from '../src/refdata/d1-store.js';

const store = () => createD1RefStore(env.DB);

describe('audit', () => {
  it('records an organiser change with actor, action, target, reason and detail', async () => {
    await audit.recordAudit(store(), {
      at: 10,
      actor: 'organiser@club',
      action: 'list.add',
      target: 'members/M7NEW',
      reason: 'joined 3 March',
      detail: { effectiveFrom: 5 },
    });
    expect((await store().audit())[0]).toMatchObject({
      at: 10,
      actor: 'organiser@club',
      action: 'list.add',
      target: 'members/M7NEW',
      reason: 'joined 3 March',
      detailJson: '{"effectiveFrom":5}',
    });
  });

  it('refuses unknown actions and a blank actor', async () => {
    await expect(audit.recordAudit(store(), { at: 1, actor: 'x', action: 'list.delete' as never, target: 't' })).rejects.toThrow(/Unknown audit action/);
    await expect(audit.recordAudit(store(), { at: 1, actor: ' ', action: 'list.add', target: 't' })).rejects.toThrow(/actor/);
  });

  it('knows the re-run action (025)', async () => {
    expect(audit.AUDIT_ACTIONS).toContain('rerun.import');
    await audit.recordAudit(store(), { at: 2, actor: 'organiser:x', action: 'rerun.import', target: 'c1', reason: 'r' });
    expect((await store().audit())[0]).toMatchObject({ action: 'rerun.import', target: 'c1' });
  });

  it('knows the fun awards action (026)', async () => {
    expect(audit.AUDIT_ACTIONS).toContain('results.fun');
    await audit.recordAudit(store(), { at: 3, actor: 'organiser:x', action: 'results.fun', target: 'c1', reason: 'r' });
    expect((await store().audit())[0]).toMatchObject({ action: 'results.fun', target: 'c1' });
  });

  it('knows the avatar actions (027)', () => {
    expect(audit.AUDIT_ACTIONS).toEqual(expect.arrayContaining(['avatar.submit', 'avatar.withdraw', 'avatar.approve', 'avatar.reject', 'avatar.remove']));
  });

  it('knows the newsletter actions (031)', () => {
    expect(audit.AUDIT_ACTIONS).toEqual(
      expect.arrayContaining([
        'newsletter.address',
        'newsletter.settings',
        'newsletter.note',
        'newsletter.test',
        'newsletter.hold',
        'newsletter.release',
        'newsletter.send',
        'newsletter.sent',
        'newsletter.failed',
        'newsletter.skipped',
      ]),
    );
  });

  it('offers no way to change or delete entries, and the table refuses both', async () => {
    expect(Object.keys(audit).sort()).toEqual(['AUDIT_ACTIONS', 'auditStmt', 'recordAudit']);
    await audit.recordAudit(store(), { at: 1, actor: 'system', action: 'country.check', target: 'country' });
    await expect(env.DB.prepare('DELETE FROM audit_log').run()).rejects.toThrow(/append-only/);
  });
});
