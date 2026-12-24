/**
 * The scheduled dispatcher, every 5 minutes (ADR-0013; it was hourly) (research R1, contracts/scheduled-jobs.md). Each invocation
 * freezes contests whose uploads have closed, then runs at most one heavy step: the first due of
 * country-stage, country-check, members-sync, invited-sync, prune. `job_state` records when each
 * is next due, its last outcome and an optional cursor, so work too large for one run resumes.
 */
import type { JobName, JobSummary } from '@worked-all/refdata';
import { createD1RefStore, type RefStore } from './d1-store.js';
import type { WorkerEnv } from '../env.js';
import { nextNewsletterRun } from '../newsletter/week.js';
import { emailAvailable } from '../organisers/email.js';

export const HOUR = 3_600;
export const DAY = 86_400;

export interface JobContext {
  store: RefStore;
  env: WorkerEnv;
  now: number;
  fetch: typeof fetch;
  cursor: string | null;
}

export interface JobResult {
  outcome: string;
  counts: Record<string, number>;
  /** Saved for the next run of this job. */
  cursor?: string | null;
  /** True: more work remains, so the job stays due (runs again next invocation). */
  again?: boolean;
}

export type HeavyJob = Exclude<JobName, 'freeze'>;
export type JobHandlers = Record<HeavyJob, (ctx: JobContext) => Promise<JobResult>>;

/** The next instant at `hourUtc`:00 UTC strictly after `now`. */
export function nextDailyAt(now: number, hourUtc: number): number {
  const day = Math.floor(now / DAY) * DAY;
  const today = day + hourUtc * HOUR;
  return today > now ? today : today + DAY;
}

const hasInvited = (env: WorkerEnv) => {
  try {
    return Object.keys(JSON.parse(env.INVITED_CSV_URLS ?? '{}') as object).length > 0;
  } catch {
    return false;
  }
};

/** Order matters: the first due job runs. `due` gets the job's state; `next` is the schedule after a run. */
const SCHEDULE: {
  job: HeavyJob;
  due: (c: { env: WorkerEnv; now: number; nextRunAt: number; staging: boolean; scoring: boolean; qrz: boolean }) => boolean;
  next: (now: number) => number;
}[] = [
  { job: 'country-stage', due: (c) => c.staging, next: (now) => now },
  { job: 'country-check', due: (c) => c.now >= c.nextRunAt, next: (now) => now + 6 * HOUR },
  { job: 'members-sync', due: (c) => !!c.env.MEMBERS_CSV_URL && c.now >= c.nextRunAt, next: (now) => nextDailyAt(now, 3) },
  { job: 'invited-sync', due: (c) => hasInvited(c.env) && c.now >= c.nextRunAt, next: (now) => nextDailyAt(now, 3) },
  { job: 'prune', due: (c) => c.now >= c.nextRunAt, next: (now) => now + 7 * DAY },
  // 006: weekly rank snapshots for movement arrows, Mondays 00:00 UTC (one contest per step).
  { job: 'snapshot', due: (c) => c.now >= c.nextRunAt, next: (now) => nextMondayUtc(now) },
  // 031: the weekly newsletter, Sunday 20:00 and Monday 07:00 UTC, only when email is set up (before
  // the digest, so a failed send is in that morning's digest).
  { job: 'newsletter', due: (c) => emailAvailable(c.env) && c.now >= c.nextRunAt, next: (now) => nextNewsletterRun(now) },
  // 024: the organiser digest, daily at 07:00 UTC, only when email is set up.
  { job: 'organiser-digest', due: (c) => emailAvailable(c.env) && c.now >= c.nextRunAt, next: (now) => nextDailyAt(now, 7) },
  // 005: after 003's due jobs; due while re-score requests or scoring jobs are pending.
  { job: 'scoring', due: (c) => c.scoring, next: (now) => now },
  // 032: after scoring, so re-scores from edits aren't starved; due while a kept QRZ key is due.
  { job: 'qrz', due: (c) => c.qrz, next: (now) => now + 5 * 60 },
];

/** The next Monday 00:00 UTC strictly after `now`. */
export function nextMondayUtc(now: number): number {
  const day = Math.floor(now / DAY);
  const weekday = (new Date(day * DAY * 1000).getUTCDay() + 6) % 7;
  return (day + (7 - weekday)) * DAY;
}

/** 015 (research R9): outcomes that count as a failed run; any other outcome resets the count. */
export const FAILED_OUTCOMES = ['error', 'failed', 'refused'] as const;
const failedOutcome = (outcome: string) => (FAILED_OUTCOMES as readonly string[]).includes(outcome);

/** 003's callsign pattern, shared with 015's personal-data scan (scripts/watch/render.ts). */
export const CALLSIGN_PATTERN = /\b[A-Z0-9]{1,4}\d[A-Z0-9]{0,7}[A-Z](?:\/[A-Z0-9]+)*\b/g;

/** Removes anything that could identify a person or a secret from an error message. */
export function scrub(message: string): string {
  return message
    .replace(/https?:\/\/\S+/g, '<url>')
    .replace(CALLSIGN_PATTERN, '<call>')
    .slice(0, 300);
}

/** 039: jobs that can queue re-scoring; after one, the cron wakes the runner at the end of its run. */
const KICK_AFTER: ReadonlySet<HeavyJob> = new Set(['country-stage', 'members-sync', 'invited-sync', 'qrz']);

/** Kicks the runner; a failure is logged with no detail (constitution VII) and leaves scoring to the cron. */
async function kickRunner(stub: { kick(now: number): Promise<{ running: boolean; stuck: boolean }> }, now: number): Promise<NonNullable<JobSummary['runner']>> {
  try {
    const k = await stub.kick(now);
    return k.running ? 'kicked' : k.stuck ? 'stuck' : 'daily-limit';
  } catch {
    console.log(JSON.stringify({ event: 'scoring_runner_kick_failed' }));
    return 'failed';
  }
}

/** The platform's fetch, safe to call as a method of any object. */
const platformFetch: typeof fetch = (input, init) => fetch(input, init);

export async function runRefdataJobs(env: WorkerEnv, now: number, deps: { fetch?: typeof fetch; jobs?: JobHandlers } = {}): Promise<JobSummary> {
  const started = performance.now();
  const store = createD1RefStore(env.DB);
  const jobs = deps.jobs ?? (await import('./registry.js')).JOBS;

  // 0. 015: the heartbeat, first, so a run that fails later still counts as having run.
  await store.heartbeatStmt(now).run();

  // 1. Freeze (always; cheap): contests whose uploads have closed keep the versions in force then.
  const frozen = await store.freezeStmt(now).run();
  const frozenCount = frozen.meta.changes ?? 0;

  // 1b. 007: time-based contest transitions (cheap; one query when nothing is due).
  await (await import('../lifecycle/transitions.js')).runLifecycle(env.DB, now);

  // 2. At most one heavy job.
  const states = await store.jobStates();
  const staging = (await store.getStaging()) !== null;
  const { scoringDueAndSwitch, scoringDue } = await import('../scoring/scheduled.js');
  // 040: the one-off re-score for lists counting aliases (one read once done), before scoring is checked.
  await (await import('../scoring/alias-lists-040.js')).queueAliasListRescore(env.DB, now);
  const due = await scoringDueAndSwitch(env.DB);
  let scoring = due.due;
  // ADR-0041, 039: with a runner, scoring is its work. The cron kicks it and scores itself only when
  // the kick fails, the runner is stuck or out of rounds, the switch is off or there is no binding,
  // so a broken runner makes scoring slower, never lost; and other due jobs get this run.
  const { scoringRunner } = await import('../scoring/runner.js');
  const stub = due.runner === 'on' ? scoringRunner(env) : null;
  let runner: JobSummary['runner'];
  if (scoring) {
    runner = stub ? await kickRunner(stub, now) : 'absent';
    if (runner === 'kicked') scoring = false;
  }
  const qrz = !scoring && (await (await import('../qrz/job.js')).qrzDue(env, now));
  const pick = SCHEDULE.find((s) => s.due({ env, now, nextRunAt: states.get(s.job)?.nextRunAt ?? 0, staging, scoring, qrz }));

  let summary: JobSummary;
  if (!pick) {
    summary = { event: 'refdata_jobs', job: 'none', outcome: 'idle', ms: 0, counts: { frozen: frozenCount } };
  } else {
    const state = states.get(pick.job);
    try {
      // Workers throw "Illegal invocation" when fetch runs with another `this`, and the country
      // check calls it as `opts.fetch(...)`: always hand jobs a plain function.
      const r = await jobs[pick.job]({ store, env, now, fetch: deps.fetch ?? platformFetch, cursor: state?.cursor ?? null });
      const cursor = r.cursor === undefined ? (state?.cursor ?? null) : r.cursor;
      await store.batch([
        store.jobStateStmt({
          job: pick.job,
          nextRunAt: r.again ? now : pick.next(now),
          lastRunAt: now,
          lastStatus: r.outcome,
          cursor,
          failed: failedOutcome(r.outcome),
        }),
      ]);
      summary = { event: 'refdata_jobs', job: pick.job, outcome: r.outcome, ms: 0, counts: { ...r.counts, frozen: frozenCount } };
    } catch (e) {
      const reason = scrub(e instanceof Error ? e.message : String(e));
      await store.batch([
        store.jobStateStmt({
          job: pick.job,
          nextRunAt: pick.next(now),
          lastRunAt: now,
          lastStatus: 'error',
          lastReason: reason,
          cursor: state?.cursor ?? null,
          failed: true,
        }),
      ]);
      summary = { event: 'refdata_jobs', job: pick.job, outcome: 'error', ms: 0, counts: { frozen: frozenCount } };
    }
  }
  if (runner) summary.runner = runner;
  // 039 T025: a job that queued re-scoring wakes the runner now, not at the next run.
  if (stub && !runner && pick && KICK_AFTER.has(pick.job) && (await scoringDue(env.DB))) await kickRunner(stub, now);
  if (frozenCount > 0) await store.batch([store.jobStateStmt({ job: 'freeze', nextRunAt: now, lastRunAt: now, lastStatus: 'ok' })]);
  summary.ms = Math.round(performance.now() - started);
  // Counts only: never callsigns, URLs or sheet contents (constitution VII).
  console.log(JSON.stringify(summary));
  return summary;
}
