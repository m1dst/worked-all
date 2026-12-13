/** 030 T009 (research R6): the "gone quiet" number of days. */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { resetDb } from '../helpers.js';
import { loadQuietDays, parseQuietDays, quietDaysOf, setQuietDaysStmts } from '../../src/activity/settings.js';

describe('quiet days', () => {
  beforeEach(() => resetDb());

  it('accepts whole numbers from 7 to 365 only', () => {
    for (const ok of [7, 30, 365]) expect(parseQuietDays(ok)).toBe(ok);
    for (const bad of [6, 366, 30.5, '30', null, undefined, -1]) expect(parseQuietDays(bad)).toBeNull();
  });

  it('defaults to 30 when unset or stored badly', async () => {
    expect(await loadQuietDays(env.DB)).toBe(30);
    expect(quietDaysOf('not json')).toBe(30);
    expect(quietDaysOf('3')).toBe(30);
  });

  it('is stored with an audit row', async () => {
    await env.DB.batch(setQuietDaysStmts(env.DB, 45, { actor: 'organiser:G4ACA', reason: 'A longer season', now: 100 }));
    expect(await loadQuietDays(env.DB)).toBe(45);
    expect(await env.DB.prepare("SELECT actor, target, reason FROM audit_log WHERE action = 'settings.activity_quiet_days'").first()).toEqual({
      actor: 'organiser:G4ACA',
      target: '45',
      reason: 'A longer season',
    });
  });
});
