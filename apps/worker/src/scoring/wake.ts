/**
 * 039 (FR-001, research R2; contracts/runner.md "wakeScoring"): a write that may queue re-scoring
 * wakes the scoring runner, so the change shows within a minute instead of at the next cron run.
 * `handleApi` calls this after the handler: the router has no middleware.
 */
import type { WorkerEnv } from '../env.js';
import { scoringRunner } from './runner-stub.js';

/**
 * Paths (after `/api/v1`) whose writes can queue re-scoring, matched by whole segments:
 * `/contests/:id/entry` is any contest's entry. `/imports` covers the batch upload too, whose
 * custom-value rebuilds queue jobs (scoring/store.ts).
 */
export const WAKE_PREFIXES = ['/organiser', '/me', '/contests/:id/entry', '/contacts', '/imports', '/scoring-jobs'] as const;

const WRITES = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/** Whether a response to `method path` (path after `/api/v1`) should wake the runner. */
export function wakesAfter(method: string, path: string, status: number): boolean {
  if (!WRITES.has(method.toUpperCase()) || status < 200 || status > 299) return false;
  for (const prefix of WAKE_PREFIXES) {
    if (prefix === '/contests/:id/entry') {
      const s = path.split('/');
      if (s[1] === 'contests' && s[2] && s[3] === 'entry') return true;
    } else if (path === prefix || path.startsWith(prefix + '/')) return true;
  }
  return false;
}

/**
 * Kicks the runner after the response, with the request's clock. Does nothing without a binding; it
 * reads no switch, so the request makes no query (a round reads it). Never throws, never delays.
 */
export function wakeScoring(env: WorkerEnv, ctx: ExecutionContext, now: number): void {
  const stub = scoringRunner(env);
  if (!stub) return;
  ctx.waitUntil(
    (async () => {
      try {
        await stub.kick(now);
      } catch {
        // Counts only: no message, callsign or path (constitution VII).
        console.log(JSON.stringify({ event: 'scoring_runner_wake_failed' }));
      }
    })(),
  );
}
