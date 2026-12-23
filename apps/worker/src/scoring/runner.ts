/**
 * ADR-0041: the scoring runner. One SQLite-backed Durable Object (named `scoring`) drains the scoring
 * queue with alarms, step after step, instead of one step per 5-minute cron run. D1 stays the only
 * store: the object keeps only its alarm and a little state of its own (when it last stepped, when it
 * was woken, its invocations today). The cron kicks it while scoring is due and steps itself only
 * when the kick fails or the object looks stuck, so a broken object makes scoring slower, never lost.
 *
 * Spec 039 release A deploys the class with nothing calling it, so the cron scores as before: a
 * Worker can't be rolled back past the deploy that creates a class, and release B (the kicks) must
 * be able to roll back to this one.
 */
import { DurableObject } from 'cloudflare:workers';
import type { WorkerEnv } from '../env.js';
import { createD1RefStore } from '../refdata/d1-store.js';
import { scoringStep } from './scheduled.js';

export const RUNNER_NAME = 'scoring';
/** D1 queries one alarm may make: the documented Free limit is 50 per invocation (FREE_TIER_BUDGET.md). */
export const RUNNER_QUERY_BUDGET = 40;
/** The most queries one scoring step makes (the final step of a request, cold: 29, runner bench 2026-12-23). */
export const RUNNER_STEP_QUERIES = 30;
/** Contacts one runner step maps; the cron's steps map 500–1,000. Sized by the runner bench. */
export const RUNNER_CONTACTS_PER_STEP = 15_000;
/** Mapping budget per step where the clock moves during work (Node, local workerd); in production the count bounds it. */
export const RUNNER_STEP_CPU_MS = 400;
/** ADR-0041 decision 8: invocations a UTC day (20% of the Free plan's 100,000 Durable Object requests). */
export const RUNNER_DAILY_INVOCATIONS = 20_000;
/** The pause between alarms while work remains. */
export const RUNNER_NEXT_MS = 1_000;
/** After an error, the next try. */
export const RUNNER_RETRY_MS = 60_000;
/** ADR-0041 decision 6: woken this long ago with no step since, the cron steps itself. */
export const RUNNER_STUCK_SECONDS = 15 * 60;

export interface RunnerState {
  /** Unix seconds (on the clock the cron passed in) of the last alarm that stepped. */
  lastStepAt: number | null;
  /** When a kick found the object idle, until the queue next empties. */
  kickedAt: number | null;
  /** The cron's clock minus the platform's, in seconds: 0 in production, set by tests' fixed clocks. */
  offset: number;
  /** UTC day (days since the epoch, platform clock) and invocations on it. */
  day: number;
  invocations: number;
}

export interface DrainResult {
  outcome: string;
  steps: number;
  mapped: number;
  /** D1 queries the whole alarm made, and each step's. */
  queries: number;
  stepQueries: number[];
  /** Each step's outcome and contacts mapped. */
  stepOutcomes: string[];
  stepMapped: number[];
  again: boolean;
}

export interface KickResult {
  /** True: the object is stepping, or will at its alarm; the cron leaves scoring to it. */
  running: boolean;
  /** True: woken a while ago with no step since. */
  stuck: boolean;
  state: RunnerState;
}

const STATE_KEY = 'state';
const today = () => Math.floor(Date.now() / 86_400_000);

/** Counts the D1 queries made through it (a batch is one, as for the per-invocation limit). */
export function countingD1(db: D1Database): { db: D1Database; queries: () => number } {
  let n = 0;
  const wrapStmt = (s: D1PreparedStatement): D1PreparedStatement =>
    new Proxy(s, {
      get(target, prop) {
        const v = Reflect.get(target, prop, target) as unknown;
        if (prop === 'bind') return (...args: unknown[]) => wrapStmt((v as (...a: unknown[]) => D1PreparedStatement).apply(target, args));
        if (prop === 'first' || prop === 'all' || prop === 'run' || prop === 'raw')
          return (...args: unknown[]) => {
            n++;
            return (v as (...a: unknown[]) => unknown).apply(target, args);
          };
        return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(target) : v;
      },
    });
  const counted = new Proxy(db, {
    get(target, prop) {
      const v = Reflect.get(target, prop, target) as unknown;
      if (prop === 'prepare') return (sql: string) => wrapStmt(target.prepare(sql));
      if (prop === 'batch')
        return (stmts: D1PreparedStatement[]) => {
          n++;
          return target.batch(stmts);
        };
      if (prop === 'exec')
        return (sql: string) => {
          n++;
          return target.exec(sql);
        };
      return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(target) : v;
    },
  });
  return { db: counted, queries: () => n };
}

export class ScoringRunner extends DurableObject<WorkerEnv> {
  private async load(): Promise<RunnerState> {
    return (await this.ctx.storage.get<RunnerState>(STATE_KEY)) ?? { lastStepAt: null, kickedAt: null, offset: 0, day: today(), invocations: 0 };
  }

  private save(s: RunnerState): Promise<void> {
    return this.ctx.storage.put(STATE_KEY, s);
  }

  /** From the cron, while scoring is due: sets an alarm now if none is set. `now` is the cron's clock. */
  async kick(now: number): Promise<KickResult> {
    const s = await this.load();
    s.offset = now - Math.floor(Date.now() / 1000);
    const alarm = await this.ctx.storage.getAlarm();
    if (alarm === null) {
      if (s.kickedAt === null) s.kickedAt = now;
      await this.ctx.storage.setAlarm(Date.now());
    }
    await this.save(s);
    if (s.day === today() && s.invocations >= RUNNER_DAILY_INVOCATIONS) return { running: false, stuck: false, state: s };
    const stuck = s.kickedAt !== null && now - s.kickedAt > RUNNER_STUCK_SECONDS && (s.lastStepAt === null || s.lastStepAt < s.kickedAt);
    return { running: !stuck, stuck, state: s };
  }

  override async alarm(): Promise<void> {
    // One at a time with kicks: an alarm waits on D1, and a kick arriving then would race its state.
    await this.ctx.blockConcurrencyWhile(() => this.drain(this.env.DB));
  }

  /** One alarm's work against `db` (the bench passes a counting wrapper). */
  async drain(db: D1Database): Promise<DrainResult> {
    const s = await this.load();
    if (s.day !== today()) {
      s.day = today();
      s.invocations = 0;
    }
    s.invocations++;
    if (s.invocations > RUNNER_DAILY_INVOCATIONS) {
      // Decision 8: the day's share is used; the cron carries on until 00:00 UTC.
      await this.save(s);
      console.log(JSON.stringify({ event: 'scoring_runner', outcome: 'daily-limit', invocations: s.invocations }));
      return { outcome: 'daily-limit', steps: 0, mapped: 0, queries: 0, stepQueries: [], stepOutcomes: [], stepMapped: [], again: false };
    }
    const now = Math.floor(Date.now() / 1000) + s.offset;
    const counted = countingD1(db);
    const store = createD1RefStore(counted.db);
    let steps = 0;
    let mapped = 0;
    let again: boolean;
    let outcome: string;
    let next = RUNNER_NEXT_MS;
    const stepQueries: number[] = [];
    const stepOutcomes: string[] = [];
    const stepMapped: number[] = [];
    try {
      for (;;) {
        const r = await scoringStep(counted.db, store, now, { maxContacts: RUNNER_CONTACTS_PER_STEP, cpuMs: RUNNER_STEP_CPU_MS });
        steps++;
        stepQueries.push(counted.queries() - stepQueries.reduce((a, b) => a + b, 0));
        mapped += r.counts.contactsMapped ?? 0;
        stepOutcomes.push(r.outcome);
        stepMapped.push(r.counts.contactsMapped ?? 0);
        outcome = r.outcome;
        // Paused: the day's rows-written guard (005 research R9) stops scoring until 00:00 UTC.
        again = !!r.again && r.outcome !== 'paused';
        if (!again || counted.queries() + RUNNER_STEP_QUERIES > RUNNER_QUERY_BUDGET) break;
      }
      s.lastStepAt = now;
      if (!again) s.kickedAt = null;
    } catch (e) {
      outcome = 'error';
      again = true;
      next = RUNNER_RETRY_MS;
      console.log(JSON.stringify({ event: 'scoring_runner_error', error: e instanceof Error ? e.message.slice(0, 200) : 'unknown' }));
    }
    await this.save(s);
    if (again) await this.ctx.storage.setAlarm(Date.now() + next);
    // Counts only (constitution VII).
    console.log(JSON.stringify({ event: 'scoring_runner', outcome, steps, mapped, queries: counted.queries(), again, invocations: s.invocations }));
    return { outcome, steps, mapped, queries: counted.queries(), stepQueries, stepOutcomes, stepMapped, again };
  }

  /** For `npm run doctor` and tests. */
  async status(): Promise<RunnerState & { alarm: number | null }> {
    return { ...(await this.load()), alarm: await this.ctx.storage.getAlarm() };
  }
}

/** The runner's stub, when the installation has one (ADR-0041); null otherwise (an older config). */
export function scoringRunner(env: WorkerEnv): DurableObjectStub<ScoringRunner> | null {
  const ns = env.SCORING_RUNNER;
  return ns ? ns.get(ns.idFromName(RUNNER_NAME)) : null;
}
