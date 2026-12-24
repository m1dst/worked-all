/**
 * What the browser preview needs (005 US1; contracts/http-api.md "Preview data"): every contest
 * open to the entrant, with its rules, the versions in force, the entry, the engine's entrant
 * context and the current winners, so the preview merges exactly as the server will.
 */
import { isoUtc } from '@sdarc/radio-kit/ham';
import { consumeLimit } from '@sdarc/radio-kit/auth';
import { assertSameOrigin, jsonResponse, type RequestContext, type Router } from '@sdarc/radio-kit/http';
import { getContest } from '../../contests/store.js';
import { contactsInContest, getJob, stepJob } from '../../scoring/jobs.js';
import { codes } from '../errors.js';
import { checkEntry, type EntrantContext } from '@worked-all/rules-engine';
import { buildContext, heldInOrder, listContext, listsFor } from '../../entries/context.js';
import { aliasesOf, getEntry } from '../../entries/store.js';
import type { WorkerEnv } from '../../env.js';
import { auth, LIMITS } from '../../identity.js';
import { versionsInForce } from '../../refdata/contest-policy.js';
import { createD1RefStore } from '../../refdata/d1-store.js';
import { openContestsFor } from '../../scoring/contest-cache.js';
import { MAX_BATCHES, RECORDS_PER_BATCH } from '../../scoring/limits.js';
import { countingD1 } from '../../scoring/counting-d1.js';
import { recordWritesStmt, uploadsOpen } from '../../scoring/usage.js';
import { creditFromRow } from '../../scoring/winners.js';

async function bootstrap(c: RequestContext<WorkerEnv>): Promise<Response> {
  const p = await auth.requireSession(c);
  const db = c.env.DB;
  const store = createD1RefStore(db);
  const open = await openContestsFor(db, p.playerId, c.now);
  const aliases = await aliasesOf(db, p.playerId);
  const ids = JSON.stringify(open.map((o) => o.row.id));
  const winners = (
    await db
      .prepare(
        `SELECT contest_id, board, key, fingerprint, qso_at, call, points, dims_json, bucket, multiplier_label FROM credits
          WHERE player_id = ?1 AND contest_id IN (SELECT value FROM json_each(?2)) ORDER BY contest_id, board, key`,
      )
      .bind(p.playerId, ids)
      .all<Parameters<typeof creditFromRow>[0] & { contest_id: string }>()
  ).results;
  const scores = (
    await db
      .prepare('SELECT contest_id, board, total FROM scores WHERE player_id = ?1 AND contest_id IN (SELECT value FROM json_each(?2))')
      .bind(p.playerId, ids)
      .all<{ contest_id: string; board: string; total: number }>()
  ).results;

  const contests = [];
  for (const o of open) {
    const v = await versionsInForce(store, o.row.id, c.now);
    const entry = o.entryStatus ? await getEntry(db, o.row.id, p.playerId) : null;
    const declarations = entry ? (JSON.parse(entry.declarations_json) as Record<string, string>) : {};
    let context: EntrantContext;
    let eligible = true;
    if (entry) {
      context = await buildContext(
        db,
        o.contest,
        { playerId: p.playerId, callsign: p.callsign, aliases, grp: entry.grp, declarations, firstUploadAt: entry.first_upload_at },
        c.now,
      );
    } else {
      const lists = await listsFor(db, o.contest, { playerId: p.playerId, callsign: p.callsign, aliases }, c.now);
      const lc = listContext(o.contest, lists, heldInOrder(p.callsign, aliases), c.now);
      context = { entrantId: String(p.playerId), callsign: p.callsign, aliases, group: lc.group, declarations: {}, lists: lc.lists, firstUploadAt: null };
      eligible = checkEntry(o.contest, context, lists).eligible;
    }
    contests.push({
      id: o.row.id,
      title: o.row.title,
      rules: o.contest,
      rulesHash: o.row.rules_hash,
      versions: { country: v.country, lists: v.lists },
      entry: {
        status: o.entryStatus,
        eligible,
        declarationsNeeded: (o.contest.entry.declarations ?? []).filter((d) => !declarations[d.id]).map((d) => d.id),
      },
      context,
      winners: winners.filter((w) => w.contest_id === o.row.id).map(creditFromRow),
      scores: Object.fromEntries(scores.filter((s) => s.contest_id === o.row.id).map((s) => [s.board, s.total])),
      uploadsCloseAt: isoUtc(o.row.uploads_close_at),
    });
  }
  const quota = await uploadsOpen(db, c.now);
  // 040 (research R4): the browser's fingerprints for records with no station callsign use this,
  // as the server's do, so a preview after a primary switch matches what is stored.
  const identity = await db
    .prepare('SELECT fingerprint_callsign FROM player_identity WHERE player_id = ?1')
    .bind(p.playerId)
    .first<{ fingerprint_callsign: string }>();
  return jsonResponse({
    contests,
    fingerprintCallsign: identity?.fingerprint_callsign ?? p.callsign,
    limits: { recordsPerBatch: RECORDS_PER_BATCH, maxBatches: MAX_BATCHES },
    uploadsOpen: quota.open,
    ...(quota.open ? {} : { resumesAt: isoUtc(quota.resumesAt) }),
  });
}

/** Runs one step of the entrant's own scoring job (the browser loops after a replace). */
async function stepOwnJob(c: RequestContext<WorkerEnv>): Promise<Response> {
  assertSameOrigin(c);
  const p = await auth.requireSession(c);
  const id = Number(c.params.id);
  const job = Number.isInteger(id) ? await getJob(c.env.DB, id) : null;
  if (!job || job.player_id !== p.playerId) throw codes.fail('NOT_FOUND', 'No such scoring job.');
  await consumeLimit(c.env.DB, LIMITS.importBatch, String(p.playerId), c.now);
  const contest = await getContest(c.env.DB, job.contest_id);
  // 039: the step reads through a counting D1, so its rows read go into today's ledger (FR-006).
  const counted = countingD1(c.env.DB);
  const store = createD1RefStore(counted.db);
  // 039 (FR-008): the page takes the job's lease; while the runner or the cron holds it, the page
  // gets the progress as it stands and keeps polling.
  const stepped = job.status === 'done' || job.status === 'failed' ? null : await stepJob(counted.db, store, job, c.now, { by: 'page' });
  const r = stepped?.skipped ? null : stepped;
  if (r) await recordWritesStmt(c.env.DB, r.rowsWritten, c.now, 0, { rowsRead: counted.rowsRead() }).run();
  const after = (await getJob(c.env.DB, id))!;
  const period = contest ? { start: contest.row.starts_at, end: contest.row.ends_at } : { start: 0, end: 0 };
  const total = await contactsInContest(c.env.DB, p.playerId, job.contest_id, period);
  const score =
    after.status === 'done'
      ? (r?.score ??
        Object.fromEntries(
          (
            await c.env.DB.prepare('SELECT board, total FROM scores WHERE contest_id = ?1 AND player_id = ?2')
              .bind(job.contest_id, p.playerId)
              .all<{ board: string; total: number }>()
          ).results.map((x) => [x.board, x.total]),
        ))
      : undefined;
  return jsonResponse({ status: after.status, contactsDone: after.contacts_done, contactsTotal: total, ...(score ? { score } : {}) });
}

/** Fingerprints of the entrant's contacts counted in a contest (for the replace preview's removal count). */
async function held(c: RequestContext<WorkerEnv>): Promise<Response> {
  const p = await auth.requireSession(c);
  const contest = await getContest(c.env.DB, c.params.id!);
  // A draft is 404, as everywhere an entrant can reach: its id isn't revealed.
  if (!contest || contest.row.status === 'draft') throw codes.fail('NOT_FOUND', 'No such contest.');
  const r = await c.env.DB.prepare(
    `SELECT fingerprint FROM contacts c WHERE c.player_id = ?1 AND c.qso_at >= ?2 AND c.qso_at < ?3
       AND NOT EXISTS (SELECT 1 FROM contact_exclusions x WHERE x.player_id = c.player_id AND x.contest_id = ?4 AND x.fingerprint = c.fingerprint) ORDER BY fingerprint`,
  )
    .bind(p.playerId, contest.row.starts_at, contest.row.ends_at, contest.row.id)
    .all<{ fingerprint: string }>();
  return jsonResponse({ contest: contest.row.id, fingerprints: r.results.map((x) => x.fingerprint) });
}

export function registerScoringRoutes(router: Router<WorkerEnv>): void {
  router.get('/scoring/bootstrap', bootstrap);
  router.get('/scoring/held/:id', held);
  router.post('/scoring-jobs/:id/step', stepOwnJob);
}
