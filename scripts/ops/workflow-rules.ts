/**
 * Rules for the two GitHub workflows (009 contracts/workflows.md; FR-012, FR-013, FR-015;
 * SC-004), checked by `npm run check:workflows` and its test. The files are read as text, with a
 * small job splitter, so no YAML library is needed.
 */

export interface Workflows {
  ci: string;
  deploy: string;
  /** 015: the season watch (specs/015-season-watch/contracts/workflow.md). */
  watch: string;
}

/** 015: the one write grant allowed anywhere: the watch job's issues and its own re-enabling. */
const WATCH_PERMISSIONS = '    permissions:\n      contents: read\n      issues: write\n      actions: write\n';

/** Each job's text, by name (two-space keys under `jobs:`). */
export function jobsOf(text: string): Map<string, string> {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const start = lines.findIndex((l) => /^jobs:\s*$/.test(l));
  const jobs = new Map<string, string>();
  if (start < 0) return jobs;
  let name: string | null = null;
  let body: string[] = [];
  for (const l of lines.slice(start + 1)) {
    const m = /^ {2}([\w-]+):\s*$/.exec(l);
    if (m) {
      if (name) jobs.set(name, body.join('\n'));
      name = m[1]!;
      body = [];
    } else if (name) body.push(l);
  }
  if (name) jobs.set(name, body.join('\n'));
  return jobs;
}

/** The text before `jobs:` (triggers, permissions, concurrency). */
export const headerOf = (text: string) => text.replace(/\r\n?/g, '\n').split(/^jobs:\s*$/m)[0] ?? '';

/** A job's steps, each as text starting at its `- `. */
export function stepsOf(job: string): string[] {
  return job.split(/\n(?= {6}- )/).filter((s) => /^ {6}- /.test(s));
}

/** A step's `run:` script (wherever the key sits among the step's keys). */
export function runScript(step: string): string {
  const lines = step.split('\n');
  const i = lines.findIndex((l) => /^\s*(?:- )?run:/.test(l));
  if (i < 0) return '';
  const first = lines[i]!;
  const indent = first.search(/\S/) + (first.trimStart().startsWith('- ') ? 2 : 0);
  const out = [first.replace(/^\s*(?:- )?run:\s*\|?/, '')];
  for (const l of lines.slice(i + 1)) {
    if (l.trim() && l.search(/\S/) <= indent) break;
    out.push(l);
  }
  return out.join('\n');
}

const runsNpmCi = (job: string) => /^\s+- run: npm ci\s*$/m.test(job);

function commonProblems(file: string, text: string): string[] {
  const p: string[] = [];
  for (const m of text.matchAll(/^\s*(?:-\s+)?uses:\s*(\S+)(.*)$/gm)) {
    const [, ref, rest] = m;
    if (ref!.startsWith('./')) continue;
    if (!/@[0-9a-f]{40}$/.test(ref!)) p.push(`${file}: ${ref} isn't pinned to a full 40-character commit hash`);
    else if (!/#\s*v\d/.test(rest!)) p.push(`${file}: ${ref} needs its version in a comment (# vX.Y.Z)`);
  }
  if (!/^permissions:\s*\n\s+contents:\s*read\s*$/m.test(headerOf(text))) p.push(`${file}: top-level permissions must be exactly "contents: read"`);
  if (/:\s*write\b/.test(text)) p.push(`${file}: grants a write permission`);
  if (/pull_request_target/.test(text)) p.push(`${file}: uses pull_request_target (it runs fork code with secrets)`);
  // No secret appears in a run: line, and no job that runs npm ci asks for a kit token.
  for (const [name, job] of jobsOf(text)) {
    for (const step of stepsOf(job)) {
      if (/secrets\.\w+/.test(runScript(step))) p.push(`${file} ${name}: a secret is used directly in a run: script (pass it through env)`);
    }
    if (runsNpmCi(job)) p.push(...kitStepProblems(`${file} ${name}`, job));
  }
  return p;
}

export function kitStepProblems(where: string, job: string): string[] {
  const p: string[] = [];
  // radio-kit is public: npm ci installs the tagged kit with no token and no kit checkout.
  if (/RADIO_KIT_TOKEN|x-access-token/.test(job)) p.push(`${where}: radio-kit is public; no job needs a kit token`);
  if (stepsOf(job).some((s) => /repository: m1dst\/radio-kit/.test(s)))
    p.push(`${where}: the tagged kit is installed by npm ci; there must be no radio-kit checkout`);
  return p;
}

/** 015: the season watch's own rules, then the common ones with its single allowed grant taken out. */
function watchProblems(text: string): string[] {
  const p: string[] = [];
  const t = text.replace(/\r\n?/g, '\n');
  const jobs = jobsOf(t);
  const watch = jobs.get('watch') ?? '';
  const preflight = jobs.get('preflight') ?? '';
  // The grant is allowed only as the watch job's exact block; anywhere else it is a write.
  const granted = `${watch}\n`.includes(WATCH_PERMISSIONS);
  const rest = granted ? t.replace(WATCH_PERMISSIONS, '    permissions:\n      contents: read\n') : t;
  p.push(...commonProblems('watch.yml', rest));
  if (!granted) p.push('watch.yml watch: must grant exactly contents: read, issues: write and actions: write');

  const head = headerOf(t);
  const on = /^on:\s*\n((?: .*\n|\s*\n)*)/m.exec(head)?.[1] ?? '';
  const triggers = [...on.matchAll(/^ {2}([\w-]+):/gm)].map((m) => m[1]);
  if (triggers.some((x) => x !== 'schedule' && x !== 'workflow_dispatch') || !triggers.includes('schedule'))
    p.push('watch.yml: must run only on schedule and workflow_dispatch');
  if (!head.includes("- cron: '0 6 * * *'")) p.push("watch.yml: needs the daily schedule (cron '0 6 * * *')");
  if (!head.includes("- cron: '0 7 * * 1'")) p.push("watch.yml: needs the weekly schedule (cron '0 7 * * 1')");

  if (!preflight.includes("if: github.ref == format('refs/heads/{0}', github.event.repository.default_branch)"))
    p.push('watch.yml preflight: must run on the default branch only');
  if (!/WATCH: \$\{\{ vars\.WA_WATCH \}\}/.test(preflight) || !/"\$WATCH" = "off"/.test(preflight))
    p.push('watch.yml preflight: must read vars.WA_WATCH and stop when it is off');
  if (/exit 1/.test(preflight)) p.push('watch.yml preflight: must not fail when the watch is off or not configured');
  if (!/needs: preflight/.test(watch) || !/if: needs\.preflight\.outputs\.configured == 'true'/.test(watch))
    p.push('watch.yml watch: must need preflight and run only when configured');
  if (!/run: npm run watch -- --ci\b/.test(watch)) p.push("watch.yml watch: doesn't run npm run watch -- --ci");
  const first = stepsOf(watch)[0] ?? '';
  if (!/persist-credentials: false/.test(first)) p.push('watch.yml watch: the checkout must not persist credentials');
  if (/deploy\b.*--ci|wrangler deploy/.test(t)) p.push('watch.yml: must never deploy');
  return p;
}

export function workflowProblems(w: Workflows): string[] {
  const p = [...commonProblems('ci.yml', w.ci), ...commonProblems('deploy.yml', w.deploy), ...watchProblems(w.watch)];

  // CI.
  const ciHead = headerOf(w.ci);
  if (!/^on:\s*\n\s+pull_request:\s*\n\s+push:\s*\n\s+branches:\s*\[main\]/m.test(ciHead)) p.push('ci.yml: must run on pull_request and on push to main');
  const ciJobs = jobsOf(w.ci);
  const validate = ciJobs.get('validate') ?? '';
  for (const cmd of [
    'npm run lint',
    'npm run typecheck',
    'npm test',
    'npm run build',
    'npm run check:migrations',
    'npm run check:portability',
    'npm run check:kit-link',
    'npm run check:kit-pin',
    'npm run check:no-duplicates',
    'npm run check:workflows',
    'npm run check:rollback-note',
    'npm audit --audit-level=high',
  ])
    if (!validate.includes(cmd)) p.push(`ci.yml validate: doesn't run ${cmd}`);
  const rollback = stepsOf(validate).find((s) => s.includes('check:rollback-note'));
  if (rollback && !/if: github\.event_name == 'pull_request'/.test(rollback)) p.push('ci.yml validate: the rollback note runs on pull requests only');
  const e2e = ciJobs.get('e2e') ?? '';
  if (!e2e.includes('npm run test:e2e')) p.push("ci.yml e2e: doesn't run npm run test:e2e");
  // The suite is sharded: every shard of the matrix must be run, and no shard may stop the others.
  const shards = /^\s+shard:\s*\[([\d,\s]+)\]/m
    .exec(e2e)?.[1]
    ?.split(',')
    .map((x) => Number(x.trim()));
  const total = /npm run test:e2e -- --shard=\$\{\{ matrix\.shard \}\}\/(\d+)/.exec(e2e)?.[1];
  if ((shards || total) && (!shards || !total || shards.join() !== Array.from({ length: Number(total) }, (_, i) => i + 1).join()))
    p.push('ci.yml e2e: the shard matrix must list 1 to N for --shard=${{ matrix.shard }}/N');
  if ((shards || total) && !/fail-fast:\s*false/.test(e2e)) p.push('ci.yml e2e: a sharded suite needs fail-fast: false');
  // 013: the WAE season rehearsal, on its own local installation, in its own job.
  if (!(ciJobs.get('rehearse') ?? '').includes('npm run rehearse')) p.push("ci.yml rehearse: doesn't run npm run rehearse");
  for (const m of w.ci.matchAll(/secrets\.(\w+)/g)) p.push(`ci.yml: reads secrets.${m[1]} (CI reads no secrets)`);
  if (/deploy\b.*--ci|wrangler deploy/.test(w.ci)) p.push('ci.yml: must never deploy');

  // Deploy.
  const dHead = headerOf(w.deploy);
  if (!/workflow_run:\s*\n\s+workflows:\s*\[CI\]\s*\n\s+types:\s*\[completed\]\s*\n\s+branches:\s*\[main\]/.test(dHead))
    p.push('deploy.yml: must run on workflow_run of CI, completed, on main');
  if (/^\s+(?:pull_request|push):/m.test(dHead)) p.push('deploy.yml: must not run on pull_request or push');
  const dJobs = jobsOf(w.deploy);
  const preflight = dJobs.get('preflight') ?? '';
  for (const part of [
    "github.event_name == 'workflow_dispatch' && github.ref == 'refs/heads/main'",
    "github.event.workflow_run.conclusion == 'success'",
    "github.event.workflow_run.event == 'push'",
    'github.event.workflow_run.head_repository.full_name == github.repository',
  ])
    if (!preflight.includes(part)) p.push(`deploy.yml preflight: the fork guard lacks ${part}`);
  if (!/::notice::Deployment isn't configured; see docs\/CI\.md/.test(preflight))
    p.push('deploy.yml preflight: the "not configured" path must emit a notice and succeed');
  if (/exit 1/.test(preflight)) p.push('deploy.yml preflight: must not fail when deployment isn’t configured');
  const job = dJobs.get('deploy') ?? '';
  if (!/needs: preflight/.test(job) || !/if: needs\.preflight\.outputs\.configured == 'true'/.test(job))
    p.push('deploy.yml deploy: must need preflight and run only when configured');
  if (!job.includes('npm run deploy -- --ci')) p.push("deploy.yml deploy: doesn't run npm run deploy -- --ci");
  const first = stepsOf(job)[0] ?? '';
  if (!/persist-credentials: false/.test(first)) p.push('deploy.yml deploy: the checkout must not persist credentials');
  for (const [name, text] of dJobs)
    if (name !== 'preflight' && name !== 'deploy' && /secrets\.CLOUDFLARE_/.test(text)) p.push(`deploy.yml ${name}: reads Cloudflare secrets`);
  return p;
}
