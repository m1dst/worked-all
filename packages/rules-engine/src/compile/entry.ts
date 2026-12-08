/**
 * Entry rules (002 FR-026; 004 FR-016, FR-019, research R8): the engine defines them, the website
 * enforces them. Neither function needs the country table, so entering a contest stays cheap.
 */
import { describeEntrantPredicate } from '../rules-text/describe.js';
import { lowerFirst } from '../rules-text/phrases.js';
import type { Contest } from '../schema/types.js';
import type { EntrantContext, Issue, RefData } from '../types.js';
import { compileEntrantPredicate, type CompiledContest } from './compile.js';

const contestOf = (c: Contest | CompiledContest): Contest => ('contest' in c && 'boards' in c ? (c as CompiledContest).contest : (c as Contest));

/**
 * Whether `entrant` may enter `contest`, judged from the lists alone (membership "now", or the
 * entrant's own `lists`). When not, `rule` is the entry rule in the words of the rules page's
 * "Who can enter" section ("You can enter if <rule>.").
 */
export function checkEntry(contest: Contest, entrant: EntrantContext, lists: RefData['lists']): { eligible: true } | { eligible: false; rule: string } {
  const rule = contest.entry.entrants;
  if (rule === 'anyone') return { eligible: true };
  // Entrant predicates read only the lists; the country table is never touched.
  const ref = { lists, countryVersion: '', countryTable: undefined as never } satisfies RefData;
  return compileEntrantPredicate(rule, ref)(entrant)
    ? { eligible: true }
    : { eligible: false, rule: describeEntrantPredicate(rule, { contest } as CompiledContest) };
}

/**
 * Checks a proposed change to an entrant's declarations. A declaration locked "on first upload"
 * can't change once the entrant has uploaded; any value must be one of the declared options.
 */
export function checkDeclarationChange(c: Contest | CompiledContest, entrant: EntrantContext, proposed: Record<string, string>): Issue[] {
  const issues: Issue[] = [];
  for (const d of contestOf(c).entry.declarations ?? []) {
    if (!Object.hasOwn(proposed, d.id)) continue;
    const value = proposed[d.id]!;
    const path = `/declarations/${d.id}`;
    if (!d.options.includes(value)) {
      issues.push({
        severity: 'error',
        code: 'DECLARATION_UNKNOWN_OPTION',
        path,
        message: `"${value}" isn't one of the ${lowerFirst(d.label)} options: ${d.options.join(', ')}`,
      });
      continue;
    }
    const current = entrant.declarations[d.id];
    if (d.lock === 'on-first-upload' && entrant.firstUploadAt !== null && current !== undefined && current !== value)
      issues.push({
        severity: 'error',
        code: 'DECLARATION_LOCKED',
        path,
        message: `Your ${lowerFirst(d.label)} was fixed as ${current} when you first uploaded, and can't be changed`,
      });
  }
  return issues;
}
