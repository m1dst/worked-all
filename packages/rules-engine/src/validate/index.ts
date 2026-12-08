/**
 * validateContest (FR-001–FR-004): never throws, never executes anything in the document, and
 * reports every problem with a JSON Pointer path and a plain-English message.
 */
import { CONTEST_SPEC, LIMITS } from '../schema/spec.js';
import type { Contest } from '../schema/types.js';
import type { Issue } from '../types.js';
import { isRecord, Issues } from './issues.js';
import { checkSemantics, SemanticContext, type ValidateOptions } from './semantic.js';
import { checkStructure } from './structure.js';

export type { ValidateOptions };

export type ValidationResult = { ok: true; contest: Contest; warnings: Issue[] } | { ok: false; errors: Issue[]; warnings: Issue[] };

export function validateContest(doc: unknown, options: ValidateOptions = {}): ValidationResult {
  const issues = new Issues();
  if (!isRecord(doc)) {
    issues.error('WRONG_TYPE', '/', 'a contest must be a JSON object');
    return { ok: false, errors: issues.errors, warnings: [] };
  }
  const bytes = new TextEncoder().encode(JSON.stringify(doc)).length;
  if (bytes > LIMITS.bytes)
    issues.error('DOCUMENT_TOO_LARGE', '/', `a contest may be at most ${LIMITS.bytes / 1024} KB (this one is ${Math.ceil(bytes / 1024)} KB)`);

  const ctx = new SemanticContext(doc, issues, options);
  checkStructure(CONTEST_SPEC, doc, '/', issues, (p, path, context) => ctx.checkPredicate(p, path, context));
  checkSemantics(ctx);

  return issues.errors.length
    ? { ok: false, errors: issues.errors, warnings: issues.warnings }
    : { ok: true, contest: doc as unknown as Contest, warnings: issues.warnings };
}
