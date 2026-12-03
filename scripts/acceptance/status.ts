/**
 * 014 (FR-012; data-model "Check result and status"): turns check results and the records
 * (manual checks, owner-accepted exceptions) into each criterion's status, and renders the table.
 */
import type { Criterion } from './criteria.js';

export type Outcome = 'passed' | 'failed' | 'unavailable' | 'not run';
export interface CheckResult {
  check: string;
  outcome: Outcome;
  ms: number;
  detail?: string;
}

export interface ManualRecord {
  criterion: string;
  date: string;
  by: string;
  tools: string;
  result: 'pass' | 'fail';
  notes: string;
}
export interface ExceptionRecord {
  criterion: string;
  reason: string;
  substitute: string[];
  followUp: string;
  acceptedBy: string | null;
  acceptedOn: string | null;
}
export interface Records {
  manual: ManualRecord[];
  exceptions: ExceptionRecord[];
}

export type Status = 'met' | 'met-exception' | 'gap' | 'not-run';
export interface CriterionStatus {
  id: string;
  claim: string;
  status: Status;
  checks: CheckResult[];
  notes: string[];
  warnings: string[];
}
export interface Report {
  ranAt: string;
  commit: string;
  machine: { os: string; cpus: number; node: string };
  criteria: CriterionStatus[];
  gaps: number;
}

const LABEL: Record<Status, string> = { met: 'met', 'met-exception': 'met with a stated exception', gap: 'gap', 'not-run': 'not run' };
const MARK: Record<Status, string> = { met: '✓', 'met-exception': '~', gap: '✗', 'not-run': '-' };

/** One criterion's status (data-model rules). `siteChangedAt`: the last change to the site's pages. */
export function statusOf(c: Criterion, results: readonly CheckResult[], records: Records, siteChangedAt: string | null): CriterionStatus {
  const notes: string[] = [];
  const warnings: string[] = [];
  // Left out by --only or --no-browser: nothing about it was checked this time.
  if (results.length > 0 && results.every((r) => r.outcome === 'not run'))
    return { id: c.id, claim: c.claim, status: 'not-run', checks: [...results], notes, warnings };
  let gap = false;
  for (const r of results) {
    if (r.outcome === 'failed') {
      gap = true;
      notes.push(`failed: ${r.detail ?? r.check}`);
    } else if (r.outcome === 'unavailable') notes.push(r.detail ?? `${r.check}: not available here`);
  }
  const unavailable = results.some((r) => r.outcome === 'unavailable');
  const exception = records.exceptions.find((e) => e.criterion === c.id);
  const accepted = Boolean(exception?.acceptedBy && exception.acceptedOn);
  if (exception && !accepted) {
    gap = true;
    notes.push('exception not yet accepted by the owner (docs/acceptance/records.json)');
  }
  if (unavailable && !exception) {
    gap = true;
    notes.push('no recorded exception for the unavailable check');
  }

  if (c.method.includes('manual')) {
    const latest = records.manual.filter((m) => m.criterion === c.id).sort((a, b) => b.date.localeCompare(a.date))[0];
    if (!latest) {
      gap = true;
      notes.push('no manual check recorded (docs/acceptance/records.json)');
    } else if (latest.result !== 'pass') {
      gap = true;
      notes.push(`the manual check on ${latest.date} failed`);
    } else if (siteChangedAt && latest.date < siteChangedAt.slice(0, 10))
      warnings.push(`the manual pass (${latest.date}) is older than the last change to the site's pages (${siteChangedAt.slice(0, 10)})`);
  }

  const ran = results.filter((r) => r.outcome !== 'not run');
  let status: Status;
  if (gap) status = 'gap';
  else if (results.length > 0 && ran.length === 0 && !c.method.includes('manual')) status = 'not-run';
  else if (exception && accepted) status = 'met-exception';
  else status = 'met';
  if (status === 'met-exception') notes.push(`exception accepted by ${exception!.acceptedBy} on ${exception!.acceptedOn}`);
  return { id: c.id, claim: c.claim, status, checks: [...results], notes, warnings };
}

export function buildReport(
  criteria: readonly Criterion[],
  results: ReadonlyMap<string, CheckResult[]>,
  records: Records,
  meta: { siteChangedAt: string | null; commit: string; ranAt: string; machine: Report['machine'] },
): Report {
  const statuses = criteria.map((c) => statusOf(c, results.get(c.id) ?? [], records, meta.siteChangedAt));
  return { ranAt: meta.ranAt, commit: meta.commit, machine: meta.machine, criteria: statuses, gaps: statuses.filter((s) => s.status === 'gap').length };
}

export const exitCode = (r: Pick<Report, 'gaps'>) => (r.gaps > 0 ? 1 : 0);

export function renderTable(r: Report): string {
  const width = Math.max(...r.criteria.map((c) => c.claim.length));
  const lines = [`Acceptance (WORKED_ALL_SPEC §13) at ${r.commit}, ${r.ranAt.slice(0, 10)}`, ''];
  for (const c of r.criteria) {
    lines.push(`  ${MARK[c.status]} ${c.id}  ${c.claim.padEnd(width)}  ${LABEL[c.status]}`);
    for (const n of c.notes) lines.push(`           ${n}`);
    for (const w of c.warnings) lines.push(`           ! ${w}`);
  }
  lines.push('', `${r.gaps ? `${r.gaps} gap${r.gaps === 1 ? '' : 's'}.` : 'No gaps.'} Details: test-results/acceptance/status.md`);
  return lines.join('\n');
}

export function renderMarkdown(r: Report): string {
  const cell = (s: string) => s.replace(/\|/g, '\\|');
  return [
    '# Acceptance status (WORKED_ALL_SPEC §13)',
    '',
    `Run ${r.ranAt} at ${r.commit} on ${r.machine.os}, ${r.machine.cpus} CPUs, Node ${r.machine.node}.`,
    '',
    '| Criterion | Claim | Status | Checks | Notes |',
    '|---|---|---|---|---|',
    ...r.criteria.map(
      (c) =>
        `| ${c.id} | ${cell(c.claim)} | ${LABEL[c.status]} | ${c.checks.map((k) => `${cell(k.check)}: ${k.outcome} (${(k.ms / 1000).toFixed(1)} s)`).join('<br>')} | ${[...c.notes, ...c.warnings.map((w) => `! ${w}`)].map(cell).join('<br>')} |`,
    ),
    '',
    `${r.gaps} gap(s).`,
    '',
  ].join('\n');
}
