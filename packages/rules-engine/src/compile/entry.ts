/** Entry declarations (FR-026, spec US7 AS3): the engine defines the rule; the website enforces it. */
import { lowerFirst } from '../rules-text/phrases.js';
import type { EntrantContext, Issue } from '../types.js';
import type { CompiledContest } from './compile.js';

/**
 * Checks a proposed change to an entrant's declarations. A declaration locked "on first upload"
 * can't change once the entrant has uploaded; any value must be one of the declared options.
 */
export function checkDeclarationChange(cc: CompiledContest, entrant: EntrantContext, proposed: Record<string, string>): Issue[] {
  const issues: Issue[] = [];
  for (const d of cc.contest.entry.declarations ?? []) {
    if (!Object.hasOwn(proposed, d.id)) continue;
    const value = proposed[d.id]!;
    const path = `/declarations/${d.id}`;
    if (!d.options.includes(value)) {
      issues.push({ severity: 'error', code: 'DECLARATION_UNKNOWN_OPTION', path, message: `"${value}" isn't one of the ${lowerFirst(d.label)} options: ${d.options.join(', ')}` });
      continue;
    }
    const current = entrant.declarations[d.id];
    if (d.lock === 'on-first-upload' && entrant.firstUploadAt !== null && current !== undefined && current !== value)
      issues.push({ severity: 'error', code: 'DECLARATION_LOCKED', path, message: `Your ${lowerFirst(d.label)} was fixed as ${current} when you first uploaded, and can't be changed` });
  }
  return issues;
}
