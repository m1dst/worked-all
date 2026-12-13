/**
 * Log uploads (005 US1; contracts/http-api.md "Uploading"): radio-kit's import protocol with
 * Worked All's store, then a finish call per contest.
 */
import { consumeLimit } from '@sdarc/radio-kit/auth';
import { fail, assertSameOrigin, jsonResponse, readJson, requireObject, type RequestContext, type Router } from '@sdarc/radio-kit/http';
import { isoUtc } from '@sdarc/radio-kit/ham';
import { handleImportBatch, importStatus, parseImportBatch, recentImports } from '@sdarc/radio-kit/imports';
import type { WorkerEnv } from '../../env.js';
import { auth, LIMITS } from '../../identity.js';
import { createD1RefStore } from '../../refdata/d1-store.js';
import { finishContest } from '../../scoring/finish.js';
import { MAX_BATCH_BODY_BYTES, MAX_BATCHES, MAX_REPLACE_SCOPES, RECORDS_PER_BATCH } from '../../scoring/limits.js';
import { createScoringStore } from '../../scoring/store.js';
import { openContestsFor } from '../../scoring/contest-cache.js';
import { uploadsOpen } from '../../scoring/usage.js';
import { foldUpload } from '../../activity/fold.js';
import { codes } from '../errors.js';
import { MAX_BODY_BYTES } from '../limits.js';

const IMPORT_LIMITS = { maxRecords: RECORDS_PER_BATCH, maxBatches: MAX_BATCHES, maxScopes: MAX_REPLACE_SCOPES };

async function postBatch(c: RequestContext<WorkerEnv>): Promise<Response> {
  assertSameOrigin(c);
  const p = await auth.requireSession(c);
  const body = requireObject(await readJson(c.request, MAX_BATCH_BODY_BYTES));
  await consumeLimit(c.env.DB, LIMITS.importBatch, String(p.playerId), c.now);
  const quota = await uploadsOpen(c.env.DB, c.now);
  if (!quota.open)
    throw fail('QUOTA_EXCEEDED', "The club's free Cloudflare allowance for today has been used up. Uploads resume at 00:00 UTC.", {
      resumesAt: isoUtc(quota.resumesAt),
    });
  // The API names replace scopes `replaceContests`; the kit's envelope calls them `scopes`.
  if (body.replaceContests !== undefined) body.scopes = body.replaceContests;
  delete body.replaceContests;
  const req = parseImportBatch(body, IMPORT_LIMITS);
  if (req.mode === 'replace') {
    const open = new Set((await openContestsFor(c.env.DB, p.playerId, c.now)).map((o) => o.row.id));
    const bad = req.scopes.find((s) => !open.has(s));
    if (bad) throw codes.fail('VALIDATION_FAILED', `Contest ${bad} isn't taking uploads, so it can't be replaced.`, { field: 'replaceContests' });
  }
  const store = createScoringStore(c.env.DB, createD1RefStore(c.env.DB), { playerId: p.playerId, callsign: p.callsign }, c.now);
  const r = await handleImportBatch(c.env.DB, req, { playerId: p.playerId, now: c.now }, store);
  // 030: a finished upload is folded into the organiser's activity summaries, once.
  if (r.completedNow) await foldUpload(c.env.DB, r.status.id, c.now);
  return jsonResponse({ import: r.status, batch: r.batch, rejections: r.rejections, contests: r.batch.alreadyReceived ? [] : store.outcomes() });
}

async function getImport(c: RequestContext<WorkerEnv>): Promise<Response> {
  const p = await auth.requireSession(c);
  const s = await importStatus(c.env.DB, c.params.id!, p.playerId);
  if (!s) throw codes.fail('NOT_FOUND', 'No such upload.');
  return jsonResponse(s);
}

async function myImports(c: RequestContext<WorkerEnv>): Promise<Response> {
  const p = await auth.requireSession(c);
  return jsonResponse({ imports: await recentImports(c.env.DB, p.playerId) });
}

async function finish(c: RequestContext<WorkerEnv>): Promise<Response> {
  assertSameOrigin(c);
  const p = await auth.requireSession(c);
  const body = requireObject(await readJson(c.request, MAX_BODY_BYTES));
  if (body.contest !== undefined && (typeof body.contest !== 'string' || body.contest.length > 64))
    throw codes.fail('VALIDATION_FAILED', 'contest must be a contest id.', { field: 'contest' });
  const r = await finishContest(c.env.DB, createD1RefStore(c.env.DB), c.params.id!, p.playerId, body.contest as string | undefined, c.now);
  return jsonResponse(r);
}

export function registerImportRoutes(router: Router<WorkerEnv>): void {
  router.post('/imports', postBatch);
  router.get('/imports/:id', getImport);
  router.post('/imports/:id/finish', finish);
  router.get('/me/imports', myImports);
}
