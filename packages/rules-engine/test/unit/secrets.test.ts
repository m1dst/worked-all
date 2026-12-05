/**
 * 023 T020–T024 (ADR-0024, data-model §2): the secrets file, fingerprints, merging secret rules into
 * a contest, reveal times, and checking a secrets file against a contest's commitments.
 */
import { createHash } from 'node:crypto';
import { canonicalJson } from '@sdarc/radio-kit/ham';
import { describe, expect, it } from 'vitest';
import {
  checkSecrets,
  compileContest,
  enrichQso,
  revealAt,
  secretFingerprint,
  validateSecretsFile,
  withSecrets,
  type Contest,
  type SecretsFile,
} from '../../src/index.js';
import { loadRef, q } from '../helpers/fixtures.js';
import { SALT_FEB, SALT_JAN, secretContest, secretsFile } from '../helpers/secrets.js';

const committed = async (file: SecretsFile = secretsFile()): Promise<Contest> =>
  secretContest(await Promise.all(file.scopes.map(async (s) => ({ scope: s.scope, fingerprint: await secretFingerprint(file.contest, s) }))));

describe('validateSecretsFile (T020)', () => {
  const codes = (doc: unknown) => {
    const r = validateSecretsFile(doc);
    return r.ok ? [] : r.errors.map((e) => ({ code: e.code, path: e.path }));
  };

  it('accepts a well-formed file', () => {
    const r = validateSecretsFile(secretsFile());
    expect(r.ok ? r.warnings : r.errors).toEqual([]);
  });

  it('checks the format, salts, rules and their limits', () => {
    expect(codes({ ...secretsFile(), format: 'worked-all/secret-bonuses@2' }).map((e) => e.path)).toContain('/format');
    const f = secretsFile();
    f.scopes[0]!.salt = 'ABC';
    expect(codes(f)).toContainEqual({ code: 'PATTERN', path: '/scopes/0/salt' });
    const g = secretsFile();
    g.scopes[1]!.rules = [];
    expect(codes(g)).toContainEqual({ code: 'OUT_OF_RANGE', path: '/scopes/1/rules' });
    const h = secretsFile();
    h.scopes[0]!.rules[0]!.label = '';
    expect(codes(h)).toContainEqual({ code: 'TOO_SHORT', path: '/scopes/0/rules/0/label' });
    const i = secretsFile();
    i.scopes[0]!.rules[0]!.description = 'x'.repeat(201);
    expect(codes(i)).toContainEqual({ code: 'TOO_LONG', path: '/scopes/0/rules/0/description' });
  });

  it('checks conditions against the vocabulary', () => {
    const f = secretsFile();
    (f.scopes[0]!.rules[0]!.when as Record<string, unknown>) = { wekday: { eq: 'FRI' } };
    expect(codes(f)).toContainEqual({ code: 'UNKNOWN_FIELD', path: '/scopes/0/rules/0/when/wekday' });
  });

  it('refuses a scope given twice', () => {
    const f = secretsFile();
    f.scopes[1]!.scope = 'jan';
    expect(codes(f)).toContainEqual({ code: 'DUPLICATE_ID', path: '/scopes/1/scope' });
  });
});

describe('secretFingerprint (T021)', () => {
  it('is SHA-256 of the prefix, contest, scope, salt and canonical rules', async () => {
    const s = secretsFile().scopes[0]!;
    const want = createHash('sha256')
      .update(`worked-all-secret-bonuses|secret-test|jan|${SALT_JAN}|${canonicalJson(s.rules)}`)
      .digest('hex');
    expect(await secretFingerprint('secret-test', s)).toBe(want);
  });

  it('changes with any rule field, the salt, the scope or the contest, but not with key order', async () => {
    const base = await secretFingerprint('secret-test', secretsFile().scopes[0]!);
    const variants: SecretsFile['scopes'][number][] = [];
    const a = secretsFile().scopes[0]!;
    a.rules[0]!.times = 2;
    variants.push(a);
    const b = secretsFile().scopes[0]!;
    b.rules[1]!.description = 'nine';
    variants.push(b);
    variants.push({ ...secretsFile().scopes[0]!, salt: SALT_FEB });
    variants.push({ ...secretsFile().scopes[0]!, scope: 'feb' });
    for (const v of variants) expect(await secretFingerprint('secret-test', v)).not.toBe(base);
    expect(await secretFingerprint('other', secretsFile().scopes[0]!)).not.toBe(base);
    const reordered = secretsFile().scopes[0]!;
    reordered.rules[0] = {
      description: reordered.rules[0]!.description,
      label: reordered.rules[0]!.label,
      times: 3,
      when: { hour: { eq: 17 }, weekday: { eq: 'FRI' } },
    };
    expect(await secretFingerprint('secret-test', reordered)).toBe(base);
  });
});

describe('withSecrets (T022)', () => {
  const ref = loadRef();
  const pointsAt = (c: Contest, at: string, call = 'K1ABC') => {
    const cc = compileContest(c, ref);
    const eq = q(call, at, '20m', 'CW');
    const seg = cc.segmentAt(eq.qso.qsoAt)!;
    return (cc.segmentRules[seg] ?? cc.rules).pointsOf(enrichQso(cc, eq));
  };

  it('changes nothing without secrets', () => {
    const c = secretContest();
    expect(withSecrets(c, [])).toEqual(c);
  });

  it('adds each scope’s rules to its segment, with neutral labels and a secret reference', () => {
    const c = withSecrets(secretContest(), secretsFile().scopes);
    // 1 January 2027 is a Friday.
    expect(pointsAt(c, '2027-01-01 17:30')).toEqual({ points: 39, multiplierLabel: 'Secret bonus ×3', secretRef: 'jan#0' });
    expect(pointsAt(c, '2027-01-04 09:00')).toEqual({ points: 26, multiplierLabel: 'Secret bonus ×2', secretRef: 'jan#1' });
    expect(pointsAt(c, '2027-01-04 10:00')).toEqual({ points: 13 });
    // February has no rules of its own: the contest's points are copied into it first.
    expect(pointsAt(c, '2027-02-14 10:00')).toEqual({ points: 26, multiplierLabel: 'Secret bonus ×2', secretRef: 'feb#0' });
  });

  it('applies the whole-contest scope "*" everywhere', () => {
    const f = secretsFile();
    const c = withSecrets(secretContest(), [
      { scope: '*', salt: SALT_JAN, rules: [{ when: { minute: { eq: 7 } }, times: 2, label: 'Seven', description: 'minute 7' }] },
    ]);
    expect(pointsAt(c, '2027-01-05 10:07')).toMatchObject({ points: 26, secretRef: '*#0' });
    expect(pointsAt(c, '2027-02-05 10:07')).toMatchObject({ points: 26, secretRef: '*#0' });
    expect(f).toEqual(secretsFile());
  });

  it('largest only: a public multiplier of the same size wins, so nothing secret is implied', () => {
    const c = secretContest();
    c.period.segments![0]!.rules!.points!.multipliers = [{ when: { hour: { eq: 17 } }, times: 3, label: 'Tea time' }];
    expect(pointsAt(withSecrets(c, secretsFile().scopes), '2027-01-01 17:30')).toEqual({ points: 39, multiplierLabel: 'Tea time' });
  });

  it('stacking multiplies, and names the secret part neutrally', () => {
    const c = secretContest();
    c.secretBonuses!.stack = true;
    c.period.segments![0]!.rules!.points!.stack = true;
    c.period.segments![0]!.rules!.points!.multipliers = [{ when: { hour: { eq: 17 } }, times: 2, label: 'Tea time' }];
    expect(pointsAt(withSecrets(c, secretsFile().scopes), '2027-01-01 17:30')).toEqual({
      points: 78,
      multiplierLabel: 'Tea time + secret bonus ×3',
      secretRef: 'jan#0',
    });
  });
});

describe('revealAt (T023)', () => {
  it('is the segment’s own upload close, else the contest’s', () => {
    const c = secretContest();
    c.period.segments![0]!.uploadsCloseAt = '2027-02-05T00:00:00Z';
    expect(revealAt(c, 'jan')).toBe('2027-02-05T00:00:00Z');
    expect(revealAt(c, 'feb')).toBe('2027-03-05T00:00:00Z');
    expect(revealAt(c, '*')).toBe('2027-03-05T00:00:00Z');
  });
});

describe('checkSecrets (T024)', () => {
  const codes = async (c: Contest, f: SecretsFile) =>
    (await checkSecrets(c, f)).map((p) => `${p.severity === 'warning' ? 'warning ' : ''}${p.code}${p.scope ? ` ${p.scope}` : ''}`);

  it('passes when every commitment matches', async () => {
    expect(await codes(await committed(), secretsFile())).toEqual([]);
  });

  it('names a wrong contest, a missing or extra scope, and a fingerprint that does not match', async () => {
    const c = await committed();
    expect(await codes(c, { ...secretsFile(), contest: 'other' })).toContain('SECRETS_CONTEST_MISMATCH');
    const fewer = secretsFile();
    fewer.scopes.pop();
    expect(await codes(c, fewer)).toContain('SECRETS_SCOPE_MISMATCH feb');
    const changed = secretsFile();
    changed.scopes[1]!.rules[0]!.times = 3;
    expect(await codes(c, changed)).toContain('SECRETS_FINGERPRINT_MISMATCH feb');
  });

  it('refuses multipliers the contest does not declare, unknown scopes and a stacking conflict', async () => {
    const f = secretsFile();
    f.scopes[1]!.rules[0]!.times = 4;
    expect(await codes(await committed(f), f)).toContain('SECRET_TIMES_NOT_DECLARED feb');
    const g = secretsFile();
    g.scopes[1]!.scope = 'mar';
    expect(await codes(await committed(g), g)).toContain('SECRET_SCOPE_UNKNOWN mar');
    const c = await committed();
    c.points.stack = true;
    expect(await codes(c, secretsFile())).toContain('SECRET_STACK_CONFLICT');
  });

  it('warns about a field outside the counting slot, and a rule that matches every minute', async () => {
    const f = secretsFile();
    f.scopes[1]!.rules = [
      { when: { band: { eq: '6m' } }, times: 2, label: 'Six', description: '6m' },
      { when: { minute: { between: [0, 59] } }, times: 3, label: 'Always', description: 'always' },
    ];
    const c = await committed(f);
    c.countOncePer = ['entity', 'date', 'hour', 'minute', 'mode'];
    const got = await codes(c, f);
    expect(got).toContain('warning MULTIPLIER_FIELD_OUTSIDE_SLOT feb');
    expect(got).toContain('warning SECRET_RULE_ALWAYS feb');
  });
});

describe('secretsJsonSchema (T020)', () => {
  it('describes the secrets file, with its own wording', async () => {
    const { secretsJsonSchema } = await import('../../src/schema/json-schema.js');
    const s = secretsJsonSchema() as { required: string[]; properties: Record<string, { items?: { properties: Record<string, { description?: string }> } }> };
    expect(s.required).toEqual(['format', 'contest', 'scopes']);
    expect(s.properties.scopes!.items!.properties.salt!.description).toContain('secure random source');
  });
});
