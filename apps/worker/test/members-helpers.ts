/** Shared fixtures for the membership tests: sheets with personal columns that must never be kept. */
import { env } from 'cloudflare:test';
import { fakeFetch } from '@sdarc/radio-kit/testing';
import { createD1RefStore } from '../src/refdata/d1-store.js';
import { runRefdataJobs } from '../src/refdata/jobs.js';
import { JOBS } from '../src/refdata/registry.js';

export const store = () => createD1RefStore(env.DB);
export const SHEET_URL = 'https://sheets.example.test/members.csv?secret=abc123';

/** A membership sheet: name, callsign, email and phone for each row (names derived from the callsign). */
export function sheet(calls: string[], column = 'Callsign'): string {
  const rows = calls.map(
    (c, i) => `Person ${String.fromCharCode(65 + (i % 26))}${i} Surname,${c},person${i}@mail.example.test,07700 900${String(i).padStart(3, '0')}`,
  );
  return [`Name,${column},Email,Phone`, ...rows].join('\n') + '\n';
}

/** Runs the scheduled members sync at `now` against `body` (or a fault). */
export async function runSync(now: number, response: Parameters<typeof fakeFetch>[0][number], cfg: Record<string, unknown> = {}) {
  // Make members-sync the only due job.
  const s = store();
  await s.batch([
    s.jobStateStmt({ job: 'country-check', nextRunAt: now + 1e6, lastRunAt: now, lastStatus: 'ok' }),
    s.jobStateStmt({ job: 'prune', nextRunAt: now + 1e6, lastRunAt: now, lastStatus: 'ok' }),
    s.jobStateStmt({ job: 'members-sync', nextRunAt: 0, lastRunAt: 0, lastStatus: 'ok' }),
  ]);
  return runRefdataJobs({ ...env, MEMBERS_CSV_URL: SHEET_URL, ...cfg }, now, { fetch: fakeFetch([response]), jobs: JOBS });
}

export const csv = (body: string) => ({ status: 200, body, headers: { 'Content-Type': 'text/csv' } });
