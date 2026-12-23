/**
 * Organiser requests (024 FR-006–FR-009; research R6, R10, R11). Every organiser request re-reads
 * the role, so a removal takes effect on the next request. Anyone else gets the same 404 as an
 * unknown address: nothing about organiser pages is revealed. Writes also pass the site's
 * same-origin check, a rate limit, the daily write allowance, a reason and, for the weighty ones,
 * a typed confirmation.
 */
import { consumeLimit } from '@sdarc/radio-kit/auth';
import { assertSameOrigin, readJson, requireObject, type RequestContext } from '@sdarc/radio-kit/http';
import type { WorkerEnv } from '../env.js';
import { codes } from '../http/errors.js';
import { MAX_BODY_BYTES } from '../http/limits.js';
import { auth, LIMITS } from '../identity.js';
import { scoringMayRun } from '../scoring/usage.js';
import { isOrganiser, organiserActor } from './role.js';

export interface Organiser {
  playerId: number;
  callsign: string;
  actor: { name: string; prefixed: string };
}

const notFound = () => codes.fail('NOT_FOUND', 'Not found.');

/** The signed-in organiser, or 404 for anyone else (signed out included). */
export async function requireOrganiser(c: RequestContext<WorkerEnv>): Promise<Organiser> {
  let p: { playerId: number; callsign: string };
  try {
    p = await auth.requireSession(c);
  } catch {
    throw notFound();
  }
  if (!(await isOrganiser(c.env.DB, p.playerId))) throw notFound();
  return { playerId: p.playerId, callsign: p.callsign, actor: organiserActor(p.callsign) };
}

export const REASON_MAX = 300;

export function reasonOf(body: Record<string, unknown>): string {
  const r = typeof body.reason === 'string' ? body.reason.trim() : '';
  if (!r || r.length > REASON_MAX)
    throw codes.fail('VALIDATION_FAILED', `Give a reason (up to ${REASON_MAX} characters); it goes in the audit trail.`, { field: 'reason' });
  return r;
}

/** The typed confirmation must name the target (a contest id or a callsign; case-insensitive). */
export function confirmOf(body: Record<string, unknown>, target: string): void {
  const typed = typeof body.confirm === 'string' ? body.confirm.trim() : '';
  if (typed.toUpperCase() !== target.toUpperCase()) throw codes.fail('VALIDATION_FAILED', `Type ${target} to confirm.`, { field: 'confirm' });
}

/**
 * An organiser write: origin, organiser, body, rate limit and daily allowance. Returns the
 * organiser and the JSON body; `reason` and `confirm` are checked by the caller with the helpers above.
 */
export async function organiserWrite(
  c: RequestContext<WorkerEnv>,
  opts: { maxBytes?: number; body?: boolean } = {},
): Promise<{ o: Organiser; body: Record<string, unknown> }> {
  assertSameOrigin(c);
  const o = await requireOrganiser(c);
  const body = opts.body === false ? {} : requireObject(await readJson(c.request, opts.maxBytes ?? MAX_BODY_BYTES));
  await consumeLimit(c.env.DB, LIMITS.organiserWrite, String(o.playerId), c.now);
  if (!(await scoringMayRun(c.env.DB, c.now)).ok)
    throw codes.fail('QUOTA_EXCEEDED', "The club's free Cloudflare allowance for today has been used up. Please try again after 00:00 UTC.");
  return { o, body };
}
