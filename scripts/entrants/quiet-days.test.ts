/** 030 T021 (research R6): `settings quiet-days <n>` sets when a member counts as gone quiet. */
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { T0 } from '../../apps/worker/test/client.js';
import { loadQuietDays } from '../../apps/worker/src/activity/settings.js';
import { runCommand } from './commands.js';

const run = (argv: string[]) => runCommand({ db: env.DB, now: T0, actor: 'org' }, argv);

describe('settings quiet-days', () => {
  it('shows the value, sets it within 7 to 365 with a reason, and audits the change', async () => {
    expect((await run(['settings', 'quiet-days'])).text).toBe('Members count as gone quiet after 30 days without an upload.');
    expect((await run(['settings', 'quiet-days', '6', '--reason', 'x'])).code).toBe(2);
    expect((await run(['settings', 'quiet-days', '366', '--reason', 'x'])).code).toBe(2);
    expect((await run(['settings', 'quiet-days', '45'])).code).toBe(2);
    const r = await run(['settings', 'quiet-days', '45', '--reason', 'longer season']);
    expect(r.code).toBe(0);
    expect(r.text).toBe('Members now count as gone quiet after 45 days without an upload.');
    expect(await loadQuietDays(env.DB)).toBe(45);
    const audit = await env.DB.prepare("SELECT actor, target, reason FROM audit_log WHERE action = 'settings.activity_quiet_days'").all();
    expect(audit.results).toEqual([{ actor: 'organiser:org', target: '45', reason: 'longer season' }]);
  });
});
