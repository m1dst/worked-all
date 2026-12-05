/** 023 T035: `contest secrets` (ADR-0024, contracts/http-ui-cli.md). */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { registerAs, T0 } from '../../apps/worker/test/client.js';
import { resetDb } from '../../apps/worker/test/helpers.js';
import { finishAll, recordsOf, upload } from '../../apps/worker/test/scoring-helpers.js';
import { SECRET_CLOSE, SECRET_ID, SECRET_LOG, setupSecretContest } from '../../apps/worker/test/secrets-helpers.js';
import { runAdminCommand } from './commands.js';
import { adminContext } from './test-helpers.js';

const deps = { backups: () => [] };
const secrets = (now: number, ...argv: string[]) => runAdminCommand(adminContext(now), 'contest', 'secrets', [SECRET_ID, ...argv], deps);
const RULE_TEXT = /Friday at five|Fridays from|Nine o|Valentine/;

beforeEach(async () => {
  await resetDb();
  await setupSecretContest();
});

describe('contest secrets', () => {
  it('shows fingerprints and reveal times, and no rule without --show', async () => {
    const r = await secrets(T0);
    expect(r.code).toBe(0);
    expect(r.text).toMatch(/January: [0-9a-f]{64} {2}stored {2}revealed when uploads close/);
    expect(r.text).not.toMatch(RULE_TEXT);
    expect(JSON.stringify(r.json)).not.toMatch(RULE_TEXT);
  });

  it('--show prints the rules for organisers', async () => {
    const r = await secrets(T0, '--show');
    expect(r.text).toContain('×3 Friday at five: Fridays from 17:00 to 17:59 UTC');
  });

  it('--verify recomputes every fingerprint, and fails on a stored rule that was changed', async () => {
    expect((await secrets(T0, '--verify')).text).toMatch(/January: .* ✓ matches/);
    await env.DB.prepare("UPDATE contest_secrets SET rules_json = '[]' WHERE scope = 'jan'").run();
    const r = await secrets(T0, '--verify');
    expect(r.code).toBe(1);
    expect(r.text).toMatch(/January: .* ✗ does NOT match/);
  });

  it('--contacts lists the contacts a secret bonus applied to, with the rule, before the reveal', async () => {
    const { c } = await registerAs('G4OED', { now: T0 });
    const { importId } = await upload(c, recordsOf(SECRET_LOG));
    await finishAll(c, importId);
    const r = await secrets(T0, '--contacts');
    expect(r.code).toBe(0);
    expect(r.text).toMatch(/January {2}G4OED .* K1ABC +13 × 3 = 39 {2}Friday at five/);
    expect(r.text).toMatch(/January {2}G4OED .* W1AW +10 × 2 = 20 {2}Nine o’clock/);
    expect(r.text).not.toContain('QZ1X');
    expect((await secrets(T0, '--contacts', '--scope', 'feb')).text).toContain('No contact has earned a secret bonus yet.');
  });

  it('says when they are revealed', async () => {
    expect((await secrets(SECRET_CLOSE)).text).toMatch(/January: .* revealed 4 March 2027|January: .* {2}revealed /);
  });
});
