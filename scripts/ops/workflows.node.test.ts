/**
 * 009 T026, T028: the CI and Deploy workflows follow contracts/workflows.md, and each seeded
 * violation is caught (SC-004): an unpinned action, a write permission, pull_request_target, a
 * deploy reachable from a fork, Cloudflare secrets in CI, a missing check, and the private kit's
 * steps (FR-015).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { main as checkWorkflows } from './check-workflows.js';
import { REPO_ROOT } from './product.js';
import { jobsOf, runScript, stepsOf, workflowProblems, type Workflows } from './workflow-rules.js';

const real: Workflows = {
  ci: readFileSync(join(REPO_ROOT, '.github', 'workflows', 'ci.yml'), 'utf8'),
  deploy: readFileSync(join(REPO_ROOT, '.github', 'workflows', 'deploy.yml'), 'utf8'),
  watch: readFileSync(join(REPO_ROOT, '.github', 'workflows', 'watch.yml'), 'utf8'),
};
const seeded = (file: keyof Workflows, from: string | RegExp, to: string): Workflows => {
  const next = real[file].replace(from, to);
  if (next === real[file]) throw new Error(`seed didn't change ${file}: ${String(from)}`);
  return { ...real, [file]: next };
};

describe('the workflows in this repository', () => {
  it('follow every rule', () => {
    expect(workflowProblems(real)).toEqual([]);
  });

  it('npm run check:workflows passes', async () => {
    expect(
      await checkWorkflows(
        [],
        REPO_ROOT,
        () => undefined,
        () => undefined,
      ),
    ).toBe(0);
  });

  it('CI has validate and e2e; Deploy has preflight and deploy', () => {
    expect([...jobsOf(real.ci).keys()]).toEqual(['validate', 'e2e']);
    expect([...jobsOf(real.deploy).keys()]).toEqual(['preflight', 'deploy']);
    expect([...jobsOf(real.watch).keys()]).toEqual(['preflight', 'watch']);
  });

  it('in every job that runs npm ci, the kit steps come first (FR-015)', () => {
    for (const [file, text] of Object.entries(real))
      for (const [name, job] of jobsOf(text)) {
        const steps = stepsOf(job);
        const ci = steps.findIndex((s) => /- run: npm ci\s*$/m.test(s));
        if (ci < 0) continue;
        const guard = steps.findIndex((s) => s.includes('RADIO_KIT_TOKEN is not set: see docs/INSTALL.md#radio-kit-access'));
        expect(guard, `${file} ${name}`).toBeGreaterThanOrEqual(0);
        expect(guard, `${file} ${name}`).toBeLessThan(ci);
      }
    expect(real.ci.match(/secrets\.RADIO_KIT_TOKEN/g)?.length).toBe(4);
  });
});

describe('runScript', () => {
  it('finds the script after env: and stops at the next key', () => {
    const step = [
      '      - name: x',
      '        env:',
      '          A: b',
      '        run: |',
      '          echo one',
      '          echo two',
      '        if: always()',
    ].join('\n');
    expect(runScript(step)).toBe(['', '          echo one', '          echo two'].join('\n'));
    expect(runScript('      - run: npm ci')).toBe('npm ci');
  });
});

describe('seeded violations fail (SC-004)', () => {
  it.each([
    ['an unpinned action', 'ci' as const, /actions\/setup-node@[0-9a-f]{40}/, 'actions/setup-node@v7', /setup-node@v7 isn't pinned/],
    [
      'a pinned action without its version comment',
      'ci' as const,
      '@949feb2413d6458794dcd2491c4babbbce0c15c1 # v7.1.0',
      '@949feb2413d6458794dcd2491c4babbbce0c15c1',
      /needs its version in a comment/,
    ],
    ['a write permission', 'ci' as const, 'contents: read', 'contents: write', /grants a write permission/],
    ['pull_request_target', 'ci' as const, '  pull_request:\n', '  pull_request_target:\n', /pull_request_target/],
    [
      'Cloudflare secrets in CI',
      'ci' as const,
      '      - run: npm ci\n      - run: npm run lint',
      '      - run: npm ci\n        env:\n          T: ${{ secrets.CLOUDFLARE_API_TOKEN }}\n      - run: npm run lint',
      /reads secrets\.CLOUDFLARE_API_TOKEN/,
    ],
    ['a missing check', 'ci' as const, '      - run: npm run check:portability\n', '', /doesn't run npm run check:portability/],
    ['the rollback note on every push', 'ci' as const, "        if: github.event_name == 'pull_request'\n", '', /rollback note runs on pull requests only/],
    [
      'a deploy reachable from a fork',
      'deploy' as const,
      ' &&\n       github.event.workflow_run.head_repository.full_name == github.repository',
      '',
      /fork guard lacks github\.event\.workflow_run\.head_repository/,
    ],
    ['a deploy on push', 'deploy' as const, '  workflow_dispatch:\n', '  workflow_dispatch:\n  push:\n', /must not run on pull_request or push/],
    [
      'a failing "not configured" path',
      'deploy' as const,
      `echo "::notice::Deployment isn't configured; see docs/CI.md"`,
      `echo "::notice::Deployment isn't configured; see docs/CI.md"\n            exit 1`,
      /must not fail/,
    ],
    [
      'a deploy checkout that keeps credentials',
      'deploy' as const,
      /(ref: \$\{\{ github\.event\.workflow_run\.head_sha \|\| github\.sha \}\}\n\s+)persist-credentials: false/,
      '$1persist-credentials: true',
      /must not persist credentials/,
    ],
    [
      'a secret in a run: line',
      'ci' as const,
      '      - run: npm ci\n      - run: npm run lint',
      '      - run: npm ci\n      - run: echo ${{ secrets.RADIO_KIT_TOKEN }}\n      - run: npm run lint',
      /used directly in a run: script/,
    ],
    [
      'a secret in a run: script after env:',
      'deploy' as const,
      '            echo "configured=true" >> "$GITHUB_OUTPUT"',
      '            echo "${{ secrets.CLOUDFLARE_API_TOKEN }}"',
      /preflight: a secret is used directly in a run: script/,
    ],
    ['no kit guard', 'ci' as const, "HAS_KIT_TOKEN: ${{ secrets.RADIO_KIT_TOKEN != '' }}", 'HAS_KIT_TOKEN: "true"', /no radio-kit token guard before npm ci/],
    // Since the switch to the tagged kit (LAUNCH step 7).
    ['no kit access step', 'deploy' as const, 'name: radio-kit access', 'name: kit', /no radio-kit access step between the guard and npm ci/],
    [
      'a kit access step without the secret in env',
      'deploy' as const,
      'RADIO_KIT_TOKEN: ${{ secrets.RADIO_KIT_TOKEN }}',
      'RADIO_KIT_TOKEN: ${{ github.token }}',
      /must take secrets\.RADIO_KIT_TOKEN through env/,
    ],
    [
      'a kit checkout left beside the tagged kit',
      'ci' as const,
      '      - run: npm ci\n      - run: npm run lint',
      '      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1\n        with:\n          repository: m1dst/radio-kit\n          persist-credentials: false\n      - run: npm ci\n      - run: npm run lint',
      /there must be no radio-kit checkout/,
    ],
  ])('%s', (_name, file, from, to, problem) => {
    expect(workflowProblems(seeded(file, from, to)).join('\n')).toMatch(problem);
  });

  // 015 (contracts/workflow.md): the season watch may write issues and re-enable itself, and nothing else.
  it.each([
    [
      'issues: write at the top level',
      'permissions:\n  contents: read\n',
      'permissions:\n  contents: read\n  issues: write\n',
      /watch\.yml: grants a write permission/,
    ],
    [
      'issues: write in preflight',
      '    timeout-minutes: 5\n',
      '    timeout-minutes: 5\n    permissions:\n      issues: write\n',
      /watch\.yml: grants a write permission/,
    ],
    [
      'contents: write in the watch job',
      '      issues: write\n',
      '      issues: write\n      contents: write\n',
      /watch\.yml.*(grants a write permission|must grant exactly)/,
    ],
    [
      'a pull_request trigger',
      '  workflow_dispatch:\n',
      '  workflow_dispatch:\n  pull_request:\n',
      /watch\.yml: must run only on schedule and workflow_dispatch/,
    ],
    ['a push trigger', '  workflow_dispatch:\n', '  workflow_dispatch:\n  push:\n', /watch\.yml: must run only on schedule and workflow_dispatch/],
    ['no daily schedule', "    - cron: '0 6 * * *'", "    - cron: '0 9 * * *'", /watch\.yml: needs the daily schedule/],
    ['no WA_WATCH switch', '          WATCH: ${{ vars.WA_WATCH }}\n', '', /watch\.yml preflight: must read vars\.WA_WATCH/],
    [
      'no default-branch guard',
      "    if: github.ref == format('refs/heads/{0}', github.event.repository.default_branch)\n",
      '',
      /watch\.yml preflight: must run on the default branch only/,
    ],
    [
      'a secret in a run: line',
      'run: npm run watch -- --ci $WATCH_ARGS',
      'run: npm run watch -- --ci ${{ secrets.CLOUDFLARE_API_TOKEN }}',
      /watch\.yml watch: a secret is used directly in a run: script/,
    ],
    ['not running the watch', 'run: npm run watch -- --ci $WATCH_ARGS', 'run: echo hi', /watch\.yml watch: doesn't run npm run watch -- --ci/],
    [
      'a checkout that keeps credentials',
      /(v7\.0\.1\n\s+with:\n\s+)persist-credentials: false/,
      '$1persist-credentials: true',
      /watch\.yml watch: the checkout must not persist credentials/,
    ],
  ])('watch.yml: %s', (_name, from, to, problem) => {
    expect(workflowProblems(seeded('watch', from, to)).join('\n')).toMatch(problem);
  });

  it('015: a write permission in ci.yml still fails', () => {
    expect(workflowProblems(seeded('ci', 'contents: read', 'contents: read\n  issues: write')).join('\n')).toMatch(/ci\.yml: grants a write permission/);
  });

  it('013: the e2e job runs the season rehearsal after the e2e suite', () => {
    expect(workflowProblems(seeded('ci', '      - run: npm run rehearse\n', '')).join('\n')).toMatch(/doesn't run npm run rehearse/);
  });

  it('check:kit-link runs in validate', () => {
    expect(workflowProblems(seeded('ci', /\s+- name: radio-kit link[^\n]*\n\s+run: npm run check:kit-link[^\n]*\n\s+env:\n[^\n]+\n/, '\n')).join('\n')).toMatch(
      /doesn't run npm run check:kit-link/,
    );
  });

  it('018: check:no-duplicates runs in validate', () => {
    expect(workflowProblems(seeded('ci', /\s+- name: radio-kit copies[^\n]*\n\s+run: npm run check:no-duplicates\n/, '\n')).join('\n')).toMatch(
      /doesn't run npm run check:no-duplicates/,
    );
  });

  it('018: check:kit-pin runs in validate', () => {
    expect(workflowProblems(seeded('ci', /\s+- name: radio-kit pin[^\n]*\n\s+run: npm run check:kit-pin -- --strict\n/, '\n')).join('\n')).toMatch(
      /doesn't run npm run check:kit-pin/,
    );
  });
});
