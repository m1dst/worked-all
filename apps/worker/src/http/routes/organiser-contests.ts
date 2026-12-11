/**
 * Contests from the organiser page (024 US2; FR-013–FR-017; contracts/http.md). The same services as
 * `admin contest draft|publish|amend` and `results advance|adjust|undo`. The browser shows the
 * rules page and its diff with the engine (research R4); the server validates every document again.
 * Finalising and corrections stay on the command line (constitution I): this only reports what
 * blocks finalising and the command to run.
 */
import { funSettings } from '../../results/fun.js';
import { jsonResponse, readJson, requireObject, type RequestContext, type Router } from '@sdarc/radio-kit/http';
import { validateContest } from '@worked-all/rules-engine';
import { AmendError, applyAmendment, diffRules, summaryOf, validateAmendment } from '../../contests/amend.js';
import { draftContest, publishContest } from '../../contests/register.js';
import { getContest } from '../../contests/store.js';
import type { WorkerEnv } from '../../env.js';
import { advance, dueTransitions, nextTransition, utcText } from '../../lifecycle/transitions.js';
import { confirmOf, organiserWrite, reasonOf, requireOrganiser } from '../../organisers/guard.js';
import { refuse } from '../../organisers/role.js';
import { createD1RefStore } from '../../refdata/d1-store.js';
import { effectText, listAdjustments, makeAdjustment, undoAdjustment, type AdjustKind } from '../../results/adjust.js';
import { finaliseBlockers } from '../../results/finalise.js';
import { otherCallsigns } from '../../results/public-reason.js';
import { codes } from '../errors.js';
import { ORGANISER_RULES_BYTES } from '../limits.js';
import { assertSameOrigin } from '@sdarc/radio-kit/http';

const noStore = { headers: { 'Cache-Control': 'no-store' } };
const ID = /^[a-z0-9][a-z0-9-]{0,63}$/;

async function loaded(db: D1Database, id: string) {
  const l = ID.test(id) ? await getContest(db, id) : null;
  if (!l) throw codes.fail('NOT_FOUND', `No contest ${id}.`);
  return l;
}

/** A rules document from the body: a JSON object, or JSON text pasted into a field. */
function rulesOf(body: Record<string, unknown>): unknown {
  const r = body.rules;
  if (typeof r === 'string') {
    try {
      return JSON.parse(r);
    } catch (e) {
      throw codes.fail('VALIDATION_FAILED', `The rules aren't valid JSON: ${e instanceof Error ? e.message : String(e)}`, { field: 'rules' });
    }
  }
  if (r === undefined) throw codes.fail('VALIDATION_FAILED', 'Paste or upload a rules file.', { field: 'rules' });
  return r;
}

async function one(c: RequestContext<WorkerEnv>): Promise<Response> {
  await requireOrganiser(c);
  const id = c.params.id ?? '';
  const l = await loaded(c.env.DB, id);
  const next = nextTransition(l.row);
  const due = dueTransitions(l.row, c.now);
  const judging = l.row.status === 'judging';
  return jsonResponse(
    {
      id: l.row.id,
      title: l.row.title,
      status: l.row.status,
      rules: l.contest,
      rulesHash: l.row.rules_hash,
      next: next ? { to: next.to, at: next.dueAt, text: utcText(next.dueAt) } : null,
      due: due.map((s) => ({ from: s.from, to: s.to })),
      adjustments: judging ? (await listAdjustments(c.env.DB, id)).map((a) => ({ ...a, effect: effectText(a, (b) => b) })) : [],
      finalise: judging ? { blockers: await finaliseBlockers(c.env.DB, id), command: `npm run results -- finalise ${id} --env remote --reason "…"` } : null,
      // 026 (US5): the fun-award settings, read-only here; a draft has none.
      funAwards: l.row.status === 'draft' ? null : await funSettings(c.env.DB, id),
    },
    noStore,
  );
}

/** Every error and warning, stored nowhere (FR-013). Same origin, like every POST; no rate limit or reason. */
async function check(c: RequestContext<WorkerEnv>): Promise<Response> {
  assertSameOrigin(c);
  await requireOrganiser(c);
  const body = requireObject(await readJson(c.request, ORGANISER_RULES_BYTES));
  const v = validateContest(rulesOf(body));
  return jsonResponse(
    v.ok ? { ok: true, errors: [], warnings: v.warnings, id: v.contest.id, title: v.contest.title } : { ok: false, errors: v.errors, warnings: v.warnings },
    noStore,
  );
}

async function draft(c: RequestContext<WorkerEnv>): Promise<Response> {
  const { o, body } = await organiserWrite(c, { maxBytes: ORGANISER_RULES_BYTES });
  const r = await draftContest(createD1RefStore(c.env.DB), { doc: rulesOf(body), actor: o.actor.prefixed, reason: reasonOf(body), now: c.now });
  return jsonResponse(r, { status: 201 });
}

async function publish(c: RequestContext<WorkerEnv>): Promise<Response> {
  const { o, body } = await organiserWrite(c);
  const id = c.params.id ?? '';
  confirmOf(body, id);
  const r = await publishContest(createD1RefStore(c.env.DB), { id, actor: o.actor.prefixed, reason: reasonOf(body), now: c.now });
  return jsonResponse(r);
}

async function amend(c: RequestContext<WorkerEnv>): Promise<Response> {
  const { o, body } = await organiserWrite(c, { maxBytes: ORGANISER_RULES_BYTES });
  const id = c.params.id ?? '';
  confirmOf(body, id);
  const reason = reasonOf(body);
  const l = await loaded(c.env.DB, id);
  if (typeof body.fromHash === 'string' && body.fromHash !== l.row.rules_hash)
    throw refuse('invalid', `Contest ${id}'s rules changed since you opened it; reload the page and amend again.`);
  const store = createD1RefStore(c.env.DB);
  const frozenAt = (await store.getPolicy(id))?.frozenAt ?? null;
  const v = await validateAmendment(l.row, rulesOf(body), c.now, frozenAt);
  if (!v.ok) throw refuse('invalid', v.reason!);
  const lines = diffRules(l.contest, v.contest!);
  try {
    const a = await applyAmendment(c.env.DB, store, {
      row: l.row,
      contest: v.contest!,
      fromHash: v.fromHash!,
      toHash: v.toHash!,
      lines,
      reason,
      actor: o.actor.prefixed,
      now: c.now,
    });
    return jsonResponse({ id, amendment: a.id, toHash: v.toHash, changes: lines, summary: summaryOf(lines), queued: a.queued });
  } catch (e) {
    if (e instanceof AmendError) throw refuse('invalid', e.message);
    throw e;
  }
}

/** `results advance`: the steps that are due now (the scheduled job normally makes them). */
async function advanceDue(c: RequestContext<WorkerEnv>): Promise<Response> {
  const { o, body } = await organiserWrite(c);
  const id = c.params.id ?? '';
  confirmOf(body, id);
  const reason = reasonOf(body);
  const { row } = await loaded(c.env.DB, id);
  const steps = dueTransitions(row, c.now);
  if (!steps.length) {
    const next = nextTransition(row);
    throw refuse('invalid', next ? `Nothing is due: ${row.id} becomes ${next.to} on ${utcText(next.dueAt)}.` : `Nothing is due: ${row.id} is ${row.status}.`);
  }
  await advance(c.env.DB, row, steps, o.actor.prefixed, reason, c.now);
  return jsonResponse({ id, steps: steps.map((s) => ({ from: s.from, to: s.to })) });
}

const KINDS: readonly AdjustKind[] = ['disallow', 'points', 'disqualify'];

async function adjust(c: RequestContext<WorkerEnv>): Promise<Response> {
  const { o, body } = await organiserWrite(c);
  const contestId = c.params.id ?? '';
  const str = (k: string) => (typeof body[k] === 'string' ? (body[k] as string).trim() : '');
  const kind = str('kind') as AdjustKind;
  const callsign = str('callsign').toUpperCase();
  if (!KINDS.includes(kind)) throw codes.fail('VALIDATION_FAILED', 'Choose disallow, points or disqualify.', { field: 'kind' });
  if (!callsign) throw codes.fail('VALIDATION_FAILED', 'Which callsign?', { field: 'callsign' });
  const publicReason = str('publicReason');
  if (!publicReason) throw codes.fail('VALIDATION_FAILED', 'An adjustment needs a public reason, shown to everyone.', { field: 'publicReason' });
  const others = otherCallsigns(publicReason, callsign);
  if (others.length && body.forcePublic !== true)
    throw refuse(
      'invalid',
      `The public reason names ${others.join(', ')}, which would show who ${callsign} worked. Put details of other stations in the private note.`,
    );
  const amount = Number(String(body.amount ?? '').replace('−', '-'));
  if (kind === 'points' && (!str('board') || !Number.isFinite(amount)))
    throw codes.fail('VALIDATION_FAILED', 'Points need a table and an amount (±N).', { field: 'amount' });
  if (kind === 'disallow' && !str('fingerprint')) throw codes.fail('VALIDATION_FAILED', 'Which contact (its fingerprint)?', { field: 'fingerprint' });
  const made = await makeAdjustment(c.env.DB, {
    contestId,
    callsign,
    kind,
    publicReason,
    privateNote: str('privateNote') || null,
    actor: o.actor.name,
    reason: reasonOf(body),
    now: c.now,
    ...(kind === 'disallow' ? { fingerprint: str('fingerprint') } : {}),
    ...(kind === 'points' ? { board: str('board'), amount } : {}),
    ...(kind === 'disqualify' ? { board: str('board') || null } : {}),
  });
  // A disallowance queues the entrant's re-scoring; the scheduled job runs it within minutes.
  return jsonResponse({ id: made.id, effect: effectText(made, (b) => b) }, { status: 201 });
}

async function undo(c: RequestContext<WorkerEnv>): Promise<Response> {
  const { o, body } = await organiserWrite(c);
  const adjId = Number(c.params.adjId);
  if (!Number.isInteger(adjId) || adjId <= 0) throw codes.fail('NOT_FOUND', 'Not found.');
  const a = await undoAdjustment(c.env.DB, { contestId: c.params.id ?? '', id: adjId, actor: o.actor.name, reason: reasonOf(body), now: c.now });
  return jsonResponse({ id: a.id });
}

export function registerOrganiserContestRoutes(router: Router<WorkerEnv>): void {
  router.post('/organiser/contests/check', check);
  router.post('/organiser/contests/draft', draft);
  router.get('/organiser/contests/:id', one);
  router.post('/organiser/contests/:id/publish', publish);
  router.post('/organiser/contests/:id/amend', amend);
  router.post('/organiser/contests/:id/advance', advanceDue);
  router.post('/organiser/contests/:id/adjustments', adjust);
  router.post('/organiser/contests/:id/adjustments/:adjId/undo', undo);
}
