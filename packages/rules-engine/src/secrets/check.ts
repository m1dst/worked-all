/**
 * 023 (ADR-0024, data-model §2): checks a secrets file against a contest's commitments. Errors stop
 * a contest being registered with these secrets; warnings are shown to the organiser.
 */
import type { Contest } from '../schema/types.js';
import { fieldsOutsideSlot } from '../validate/slot.js';
import { validateSecretsFile } from './file.js';
import { secretFingerprint } from './fingerprint.js';
import { minutesMatched } from './minutes.js';
import { scopeRange } from './reveal.js';
import type { SecretProblem, SecretsFile } from './types.js';

export async function checkSecrets(contest: Contest, file: unknown): Promise<SecretProblem[]> {
  const out: SecretProblem[] = [];
  const err = (code: string, message: string, scope?: string) => out.push({ severity: 'error', code, message, ...(scope !== undefined ? { scope } : {}) });
  const warn = (code: string, message: string, scope?: string) => out.push({ severity: 'warning', code, message, ...(scope !== undefined ? { scope } : {}) });

  const v = validateSecretsFile(file, contest);
  if (!v.ok) {
    for (const e of v.errors) out.push({ severity: 'error', code: e.code, message: e.message, path: e.path });
    return out;
  }
  const f: SecretsFile = v.file;
  const sb = contest.secretBonuses;
  if (!sb) {
    err('SECRETS_NOT_DECLARED', 'this contest has no "secretBonuses", so it takes no secret rules');
    return out;
  }
  if (f.contest !== contest.id) err('SECRETS_CONTEST_MISMATCH', `these secrets are for "${f.contest}", not "${contest.id}"`);

  const segIds = new Set((contest.period.segments ?? []).map((s) => s.id));
  const committed = new Map(sb.commitments.map((c) => [c.scope, c.fingerprint]));
  const given = new Map(f.scopes.map((s) => [s.scope, s]));
  for (const scope of committed.keys())
    if (!given.has(scope)) err('SECRETS_SCOPE_MISMATCH', `the contest commits to secret rules for "${scope}", but this file has none`, scope);
  for (const scope of given.keys())
    if (!committed.has(scope)) err('SECRETS_SCOPE_MISMATCH', `this file has rules for "${scope}", but the contest commits to none`, scope);

  const stack = sb.stack ?? false;
  const stacks = [contest.points.stack, ...(contest.period.segments ?? []).map((s) => s.rules?.points?.stack)];
  if (stacks.some((x) => x !== undefined && x !== stack))
    err('SECRET_STACK_CONFLICT', `"secretBonuses.stack" is ${stack}, but a "points.stack" says otherwise; they must agree`);

  for (const s of f.scopes) {
    if (s.scope !== '*' && !segIds.has(s.scope))
      err('SECRET_SCOPE_UNKNOWN', `"${s.scope}" isn't a period of this contest (or "*" for the whole contest)`, s.scope);
    const fp = committed.get(s.scope);
    if (fp !== undefined && fp !== (await secretFingerprint(f.contest, s)))
      err(
        'SECRETS_FINGERPRINT_MISMATCH',
        `the rules for "${s.scope}" don't match the fingerprint in the contest file (were they changed after sealing?)`,
        s.scope,
      );
    const seg = contest.period.segments?.find((x) => x.id === s.scope);
    const slot = seg?.rules?.countOncePer ?? contest.countOncePer;
    const aggregate = seg?.rules?.aggregate ?? contest.aggregate;
    const entityOf = seg?.rules?.entity?.of ?? contest.entity.of;
    const range = scopeRange(contest, s.scope);
    s.rules.forEach((r, i) => {
      if (!sb.multipliers.includes(r.times))
        err('SECRET_TIMES_NOT_DECLARED', `rule ${i + 1} multiplies by ${r.times}, but the contest only declares ×${sb.multipliers.join(' or ×')}`, s.scope);
      if (aggregate.kind === 'best') {
        const outside = fieldsOutsideSlot(r.when, slot, entityOf, contest.dimensions as Record<string, unknown> | undefined);
        if (outside.length)
          warn(
            'MULTIPLIER_FIELD_OUTSIDE_SLOT',
            `rule ${i + 1} depends on ${outside.map((x) => `"${x}"`).join(', ')}, which "countOncePer" doesn't fix: an earlier credit in the same slot could hide it`,
            s.scope,
          );
      }
      if (range) {
        const m = minutesMatched(r.when, Date.parse(range.start) / 1000, Date.parse(range.end) / 1000);
        if (m && m.matched === m.total)
          warn('SECRET_RULE_ALWAYS', `rule ${i + 1} ("${r.label}") matches every minute of the period, so it isn't much of a secret`, s.scope);
        if (m && m.matched === 0) warn('SECRET_RULE_NEVER', `rule ${i + 1} ("${r.label}") never matches in the period`, s.scope);
      }
    });
  }
  return out;
}
