/**
 * 009 T026, T028: the CI and Deploy workflows follow contracts/workflows.md, and each seeded
 * violation is caught (SC-004): an unpinned action, a write permission, pull_request_target, a
 * deploy reachable from a fork, Cloudflare secrets in CI, a missing check, and a kit token step
 * put back now that radio-kit is public.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { main as checkWorkflows } from './check-workflows.js';
import { REPO_ROOT } from './product.js';
import { jobsOf, runScript, workflowProblems, type Workflows } from './workflow-rules.js';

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

  it('CI has validate, e2e and rehearse; Deploy has preflight and deploy', () => {
    expect([...jobsOf(real.ci).keys()]).toEqual(['validate', 'e2e', 'rehearse']);
    expect([...jobsOf(real.deploy).keys()]).toEqual(['preflight', 'deploy']);
    expect([...jobsOf(real.watch).keys()]).toEqual(['preflight', 'watch']);
  });

  it('radio-kit is public: no workflow asks for a kit token, and CI reads no secrets', () => {
    for (const [file, text] of Object.entries(real)) expect(text, file).not.toMatch(/RADIO_KIT_TOKEN|x-access-token/);
    expect(real.ci).not.toMatch(/secrets\./);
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
      '      - run: npm ci\n      - run: echo ${{ secrets.EXAMPLE }}\n      - run: npm run lint',
      /used directly in a run: script/,
    ],
    [
      'a secret read by CI',
      'ci' as const,
      '      - run: npm ci\n      - run: npm run lint',
      '      - run: npm ci\n      - run: npm run lint\n        env:\n          X: ${{ secrets.EXAMPLE }}',
      /ci\.yml: reads secrets\.EXAMPLE \(CI reads no secrets\)/,
    ],
    [
      'a secret in a run: script after env:',
      'deploy' as const,
      '            echo "configured=true" >> "$GITHUB_OUTPUT"',
      '            echo "${{ secrets.CLOUDFLARE_API_TOKEN }}"',
      /preflight: a secret is used directly in a run: script/,
    ],
    // radio-kit is public: a kit token step put back is a mistake.
    [
      'a kit token step put back',
      'deploy' as const,
      '      - run: npm ci\n',
      '      - name: radio-kit access\n        env:\n          RADIO_KIT_TOKEN: ${{ secrets.RADIO_KIT_TOKEN }}\n        run: git config --global url."https://x-access-token:${RADIO_KIT_TOKEN}@github.com/m1dst/radio-kit".insteadOf "https://github.com/m1dst/radio-kit"\n      - run: npm ci\n',
      /deploy\.yml deploy: radio-kit is public; no job needs a kit token/,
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

  it('013: the rehearse job runs the season rehearsal', () => {
    expect(workflowProblems(seeded('ci', '      - run: npm run rehearse\n', '')).join('\n')).toMatch(/ci\.yml rehearse: doesn't run npm run rehearse/);
  });

  it('the e2e shard matrix covers every shard', () => {
    expect(workflowProblems(seeded('ci', 'shard: [1, 2, 3, 4]', 'shard: [1, 2, 3]')).join('\n')).toMatch(/the shard matrix must list 1 to N/);
    expect(workflowProblems(seeded('ci', '--shard=${{ matrix.shard }}/4', '--shard=${{ matrix.shard }}/5')).join('\n')).toMatch(
      /the shard matrix must list 1 to N/,
    );
  });

  it('one failing e2e shard does not cancel the others', () => {
    expect(workflowProblems(seeded('ci', 'fail-fast: false', 'fail-fast: true')).join('\n')).toMatch(/needs fail-fast: false/);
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
