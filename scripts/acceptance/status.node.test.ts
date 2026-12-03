/** 014 T004 (FR-012; data-model "Check result and status"): how check results and records become each criterion's status. */
import { describe, expect, it } from 'vitest';
import type { Criterion } from './criteria.js';
import { buildReport, exitCode, renderTable, statusOf, type CheckResult, type Records } from './status.js';

const crit = (over: Partial<Criterion> = {}): Criterion => ({
  id: 'AC1',
  claim: 'A claim',
  method: ['automated'],
  cites: [],
  checks: [{ kind: 'vitest', project: 'rules-engine', files: ['a.test.ts'] }],
  ...over,
});
const passed: CheckResult = { check: 'vitest rules-engine', outcome: 'passed', ms: 10 };
const failed: CheckResult = { check: 'vitest rules-engine', outcome: 'failed', ms: 10, detail: 'a.test.ts' };
const unavailable: CheckResult = { check: 'private wae-2025', outcome: 'unavailable', ms: 1, detail: 'not available here' };
const notRun: CheckResult = { check: 'playwright', outcome: 'not run', ms: 0 };
const none: Records = { manual: [], exceptions: [] };
const exception = (accepted: boolean): Records => ({
  manual: [],
  exceptions: [
    {
      criterion: 'AC2',
      reason: 'No data',
      substitute: ['x.test.ts'],
      followUp: 'Run it later',
      acceptedBy: accepted ? 'owner' : null,
      acceptedOn: accepted ? '2026-12-04' : null,
    },
  ],
});
const SITE = '2026-12-05T10:00:00Z';

describe('statusOf', () => {
  it('met: every check passed', () => {
    expect(statusOf(crit(), [passed], none, SITE).status).toBe('met');
  });

  it('gap: any check failed, naming it', () => {
    const s = statusOf(crit(), [passed, failed], none, SITE);
    expect(s.status).toBe('gap');
    expect(s.notes.join('\n')).toContain('failed: a.test.ts');
  });

  it('unavailable without an accepted exception is a gap; with one, met with a stated exception', () => {
    const c = crit({ id: 'AC2', checks: [{ kind: 'private', runner: 'wae-2025' }] });
    expect(statusOf(c, [unavailable], none, SITE).status).toBe('gap');
    expect(statusOf(c, [unavailable], exception(false), SITE).status).toBe('gap');
    expect(statusOf(c, [unavailable], exception(false), SITE).notes.join('\n')).toMatch(/exception not yet accepted by the owner/);
    const ok = statusOf(c, [unavailable], exception(true), SITE);
    expect(ok.status).toBe('met-exception');
    expect(ok.notes.join('\n')).toContain('not available here');
  });

  it('an accepted exception does not hide a failed check', () => {
    const c = crit({ id: 'AC2', checks: [{ kind: 'private', runner: 'wae-2025' }] });
    expect(statusOf(c, [failed], exception(true), SITE).status).toBe('gap');
  });

  it('a manual method needs a passing record; a failing or missing one is a gap', () => {
    const c = crit({ id: 'AC8', method: ['automated', 'manual'] });
    expect(statusOf(c, [passed], none, SITE).status).toBe('gap');
    expect(statusOf(c, [passed], none, SITE).notes.join('\n')).toMatch(/no manual check recorded/);
    const rec = (result: 'pass' | 'fail', date = '2026-12-06'): Records => ({
      manual: [{ criterion: 'AC8', date, by: 'maintainer', tools: 'NVDA', result, notes: '' }],
      exceptions: [],
    });
    expect(statusOf(c, [passed], rec('fail'), SITE).status).toBe('gap');
    expect(statusOf(c, [passed], rec('pass'), SITE).status).toBe('met');
  });

  it('a manual record older than the last change to the site is stale: a warning, not a gap', () => {
    const c = crit({ id: 'AC8', method: ['automated', 'manual'] });
    const r: Records = { manual: [{ criterion: 'AC8', date: '2026-12-04', by: 'maintainer', tools: 'NVDA', result: 'pass', notes: '' }], exceptions: [] };
    const s = statusOf(c, [passed], r, SITE);
    expect(s.status).toBe('met');
    expect(s.warnings.join('\n')).toMatch(/the manual pass \(2026-12-04\) is older than the last change to the site's pages \(2026-12-05\)/);
    expect(statusOf(c, [passed], r, '2026-12-03T10:00:00Z').warnings).toEqual([]);
  });

  it('not-run when every check was excluded (--only, --no-browser), even with a pending exception or manual check', () => {
    expect(statusOf(crit(), [notRun], none, SITE).status).toBe('not-run');
    expect(statusOf(crit({ id: 'AC2' }), [notRun], exception(false), SITE).status).toBe('not-run');
    expect(statusOf(crit({ id: 'AC8', method: ['automated', 'manual'] }), [notRun], none, SITE).status).toBe('not-run');
  });

  it('the newest manual record counts', () => {
    const c = crit({ id: 'AC8', method: ['manual'], checks: [] });
    const r: Records = {
      manual: [
        { criterion: 'AC8', date: '2026-12-06', by: 'maintainer', tools: 'NVDA', result: 'pass', notes: '' },
        { criterion: 'AC8', date: '2026-12-01', by: 'maintainer', tools: 'NVDA', result: 'fail', notes: '' },
      ],
      exceptions: [],
    };
    expect(statusOf(c, [], r, SITE).status).toBe('met');
  });
});

describe('the report', () => {
  const report = buildReport(
    [crit(), crit({ id: 'AC9', claim: 'Fresh install' })],
    new Map([
      ['AC1', [passed]],
      ['AC9', [failed]],
    ]),
    none,
    { siteChangedAt: SITE, commit: 'abc1234', ranAt: '2026-12-06T09:00:00Z', machine: { os: 'test', cpus: 4, node: 'v22' } },
  );

  it('counts gaps and gives exit 1; none gives exit 0', () => {
    expect(report.gaps).toBe(1);
    expect(exitCode(report)).toBe(1);
    expect(exitCode({ ...report, gaps: 0 })).toBe(0);
  });

  it('renders one line per criterion with its status and notes', () => {
    const t = renderTable(report);
    expect(t).toMatch(/^Acceptance \(WORKED_ALL_SPEC §13\) at abc1234/);
    expect(t).toMatch(/✓ AC1 {2}A claim .* met/);
    expect(t).toMatch(/✗ AC9 {2}Fresh install .* gap\n\s+failed: a\.test\.ts/);
    expect(t).toMatch(/1 gap\. Details: test-results\/acceptance\/status\.md$/);
  });
});
