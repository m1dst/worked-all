/** 014 T018 (US2; FR-012; contracts/cli.md): `npm run acceptance` with a scripted runner (no Vitest or Playwright runs here). */
import { describe, expect, it } from 'vitest';
import { runAcceptance, type AcceptanceDeps, type CheckRunner } from '../acceptance.js';
import { CRITERIA } from './criteria.js';
import type { Records, Report } from './status.js';

function deps(over: { fail?: RegExp; privateOutcome?: 'passed' | 'unavailable' | 'failed'; records?: Records } = {}) {
  const ran: string[] = [];
  const out: string[] = [];
  const written: Record<string, string> = {};
  const runner: CheckRunner = async (check) => {
    const key =
      check.kind === 'vitest'
        ? `vitest ${check.project} ${check.files.join(' ')}`
        : check.kind === 'playwright'
          ? `playwright ${check.specs.join(' ')}`
          : 'private wae-2025';
    ran.push(key);
    if (check.kind === 'private') return { outcome: over.privateOutcome ?? 'unavailable', ms: 1, detail: 'not available here: test' };
    return { outcome: over.fail?.test(key) ? 'failed' : 'passed', ms: 5 };
  };
  const accepted: Records = {
    manual: [{ criterion: 'AC8', date: '2026-12-10', by: 'maintainer', tools: 'NVDA', result: 'pass', notes: '' }],
    exceptions: [{ criterion: 'AC2', reason: 'r', substitute: ['x'], followUp: 'f', acceptedBy: 'owner', acceptedOn: '2026-12-10' }],
  };
  const d: AcceptanceDeps = {
    criteria: CRITERIA,
    runner,
    records: over.records ?? accepted,
    siteChangedAt: '2026-12-05T00:00:00Z',
    commit: 'abc1234',
    now: () => new Date('2026-12-11T09:00:00Z'),
    machine: { os: 'test', cpus: 8, node: 'v22' },
    out: (l) => void out.push(l),
    write: (path, text) => void (written[path] = text),
  };
  return { d, ran, out, written };
}

describe('npm run acceptance', () => {
  it('runs every check once (shared checks are not repeated), prints nine lines, exit 0 with no gap', async () => {
    const { d, ran, out, written } = deps();
    expect(await runAcceptance([], d)).toBe(0);
    expect(new Set(ran).size).toBe(ran.length);
    expect(ran.filter((r) => r.includes('presets.test.ts'))).toHaveLength(1);
    const text = out.join('\n');
    for (const c of CRITERIA) expect(text).toMatch(new RegExp(`${c.id} {2}`));
    expect(text).toMatch(/~ AC2 .* met with a stated exception/);
    expect(text).toMatch(/No gaps\./);
    expect(Object.keys(written).sort()).toEqual(['test-results/acceptance/status.json', 'test-results/acceptance/status.md']);
    expect((JSON.parse(written['test-results/acceptance/status.json']!) as Report).gaps).toBe(0);
  });

  it('a failing check is a gap naming it, exit 1', async () => {
    const { d, out } = deps({ fail: /fresh-install/ });
    expect(await runAcceptance([], d)).toBe(1);
    expect(out.join('\n')).toMatch(/✗ AC9 .* gap\n\s+failed: vitest admin-node scripts\/acceptance\/fresh-install\.node\.test\.ts/);
  });

  it('AC2 unavailable without an accepted exception is a gap', async () => {
    const { d, out } = deps({
      records: {
        manual: [{ criterion: 'AC8', date: '2026-12-10', by: 'm', tools: 'NVDA', result: 'pass', notes: '' }],
        exceptions: [{ criterion: 'AC2', reason: 'r', substitute: ['x'], followUp: 'f', acceptedBy: null, acceptedOn: null }],
      },
    });
    expect(await runAcceptance([], d)).toBe(1);
    expect(out.join('\n')).toMatch(/✗ AC2 .* gap[\s\S]*not yet accepted by the owner/);
  });

  it('--only runs only those criteria; the rest are not run', async () => {
    const { d, ran, out } = deps();
    expect(await runAcceptance(['--only', 'AC1,AC9'], d)).toBe(0);
    expect(ran.every((r) => /presets\.test|historical|fresh-install/.test(r))).toBe(true);
    expect(out.join('\n')).toMatch(/- AC4 .* not run/);
  });

  it('--no-browser skips the Playwright checks', async () => {
    const { d, ran, out } = deps();
    await runAcceptance(['--no-browser'], d);
    expect(ran.some((r) => r.startsWith('playwright'))).toBe(false);
    expect(out.join('\n')).toMatch(/- AC5 .* not run/);
  });

  it('--json prints the report', async () => {
    const { d, out } = deps();
    await runAcceptance(['--json'], d);
    const r = JSON.parse(out.join('\n')) as Report;
    expect(r.criteria.map((c) => c.id)).toEqual(CRITERIA.map((c) => c.id));
  });

  it.each([[['--bogus']], [['--only', 'AC10']], [['extra']]])('usage errors exit 2: %j', async (argv) => {
    const { d, out } = deps();
    expect(await runAcceptance(argv, d)).toBe(2);
    expect(out[0]).toMatch(/^✗ usage: npm run acceptance/);
  });
});
