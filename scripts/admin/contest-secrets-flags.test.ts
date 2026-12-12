/** 023 T036: --secrets on contest draft, rules and preview (ADR-0024, FR-016). */
import { env } from 'cloudflare:test';
import { secretFingerprint, type Contest } from '@worked-all/rules-engine';
import { beforeEach, describe, expect, it } from 'vitest';
import { T0 } from '../../apps/worker/test/client.js';
import { resetDb } from '../../apps/worker/test/helpers.js';
import { setupWae } from '../../apps/worker/test/scoring-helpers.js';
import { SECRET_LOG, secretContest, secretsFile } from '../../apps/worker/test/secrets-helpers.js';
import { contestDraft, contestRules } from './contest.js';
import { contestPreview } from './preview.js';
import { adminContext, memFiles } from './test-helpers.js';

const RULE_TEXT = /Friday at five|Fridays from|Nine o|Valentine/;
let contest: Contest;

const ctx = (extra: Record<string, string> = {}) =>
  adminContext(T0, {
    files: memFiles({
      'data/private/contests/secret-test.json': JSON.stringify(contest),
      'data/private/contests/secret-test.secrets.json': JSON.stringify(secretsFile()),
      'public/secret-test.secrets.json': JSON.stringify(secretsFile()),
      'data/private/logs/g4oed.adi': SECRET_LOG,
      ...extra,
    }),
  });

beforeEach(async () => {
  await resetDb();
  await setupWae(['G4OED']);
  const f = secretsFile();
  contest = secretContest(await Promise.all(f.scopes.map(async (s) => ({ scope: s.scope, fingerprint: await secretFingerprint(f.contest, s) }))));
});

describe('contest rules --secrets', () => {
  it('checks the file, and shows the rules only --as-revealed', async () => {
    const plain = await contestRules(ctx(), ['data/private/contests/secret-test.json', '--secrets', 'data/private/contests/secret-test.secrets.json']);
    expect(plain.code).toBe(0);
    expect(plain.text).toContain('This contest has secret bonuses.');
    expect(plain.text).not.toMatch(RULE_TEXT);
    const revealed = await contestRules(ctx(), [
      'data/private/contests/secret-test.json',
      '--secrets',
      'data/private/contests/secret-test.secrets.json',
      '--as-revealed',
    ]);
    expect(revealed.text).toContain('| Friday at five | Fridays from 17:00 to 17:59 UTC | ×3 |');
  });

  it('refuses a secrets file git would commit', async () => {
    const r = await contestRules(ctx(), ['data/private/contests/secret-test.json', '--secrets', 'public/secret-test.secrets.json']);
    expect(r.code).not.toBe(0);
    expect(r.text).toContain("isn't in a folder git ignores");
  });
});

describe('contest draft --secrets', () => {
  it('registers the draft with its secrets; refuses a public path', async () => {
    const bad = await contestDraft(ctx(), ['data/private/contests/secret-test.json', '--secrets', 'public/secret-test.secrets.json', '--reason', 't']);
    expect(bad.code).not.toBe(0);
    const good = await contestDraft(ctx(), [
      'data/private/contests/secret-test.json',
      '--secrets',
      'data/private/contests/secret-test.secrets.json',
      '--reason',
      't',
    ]);
    expect(good.code, good.text).toBe(0);
    expect((await env.DB.prepare('SELECT count(*) AS n FROM contest_secrets').first<{ n: number }>())!.n).toBe(2);
    expect(good.text).not.toMatch(RULE_TEXT);
  });
});

describe('contest preview --secrets', () => {
  it('scores with the file’s secret bonuses, and says when they are left out', async () => {
    const without = await contestPreview(ctx(), ['data/private/contests/secret-test.json', '--logs', 'data/private/logs']);
    expect(without.text).toContain('Secret bonuses: NOT applied');
    const withSecrets = await contestPreview(ctx(), [
      'data/private/contests/secret-test.json',
      '--logs',
      'data/private/logs',
      '--secrets',
      'data/private/contests/secret-test.secrets.json',
    ]);
    expect(withSecrets.code, withSecrets.text).toBe(0);
    expect(withSecrets.text).toContain('Secret bonuses: applied, from the secrets file given.');
    const jan = (withSecrets.json as { boards: { id: string; rows: { total: number }[] }[] }).boards.find((b) => b.id === 'jan')!;
    expect(jan.rows[0]!.total).toBe(39);
  });
});
