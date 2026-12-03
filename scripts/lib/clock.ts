/**
 * "Now" for the organiser tools (013 T006; research R2). `WA_TEST_NOW` (an ISO date and time) sets
 * it for tests and the season rehearsal, and only against a local database: a real installation
 * always runs on real time (constitution IV). Unset, it is the computer's clock, as before.
 */
export class TestClockRefused extends Error {}

export function cliNow(env: Record<string, string | undefined>, remote: boolean, real: () => number = Date.now): number {
  const at = env.WA_TEST_NOW?.trim();
  if (!at) return Math.floor(real() / 1000);
  if (remote) throw new TestClockRefused('WA_TEST_NOW is for local test databases only; unset it to use --env remote.');
  const ms = Date.parse(at);
  if (Number.isNaN(ms)) throw new TestClockRefused(`WA_TEST_NOW must be an ISO date and time (for example 2027-01-01T00:00:00Z), not "${at}".`);
  return Math.floor(ms / 1000);
}
