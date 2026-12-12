/** 023 T031 (ADR-0024): the rules route, the verifier route and an entrant's explanations, before and after the reveal. */
import { secretFingerprint } from '@worked-all/rules-engine';
import { beforeEach, describe, expect, it } from 'vitest';
import { client, registerAs, registerContest, T0 } from '../client.js';
import { resetDb } from '../helpers.js';
import { finishAll, recordsOf, upload } from '../scoring-helpers.js';
import { committedContest, SECRET_CLOSE, SECRET_ID, SECRET_LOG, secretContest, secretsFile, setupSecretContest } from '../secrets-helpers.js';

const SECRET_WORDS = /Friday at five|Fridays from|Nine o|Valentine|0123456789abcdef0123456789abcdef/;

beforeEach(async () => {
  await resetDb();
  await setupSecretContest();
});

describe('GET /contests/:id/rules', () => {
  it('before the reveal: fingerprints and reveal times, the explaining paragraph, and nothing secret', async () => {
    const r = await client({ now: T0 }).get(`/contests/${SECRET_ID}/rules`);
    expect(r.status).toBe(200);
    expect(r.json.secretBonuses).toEqual([
      { scope: 'jan', fingerprint: expect.stringMatching(/^[0-9a-f]{64}$/), revealsAt: '2027-03-05T00:00:00Z', revealed: null },
      { scope: 'feb', fingerprint: expect.stringMatching(/^[0-9a-f]{64}$/), revealsAt: '2027-03-05T00:00:00Z', revealed: null },
    ]);
    expect(JSON.stringify(r.json)).toContain('This contest has secret bonuses.');
    expect(JSON.stringify(r.json)).not.toMatch(SECRET_WORDS);
  });

  it('after the reveal (the first request after the close rebuilds): the rules, their salts, and the page lists them', async () => {
    expect((await client({ now: SECRET_CLOSE - 1 }).get(`/contests/${SECRET_ID}/rules`)).json.secretBonuses[0].revealed).toBeNull();
    const r = await client({ now: SECRET_CLOSE }).get(`/contests/${SECRET_ID}/rules`);
    const jan = r.json.secretBonuses[0];
    expect(jan.revealed).toEqual({ salt: secretsFile().scopes[0]!.salt, rules: secretsFile().scopes[0]!.rules });
    expect(await secretFingerprint(SECRET_ID, { scope: 'jan', ...jan.revealed })).toBe(jan.fingerprint);
    expect(JSON.stringify(r.json)).toContain('["Friday at five","Fridays from 17:00 to 17:59 UTC","×3"]');
  });
});

describe('GET /contests/:id/secrets', () => {
  it('serves the verifier data, revealed with the rules page', async () => {
    const before = await client({ now: T0 }).get(`/contests/${SECRET_ID}/secrets`);
    expect(before.status).toBe(200);
    expect(before.json).toMatchObject({ id: SECRET_ID, title: 'Secret test' });
    expect(before.json.scopes.every((s: { revealed: unknown }) => s.revealed === null)).toBe(true);
    expect(JSON.stringify(before.json)).not.toMatch(SECRET_WORDS);
    const after = await client({ now: SECRET_CLOSE }).get(`/contests/${SECRET_ID}/secrets`);
    expect(after.json.scopes.every((s: { revealed: unknown }) => s.revealed !== null)).toBe(true);
  });

  it('is 404 for a contest without secret bonuses', async () => {
    const plain = { ...secretContest(), id: 'plain-test' };
    delete (plain as { secretBonuses?: unknown }).secretBonuses;
    await registerContest(plain, 'open');
    expect((await client({ now: T0 }).get('/contests/plain-test/secrets')).status).toBe(404);
  });
});

describe("an entrant's explanations", () => {
  it('say "secret bonus" before the reveal and name the rule after it', async () => {
    // January's uploads close on 5 February, inside the session's 30 days, revealing January's rules then.
    await resetDb();
    const contest = await committedContest();
    contest.period.segments![0]!.uploadsCloseAt = '2027-02-05T00:00:00Z';
    await setupSecretContest(['G4OED'], contest);
    const JAN_CLOSE = Date.UTC(2027, 1, 5) / 1000;
    const { c } = await registerAs('G4OED', { now: T0 });
    const { importId } = await upload(c, recordsOf(SECRET_LOG));
    await finishAll(c, importId);
    const k1 = async () => {
      const r = await c.get(`/contests/${SECRET_ID}/me/contacts`);
      expect(r.status).toBe(200);
      return r.json.contacts.find((x: { workedCall: string }) => x.workedCall === 'K1ABC').explanations.find((e: { board: string }) => e.board === 'jan');
    };
    const before = await k1();
    expect(before.message).toContain('13 × 3 (secret bonus) = 39');
    expect(before.secret).toEqual({ times: 3, revealed: false });
    c.now = JAN_CLOSE;
    const after = await k1();
    expect(after.message).toContain('13 × 3 (Friday at five: Fridays from 17:00 to 17:59 UTC) = 39');
    expect(after.secret).toMatchObject({ revealed: true, label: 'Friday at five' });
  });
});
