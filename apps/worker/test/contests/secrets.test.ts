/** 023 T028–T029: storing secret bonuses with a contest, and the publish guard (ADR-0024). */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { isScopeRevealed, loadSecretRows, REVEALED_SECRETS_SQL, revealedScopes, scopesOf, unmatchedCommitments } from '../../src/contests/secrets.js';
import { registerContest, registerContestResult } from '../client.js';
import { resetDb } from '../helpers.js';
import { committedContest, SECRET_CLOSE, SECRET_ID, secretContest, secretRows, secretsFile } from '../secrets-helpers.js';

beforeEach(() => resetDb());

describe('registering a contest with secret bonuses', () => {
  it('a draft with --secrets stores every scope, matched to its fingerprint', async () => {
    const contest = await committedContest();
    await registerContest(contest, 'draft', undefined, secretsFile());
    const rows = await secretRows();
    expect(rows.map((r) => r.scope)).toEqual(['feb', 'jan']);
    expect(rows.map((r) => r.fingerprint).sort()).toEqual(contest.secretBonuses!.commitments.map((c) => c.fingerprint).sort());
    expect(scopesOf(await loadSecretRows(env.DB, SECRET_ID))).toEqual([...secretsFile().scopes].reverse());
  });

  it('refuses commitments without stored secrets, and a file that does not match', async () => {
    const contest = await committedContest();
    const without = await registerContestResult(contest, 'draft');
    expect(without.code).not.toBe(0);
    expect(without.text).toContain('SECRETS_MISSING');
    const changed = secretsFile();
    changed.scopes[1]!.rules[0]!.times = 3;
    const wrong = await registerContestResult(contest, 'draft', undefined, changed);
    expect(wrong.code).not.toBe(0);
    expect(wrong.text).toContain('SECRETS_FINGERPRINT_MISMATCH (feb)');
    expect(wrong.text).not.toContain('Valentine');
    expect(await secretRows()).toEqual([]);
  });

  it('publishing needs the bonuses drawn and stored; once stored, no file is needed', async () => {
    const undrawn = await registerContestResult(secretContest([]), 'published');
    expect(undrawn.code).not.toBe(0);
    expect(undrawn.text).toContain('SECRETS_MISSING');
    const contest = await committedContest();
    await registerContest(contest, 'draft', undefined, secretsFile());
    await registerContest(contest, 'published');
    expect((await env.DB.prepare('SELECT status FROM contests WHERE id = ?1').bind(SECRET_ID).first<{ status: string }>())!.status).toBe('published');
  });

  it('re-registering a draft with new secrets replaces them, and drops scopes it no longer commits to', async () => {
    await registerContest(await committedContest(), 'draft', undefined, secretsFile());
    const janOnly = secretsFile();
    janOnly.scopes = [janOnly.scopes[0]!];
    await registerContest(await committedContest(janOnly), 'draft', undefined, janOnly);
    expect((await secretRows()).map((r) => r.scope)).toEqual(['jan']);
  });

  it('refuses a secrets file for a contest without secretBonuses', async () => {
    const plain = secretContest();
    delete plain.secretBonuses;
    const r = await registerContestResult(plain, 'draft', undefined, secretsFile());
    expect(r.code).not.toBe(0);
  });
});

describe('reading secrets back', () => {
  it('names the commitments with no matching stored row', async () => {
    const contest = await committedContest();
    expect(unmatchedCommitments(contest, [])).toEqual(['jan', 'feb']);
    await registerContest(contest, 'draft', undefined, secretsFile());
    expect(unmatchedCommitments(contest, await loadSecretRows(env.DB, SECRET_ID))).toEqual([]);
  });

  it('reveals each scope when its uploads close', async () => {
    const contest = await committedContest();
    contest.period.segments![0]!.uploadsCloseAt = '2027-02-05T00:00:00Z';
    await registerContest(contest, 'draft', undefined, secretsFile());
    const rows = await loadSecretRows(env.DB, SECRET_ID);
    const JAN_CLOSE = Date.UTC(2027, 1, 5) / 1000;
    expect(isScopeRevealed(contest, 'jan', JAN_CLOSE - 1)).toBe(false);
    expect(revealedScopes(contest, rows, JAN_CLOSE).map((s) => s.scope)).toEqual(['jan']);
    expect(revealedScopes(contest, rows, SECRET_CLOSE).map((s) => s.scope)).toEqual(['feb', 'jan']);
    const count = (now: number) =>
      env.DB.prepare(`SELECT ${REVEALED_SECRETS_SQL} AS n FROM contests c WHERE c.id = ?1`)
        .bind(SECRET_ID, now)
        .first<{ n: number }>()
        .then((r) => r!.n);
    expect([await count(JAN_CLOSE - 1), await count(JAN_CLOSE), await count(SECRET_CLOSE)]).toEqual([0, 1, 2]);
  });
});
