/**
 * 013 (US2; FR-004; data-model "Rehearsal step / report"): records each rehearsal step's outcome and
 * time, and writes test-results/rehearsal/report.{json,md}. After a failure, the remaining steps are
 * "not run". `REHEARSAL_BREAK=<n>` makes step n's final expectation wrong on purpose, so the failure
 * report itself can be checked.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const STEPS = [
  'A fresh local installation',
  'Members and invited lists',
  'WAE 2027 registered and published',
  'The contest opens on 1 January',
  'Entrants register, enter and upload',
  'Leaderboards and entrant pages',
  'A country-file update re-scores',
  'Uploads close on 5 December',
  "Judging: a judges' adjustment and the award preview",
  'Final results',
  'Certificates for the winners',
  'Rebuild and backup restore are identical',
  "Year on the Air: a member's story and the club card",
  "The organisers' Activity figures equal the database",
] as const;

export const DEVIATIONS = [
  'Step 1 is the local install (the e2e server: migrations and a club name), not `npm run setup`: setup targets a Cloudflare account, and 009 proves it against the fake account.',
  "The backup is made without a passphrase, the local default; 008's tests prove encryption.",
  'Time moves by the test clock (`WA_TEST_NOW` for the tools, `X-WA-Test-Now` for the site), never by waiting.',
];

export interface StepRecord {
  n: number;
  name: string;
  outcome: 'passed' | 'failed' | 'not run';
  ms: number;
  expected?: string;
  actual?: string;
}

const records: StepRecord[] = [];
const startedAt = new Date();
const BREAK = Number(process.env.REHEARSAL_BREAK ?? 0);

/** Step n's expected value, deliberately wrong when REHEARSAL_BREAK=n. */
export function expected<T>(n: number, value: T): T {
  if (BREAK !== n) return value;
  if (typeof value === 'number') return (value + 1000) as T;
  if (typeof value === 'string') return `${value} (broken on purpose)` as T;
  return { ...(value as object), brokenOnPurpose: true } as T;
}

const text = (v: unknown) => (typeof v === 'string' ? v : JSON.stringify(v));

export async function step(n: number, fn: () => Promise<void> | void): Promise<void> {
  const t0 = Date.now();
  try {
    await fn();
    records.push({ n, name: STEPS[n - 1]!, outcome: 'passed', ms: Date.now() - t0 });
  } catch (e) {
    const m = (e as { matcherResult?: { expected?: unknown; actual?: unknown } }).matcherResult;
    // eslint-disable-next-line no-control-regex
    const message = (e instanceof Error ? e.message : String(e)).replace(/\u001b\[[0-9;]*m/g, '');
    const locator = /^Locator: (.*)$/m.exec(message)?.[1];
    records.push({
      n,
      name: STEPS[n - 1]!,
      outcome: 'failed',
      ms: Date.now() - t0,
      expected: m && m.expected !== undefined ? `${text(m.expected)}${locator ? `: ${locator}` : ''}` : '(see the error)',
      actual: m && m.actual !== undefined ? text(m.actual) : message.split('\n').filter(Boolean).slice(0, 6).join(' / ').slice(0, 2000),
    });
    throw e;
  }
}

export function writeReport(dir = join('test-results', 'rehearsal')): { failed: number; path: string } {
  for (let n = 1; n <= STEPS.length; n++) if (!records.some((r) => r.n === n)) records.push({ n, name: STEPS[n - 1]!, outcome: 'not run', ms: 0 });
  records.sort((a, b) => a.n - b.n);
  const finishedAt = new Date();
  const report = {
    startedAt: startedAt.toISOString(),
    finishedAt: finishedAt.toISOString(),
    totalMs: finishedAt.getTime() - startedAt.getTime(),
    deviations: DEVIATIONS,
    steps: records,
  };
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);
  const cell = (s: string) => s.replace(/\|/g, '\\|').replace(/\n/g, ' ');
  const md = [
    '# WAE 2027 season rehearsal',
    '',
    `Started ${report.startedAt}, finished ${report.finishedAt} (${(report.totalMs / 1000).toFixed(0)} s). Synthetic data only.`,
    '',
    '## Steps',
    '',
    '| # | Step | Outcome | Time |',
    '|---|---|---|---|',
    ...records.map((r) => `| ${r.n} | ${r.name} | ${r.outcome} | ${r.outcome === 'not run' ? '' : `${(r.ms / 1000).toFixed(1)} s`} |`),
    '',
    ...records
      .filter((r) => r.outcome === 'failed')
      .flatMap((r) => [`## Step ${r.n} failed: ${r.name}`, '', `- **Expected:** ${cell(r.expected ?? '')}`, `- **Actual:** ${cell(r.actual ?? '')}`, '']),
    '## Differences from the real season',
    '',
    ...DEVIATIONS.map((d) => `- ${d}`),
    '',
  ].join('\n');
  writeFileSync(join(dir, 'report.md'), md);
  return { failed: records.filter((r) => r.outcome === 'failed').length, path: join(dir, 'report.md') };
}
