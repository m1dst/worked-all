/**
 * Hand-entered contacts and custom values (005 US4; §7.3, contracts/http-api.md "Contacts").
 *
 * - `POST /contacts` adds one contact: a one-record import with source `hand`, then finished.
 * - `POST /contacts/:fingerprint/custom` sets a contest's custom values on a stored contact and
 *   starts a `custom` rebuild of that contest (a credit may move).
 */
import { consumeLimit } from '@sdarc/radio-kit/auth';
import { assertSameOrigin, jsonResponse, readJson, requireObject, type RequestContext, type Router } from '@sdarc/radio-kit/http';
import { handleImportBatch } from '@sdarc/radio-kit/imports';
import type { WorkerEnv } from '../../env.js';
import { auth, LIMITS } from '../../identity.js';
import { createD1RefStore } from '../../refdata/d1-store.js';
import { openContestsFor } from '../../scoring/contest-cache.js';
import { finishContest } from '../../scoring/finish.js';
import { createJob } from '../../scoring/jobs.js';
import { myContacts } from '../../scoring/contacts.js';
import { createScoringStore, customFieldsOf, customProblem, type Custom } from '../../scoring/store.js';
import { uploadsOpen } from '../../scoring/usage.js';
import { foldUpload } from '../../activity/fold.js';
import { codes } from '../errors.js';
import { MAX_BODY_BYTES } from '../limits.js';

/** Which form field a record refusal belongs to. */
const FIELD_OF: Record<string, string> = {
  INVALID_CALLSIGN: 'call',
  STATION_MISMATCH: 'call',
  INVALID_DATETIME: 'date',
  OUTSIDE_OPEN_CONTESTS: 'date',
  UNSUPPORTED_BAND: 'band',
  INVALID_MODE: 'mode',
  CUSTOM_VALUE_INVALID: 'custom',
  MALFORMED_RECORD: 'record',
};
const MESSAGE_OF: Record<string, string> = {
  INVALID_CALLSIGN: 'Enter a valid callsign.',
  STATION_MISMATCH: 'This contact was made by another station.',
  INVALID_DATETIME: 'Enter a valid UTC date and time, not in the future.',
  OUTSIDE_OPEN_CONTESTS: "This date is outside every contest that's open to you.",
  UNSUPPORTED_BAND: 'Choose a band.',
  INVALID_MODE: 'Enter a mode, such as SSB, CW or FT8.',
  CUSTOM_VALUE_INVALID: "Choose a value from the contest's list.",
  MALFORMED_RECORD: 'Check the contact details.',
};

function randomHex(n: number): string {
  const b = new Uint8Array(n);
  crypto.getRandomValues(b);
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
}

async function addContact(c: RequestContext<WorkerEnv>): Promise<Response> {
  assertSameOrigin(c);
  const p = await auth.requireSession(c);
  const body = requireObject(await readJson(c.request, MAX_BODY_BYTES));
  await consumeLimit(c.env.DB, LIMITS.importBatch, String(p.playerId), c.now);
  const quota = await uploadsOpen(c.env.DB, c.now);
  if (!quota.open) throw codes.fail('QUOTA_EXCEEDED', "The club's free Cloudflare allowance for today has been used up. Please try again after 00:00 UTC.");
  if (typeof body.record !== 'object' || body.record === null || Array.isArray(body.record))
    throw codes.fail('VALIDATION_FAILED', 'record must be a contact.', { field: 'record' });
  const record = { ...(body.record as Record<string, unknown>), ...(body.custom !== undefined ? { custom: body.custom } : {}) };

  const refStore = createD1RefStore(c.env.DB);
  const store = createScoringStore(c.env.DB, refStore, { playerId: p.playerId, callsign: p.callsign }, c.now, { handEntered: true });
  const r = await handleImportBatch(
    c.env.DB,
    { importToken: `hand-${randomHex(12)}`, batchIndex: 0, batchCount: 1, mode: 'merge', scopes: [], source: 'hand', records: [record] },
    { playerId: p.playerId, now: c.now },
    store,
  );
  // 030: a hand entry is folded into the activity summaries as hand-entered contacts.
  if (r.completedNow) await foldUpload(c.env.DB, r.status.id, c.now);
  const refusal = r.rejections[0];
  if (refusal) {
    const field = FIELD_OF[refusal.code] ?? 'record';
    throw codes.fail('VALIDATION_FAILED', MESSAGE_OF[refusal.code] ?? 'Check the contact details.', { field, code: refusal.code });
  }
  const finished = [];
  for (let i = 0; i < 25; i++) {
    const f = await finishContest(c.env.DB, refStore, r.status.id, p.playerId, undefined, c.now);
    if (!f.contest) break;
    finished.push(f.contest);
    if (!f.pending.length) break;
  }
  return jsonResponse({ import: r.status, batch: r.batch, contests: store.outcomes(), finished }, { status: r.batch.duplicate ? 200 : 201 });
}

async function setCustom(c: RequestContext<WorkerEnv>): Promise<Response> {
  assertSameOrigin(c);
  const p = await auth.requireSession(c);
  const body = requireObject(await readJson(c.request, MAX_BODY_BYTES));
  await consumeLimit(c.env.DB, LIMITS.entrantWrite, String(p.playerId), c.now);
  const fingerprint = c.params.fingerprint!;
  const contest = body.contest;
  const values = body.values;
  if (typeof contest !== 'string' || contest.length > 64) throw codes.fail('VALIDATION_FAILED', 'contest must be a contest id.', { field: 'contest' });
  if (typeof values !== 'object' || values === null || Array.isArray(values) || Object.keys(values).length === 0 || Object.keys(values).length > 10)
    throw codes.fail('VALIDATION_FAILED', 'values must name the fields to set.', { field: 'values' });
  const clean: Record<string, string> = {};
  for (const [k, v] of Object.entries(values)) {
    if (typeof v !== 'string' || !v.trim() || v.length > 40) throw codes.fail('VALIDATION_FAILED', `Choose a value for ${k}.`, { field: k });
    clean[k] = v.trim().toUpperCase();
  }
  const row = await c.env.DB.prepare('SELECT fingerprint FROM contacts WHERE player_id = ?1 AND fingerprint = ?2')
    .bind(p.playerId, fingerprint)
    .first<{ fingerprint: string }>();
  if (!row) throw codes.fail('NOT_FOUND', 'No such contact.');
  const open = (await openContestsFor(c.env.DB, p.playerId, c.now)).filter((o) => o.row.id === contest);
  if (!open.length) throw codes.fail('NOT_FOUND', "That contest isn't taking uploads.");
  const custom: Custom = { [contest]: clean };
  const problem = customProblem(custom, await customFieldsOf(createD1RefStore(c.env.DB), open, c.now));
  if (problem) throw codes.fail('VALIDATION_FAILED', "Choose a value from the contest's list.", { field: problem.field });
  await c.env.DB.prepare('UPDATE contacts SET custom_json = json_patch(custom_json, ?3), updated_at = ?4 WHERE player_id = ?1 AND fingerprint = ?2')
    .bind(p.playerId, row.fingerprint, JSON.stringify(custom), c.now)
    .run();
  const job = await createJob(c.env.DB, { contestId: contest, playerId: p.playerId, cause: 'custom', now: c.now });
  return jsonResponse({ job: { id: job.id } });
}

/** The entrant's own contacts in a contest, explained (FR-025). Pages of 100. */
async function mine(c: RequestContext<WorkerEnv>): Promise<Response> {
  const p = await auth.requireSession(c);
  const url = new URL(c.request.url);
  const filter = url.searchParams.get('filter');
  if (filter !== null && filter !== 'counted' && filter !== 'not-counted')
    throw codes.fail('VALIDATION_FAILED', 'filter must be counted or not-counted.', { field: 'filter' });
  const cursor = url.searchParams.get('cursor');
  if (cursor !== null && !/^\d{1,12}~[^~]{1,120}$/.test(cursor)) throw codes.fail('VALIDATION_FAILED', 'Bad cursor.', { field: 'cursor' });
  const r = await myContacts(c.env.DB, createD1RefStore(c.env.DB), c.params.id!, p.playerId, c.now, { cursor, filter });
  if (!r) throw codes.fail('NOT_FOUND', "You haven't entered this contest.");
  return jsonResponse(r);
}

export function registerContactRoutes(router: Router<WorkerEnv>): void {
  router.get('/contests/:id/me/contacts', mine);
  router.post('/contacts', addContact);
  router.post('/contacts/:fingerprint/custom', setCustom);
}
