/**
 * What the browser preview needs (005 US1; contracts/http-api.md "Preview data"): every contest
 * open to the entrant, with its rules, the versions in force, the entry, the engine's entrant
 * context and the current winners, so the preview merges exactly as the server will.
 */
import { isoUtc } from '@sdarc/radio-kit/ham';
import { jsonResponse, type RequestContext, type Router } from '@sdarc/radio-kit/http';
import { checkEntry, type EntrantContext } from '@worked-all/rules-engine';
import { buildContext, listContext, listsFor } from '../../entries/context.js';
import { aliasesOf, getEntry } from '../../entries/store.js';
import type { WorkerEnv } from '../../env.js';
import { auth } from '../../identity.js';
import { versionsInForce } from '../../refdata/contest-policy.js';
import { createD1RefStore } from '../../refdata/d1-store.js';
import { openContestsFor } from '../../scoring/contest-cache.js';
import { MAX_BATCHES, RECORDS_PER_BATCH } from '../../scoring/limits.js';
import { uploadsOpen } from '../../scoring/usage.js';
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
      const lists = await listsFor(db, o.contest, p.callsign, c.now);
      const lc = listContext(o.contest, lists, p.callsign, c.now);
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
  return jsonResponse({
    contests,
    limits: { recordsPerBatch: RECORDS_PER_BATCH, maxBatches: MAX_BATCHES },
    uploadsOpen: quota.open,
    ...(quota.open ? {} : { resumesAt: isoUtc(quota.resumesAt) }),
  });
}

export function registerScoringRoutes(router: Router<WorkerEnv>): void {
  router.get('/scoring/bootstrap', bootstrap);
}
