/** 023 (ADR-0024): validates a secrets file's shape and its conditions; never throws. */
import { SECRETS_SPEC } from '../schema/spec.js';
import type { Contest } from '../schema/types.js';
import type { Issue } from '../types.js';
import { isRecord, Issues, ptr } from '../validate/issues.js';
import { SemanticContext } from '../validate/semantic.js';
import { checkStructure } from '../validate/structure.js';
import type { SecretsFile } from './types.js';

export type SecretsValidation = { ok: true; file: SecretsFile; warnings: Issue[] } | { ok: false; errors: Issue[]; warnings: Issue[] };

/** Conditions are checked against the vocabulary and, when given, the contest's own classifications and custom fields. */
export function validateSecretsFile(doc: unknown, contest?: Contest): SecretsValidation {
  const issues = new Issues();
  if (!isRecord(doc)) {
    issues.error('WRONG_TYPE', '/', 'a secrets file must be a JSON object');
    return { ok: false, errors: issues.errors, warnings: [] };
  }
  const ctx = new SemanticContext((contest ?? {}) as unknown as Record<string, unknown>, issues, {});
  checkStructure(SECRETS_SPEC, doc, '/', issues, (p, path, context) => ctx.checkPredicate(p, path, context));
  if (Array.isArray(doc.scopes)) {
    const seen = new Set<string>();
    doc.scopes.forEach((s, i) => {
      if (!isRecord(s) || typeof s.scope !== 'string') return;
      if (seen.has(s.scope)) issues.error('DUPLICATE_ID', ptr(`/scopes/${i}`, 'scope'), `the period "${s.scope}" is already given`);
      seen.add(s.scope);
    });
  }
  return issues.errors.length
    ? { ok: false, errors: issues.errors, warnings: issues.warnings }
    : { ok: true, file: doc as unknown as SecretsFile, warnings: issues.warnings };
}
