/** 023 T029: amending a published contest's secret bonuses before (and not after) their reveal (ADR-0024). */
import { env } from 'cloudflare:test';
import type { SecretsFile } from '@worked-all/rules-engine';
import { beforeEach, describe, expect, it } from 'vitest';
import { applyAmendment, diffRules, validateAmendment } from '../../src/contests/amend.js';
import { loadSecretRows } from '../../src/contests/secrets.js';
import { getContest } from '../../src/contests/store.js';
import { createD1RefStore } from '../../src/refdata/d1-store.js';
import { registerContest, T0 } from '../client.js';
import { resetDb } from '../helpers.js';
import { committedContest, SECRET_CLOSE, SECRET_ID, secretRows, secretsFile } from '../secrets-helpers.js';

const loaded = async () => (await getContest(env.DB, SECRET_ID))!;

/** February's rule changed to a ×3 on the 15th. */
function newFeb(): SecretsFile {
  const f = secretsFile();
  f.scopes[1]!.rules = [{ when: { day: { eq: 15 } }, times: 3, label: 'Ides', description: 'the 15th, all day' }];
  return f;
}

beforeEach(async () => {
  await resetDb();
  await registerContest(await committedContest(), 'draft', undefined, secretsFile());
  await registerContest(await committedContest(), 'open');
});

describe('amending secret bonuses', () => {
  it('before the reveal: replaces the period’s rules, and the changelog names only fingerprints', async () => {
    const { row, contest } = await loaded();
    const next = await committedContest(newFeb());
    const v = await validateAmendment(row, next, T0, null, { stored: await loadSecretRows(env.DB, SECRET_ID), file: newFeb() });
    expect(v.reason).toBeUndefined();
    const lines = diffRules(contest, next);
    expect(lines).toEqual([expect.stringMatching(/^Secret bonuses for February changed \(fingerprint [0-9a-f]{8}… → [0-9a-f]{8}…\)$/)]);
    const applied = await applyAmendment(env.DB, createD1RefStore(env.DB), {
      row,
      contest: v.contest!,
      fromHash: v.fromHash!,
      toHash: v.toHash!,
      lines,
      reason: 'test',
      actor: 'test',
      now: T0,
      secrets: v.secrets!,
    });
    expect(applied.summary).not.toMatch(/Ides|15th/);
    const feb = (await secretRows()).find((r) => r.scope === 'feb')!;
    expect(feb.fingerprint).toBe(next.secretBonuses!.commitments.find((c) => c.scope === 'feb')!.fingerprint);
    const changelog = (await env.DB.prepare('SELECT text FROM changelog_entries WHERE contest_id = ?1').bind(SECRET_ID).all<{ text: string }>()).results;
    expect(changelog.map((r) => r.text).join(' ')).not.toMatch(/Ides|15th/);
  });

  it('refuses new fingerprints without a matching secrets file', async () => {
    const { row } = await loaded();
    const next = await committedContest(newFeb());
    const without = await validateAmendment(row, next, T0, null, { stored: await loadSecretRows(env.DB, SECRET_ID) });
    expect(without.reason).toMatch(/SECRETS_MISSING.*feb/);
    const wrong = await validateAmendment(row, next, T0, null, { stored: [], file: secretsFile() });
    expect(wrong.reason).toMatch(/SECRETS_FINGERPRINT_MISMATCH/);
  });

  it('after the reveal: refuses to change a revealed period', async () => {
    const { row } = await loaded();
    const v = await validateAmendment(row, await committedContest(newFeb()), SECRET_CLOSE, null, {
      stored: await loadSecretRows(env.DB, SECRET_ID),
      file: newFeb(),
    });
    expect(v.reason).toMatch(/^SECRET_ALREADY_REVEALED: .*"feb"/);
  });

  it('a stale amendment changes nothing: the contest row and the secrets roll back together', async () => {
    const { row } = await loaded();
    const next = await committedContest(newFeb());
    const v = await validateAmendment(row, next, T0, null, { stored: await loadSecretRows(env.DB, SECRET_ID), file: newFeb() });
    const before = await secretRows();
    await expect(
      applyAmendment(env.DB, createD1RefStore(env.DB), {
        row,
        contest: v.contest!,
        fromHash: 'not-the-current-hash',
        toHash: v.toHash!,
        lines: [],
        reason: 'test',
        actor: 'test',
        now: T0,
        secrets: v.secrets!,
      }),
    ).rejects.toThrow();
    expect(await secretRows()).toEqual(before);
  });
});
