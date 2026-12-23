/** ADR-0041: the scoring runner's name and stub, apart from the class so callers need not load `cloudflare:workers`. */
import type { WorkerEnv } from '../env.js';
import type { ScoringRunner } from './runner.js';

export const RUNNER_NAME = 'scoring';

/** The runner's stub, when the installation has one (ADR-0041); null otherwise (an older config). */
export function scoringRunner(env: WorkerEnv): DurableObjectStub<ScoringRunner> | null {
  const ns = env.SCORING_RUNNER;
  return ns ? ns.get(ns.idFromName(RUNNER_NAME)) : null;
}
