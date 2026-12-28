/**
 * Re-score requests (003/004) become scoring jobs (005 T033; research R7,
 * contracts/scheduled-jobs.md). Each scan step is bounded; its progress is kept in
 * `rescore_scans` (`cursor` = offset, or 'done'). Over-matching is safe: rebuilding an unaffected
 * entrant changes nothing. When a request's scan is done and all its jobs are, it is completed and
 * 003's changelog entry gains how many entrants' totals changed.
 */
import { canonicalJson } from '@sdarc/radio-kit/ham';
import { createJobsStmts, type JobCause } from './jobs.js';
import { compiledFrom } from './contest-cache.js';
import { getContest } from '../contests/store.js';
import { bumpScoresStmt } from '../public/versions.js';
import type { RefStore } from '../refdata/d1-store.js';

export const LIST_VALUES_PER_STEP = 500;
export const PREFIXES_PER_STEP = 40;
export const EXACT_PER_STEP = 500;
export const DELETE_CONTACTS_PER_STEP = 1000;

export interface RescoreRequest {
  id: number;
  contest_id: string;
  kind: 'country' | 'list' | 'entrant';
  detail_json: string;
  created_at: number;
}

export interface ScanResult {
  request: number;
  kind: string;
  finished: boolean;
  jobsCreated: number;
  deleted?: number;
}

/** The oldest request whose scan isn't finished. */
export async function nextScan(db: D1Database): Promise<RescoreRequest | null> {
  return db
    .prepare(
      `SELECT r.id, r.contest_id, r.kind, r.detail_json, r.created_at FROM rescore_requests r
        WHERE r.done_at IS NULL AND NOT EXISTS (SELECT 1 FROM rescore_scans s WHERE s.request_id = r.id AND s.cursor = 'done')
        ORDER BY r.id LIMIT 1`,
    )
    .first<RescoreRequest>();
}

function saveScan(db: D1Database, requestId: number, cursor: string, jobs: number, now: number): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO rescore_scans (request_id, cursor, jobs_created, updated_at) VALUES (?1, ?2, ?3, ?4)
       ON CONFLICT (request_id) DO UPDATE SET cursor = excluded.cursor, jobs_created = jobs_created + excluded.jobs_created, updated_at = excluded.updated_at`,
    )
    .bind(requestId, cursor, jobs, now);
}

async function offsetOf(db: D1Database, requestId: number): Promise<number> {
  const r = await db.prepare('SELECT cursor FROM rescore_scans WHERE request_id = ?1').bind(requestId).first<{ cursor: string | null }>();
  return r?.cursor && r.cursor !== 'done' ? Number(r.cursor) || 0 : 0;
}

async function contestPeriod(db: D1Database, contestId: string): Promise<{ start: number; end: number; status: string } | null> {
  return db
    .prepare('SELECT starts_at AS start, ends_at AS end, status FROM contests WHERE id = ?1')
    .bind(contestId)
    .first<{ start: number; end: number; status: string }>();
}

/** One bounded step of a request's scan. */
export async function scanStep(db: D1Database, req: RescoreRequest, now: number): Promise<ScanResult> {
  const detail = JSON.parse(req.detail_json) as Record<string, unknown>;
  const contest = await contestPeriod(db, req.contest_id);
  const done = (jobs: number, extra: Partial<ScanResult> = {}) => ({ request: req.id, kind: req.kind, finished: true, jobsCreated: jobs, ...extra });

  if (req.kind === 'entrant') {
    const player = Number(detail.player);
    const cause = String(detail.cause);
    if (cause === 'deletion') return deletionStep(db, req, player, contest?.status ?? 'final', now);
    if (cause === 'withdrawal' || !contest || !['open', 'closed', 'judging'].includes(contest.status)) {
      await saveScan(db, req.id, 'done', 0, now).run();
      return done(0);
    }
    const jobCause = (['alias', 'group', 'declaration', 'restore'].includes(cause) ? cause : 'organiser') as JobCause;
    const hasEntry = await db.prepare('SELECT 1 AS x FROM entries WHERE contest_id = ?1 AND player_id = ?2').bind(req.contest_id, player).first();
    const ids = hasEntry ? [player] : [];
    await db.batch([
      ...createJobsStmts(db, { contestId: req.contest_id, playerIds: ids, cause: jobCause, requestId: req.id, now }),
      saveScan(db, req.id, 'done', ids.length, now),
    ]);
    return done(ids.length);
  }

  if (!contest || !['open', 'closed', 'judging'].includes(contest.status)) {
    await saveScan(db, req.id, 'done', 0, now).run();
    return done(0);
  }
  const offset = await offsetOf(db, req.id);

  if (req.kind === 'list') {
    const values = Array.isArray(detail.values) ? (detail.values as string[]) : null;
    let players: number[];
    let finished: boolean;
    if (!values) {
      players = (await db.prepare('SELECT player_id FROM entries WHERE contest_id = ?1').bind(req.contest_id).all<{ player_id: number }>()).results.map(
        (r) => r.player_id,
      );
      finished = true;
    } else {
      const slice = values.slice(offset, offset + LIST_VALUES_PER_STEP);
      finished = offset + LIST_VALUES_PER_STEP >= values.length;
      players = slice.length ? await playersMatching(db, req.contest_id, contest, JSON.stringify(slice), 'exact', true) : [];
    }
    await db.batch([
      ...createJobsStmts(db, { contestId: req.contest_id, playerIds: players, cause: 'list', requestId: req.id, now }),
      saveScan(db, req.id, finished ? 'done' : String(offset + LIST_VALUES_PER_STEP), players.length, now),
    ]);
    return { request: req.id, kind: req.kind, finished, jobsCreated: players.length };
  }

  // country: prefixes first, 40 at a time, then exact calls, 500 at a time (one offset over both).
  const prefixes = Array.isArray(detail.prefixes) ? (detail.prefixes as string[]) : [];
  const exact = Array.isArray(detail.exact) ? (detail.exact as string[]) : [];
  let players: number[];
  let next: number;
  if (offset < prefixes.length) {
    const slice = prefixes.slice(offset, offset + PREFIXES_PER_STEP);
    players = await playersMatching(db, req.contest_id, contest, JSON.stringify(slice), 'prefix', false);
    next = offset + slice.length;
  } else {
    const from = offset - prefixes.length;
    const slice = exact.slice(from, from + EXACT_PER_STEP);
    players = slice.length ? await playersMatching(db, req.contest_id, contest, JSON.stringify(slice), 'exact', false) : [];
    next = offset + Math.max(1, slice.length);
  }
  const finished = next >= prefixes.length + exact.length;
  await db.batch([
    ...createJobsStmts(db, { contestId: req.contest_id, playerIds: players, cause: 'country', requestId: req.id, now }),
    saveScan(db, req.id, finished ? 'done' : String(next), players.length, now),
  ]);
  return { request: req.id, kind: req.kind, finished, jobsCreated: players.length };
}

/**
 * Entrants of the contest with a contact in its period whose worked call matches one of `values`
 * (exactly, or with a /portable part), or starts with one of the prefixes. With `ownCall`, also
 * entrants whose own callsign, or (040) an approved alias, is among the values (their eligibility
 * or group may change).
 */
async function playersMatching(
  db: D1Database,
  contestId: string,
  period: { start: number; end: number },
  values: string,
  how: 'exact' | 'prefix',
  ownCall: boolean,
): Promise<number[]> {
  const match =
    how === 'exact'
      ? `c.worked_call = v.value OR c.worked_call GLOB v.value || '/*' OR c.worked_call GLOB '*/' || v.value OR c.worked_call GLOB '*/' || v.value || '/*'`
      : `c.worked_call GLOB v.value || '*' OR c.worked_call GLOB '*/' || v.value || '*'`;
  const r = await db
    .prepare(
      `SELECT e.player_id FROM entries e WHERE e.contest_id = ?1 AND EXISTS (
         SELECT 1 FROM contacts c, json_each(?4) v WHERE c.player_id = e.player_id AND c.qso_at >= ?2 AND c.qso_at < ?3 AND (${match}))
       ${
         ownCall
           ? `UNION SELECT e.player_id FROM entries e JOIN players p ON p.id = e.player_id WHERE e.contest_id = ?1 AND p.callsign IN (SELECT value FROM json_each(?4))
              UNION SELECT e.player_id FROM entries e JOIN player_aliases a ON a.player_id = e.player_id
               WHERE e.contest_id = ?1 AND a.status = 'approved' AND a.callsign IN (SELECT value FROM json_each(?4))`
           : ''
       }
       ORDER BY 1`,
    )
    .bind(contestId, period.start, period.end, values)
    .all<{ player_id: number }>();
  return r.results.map((x) => x.player_id);
}

/** Deletion (004 FR-030): the player's contacts, exclusions and imports go, in bounded chunks; then their results in this contest unless final. A request for no contest (`NO_CONTEST`) stops after the first part. */
async function deletionStep(db: D1Database, req: RescoreRequest, player: number, status: string, now: number): Promise<ScanResult> {
  const del = await db
    .prepare('DELETE FROM contacts WHERE player_id = ?1 AND fingerprint IN (SELECT fingerprint FROM contacts WHERE player_id = ?1 LIMIT ?2)')
    .bind(player, DELETE_CONTACTS_PER_STEP)
    .run();
  const deleted = del.meta.changes ?? 0;
  if (deleted >= DELETE_CONTACTS_PER_STEP) {
    await saveScan(db, req.id, 'deleting', 0, now).run();
    return { request: req.id, kind: req.kind, finished: false, jobsCreated: 0, deleted };
  }
  const final = status === 'final';
  await db.batch([
    db.prepare('DELETE FROM contact_exclusions WHERE player_id = ?1').bind(player),
    db.prepare('DELETE FROM import_batches WHERE import_id IN (SELECT id FROM imports WHERE player_id = ?1)').bind(player),
    db.prepare('DELETE FROM import_finishes WHERE import_id IN (SELECT id FROM imports WHERE player_id = ?1)').bind(player),
    db.prepare('DELETE FROM imports WHERE player_id = ?1').bind(player),
    ...(final
      ? []
      : [
          db.prepare('DELETE FROM credits WHERE contest_id = ?1 AND player_id = ?2').bind(req.contest_id, player),
          bumpScoresStmt(db, req.contest_id, now),
          db.prepare('DELETE FROM activity WHERE contest_id = ?1 AND player_id = ?2').bind(req.contest_id, player),
          db.prepare('DELETE FROM scores WHERE contest_id = ?1 AND player_id = ?2').bind(req.contest_id, player),
          // 007: adjustments of a contest not yet final go with the entrant's results (after the exclusions that name them).
          db.prepare('DELETE FROM adjustments WHERE contest_id = ?1 AND player_id = ?2').bind(req.contest_id, player),
          db.prepare("DELETE FROM scoring_jobs WHERE contest_id = ?1 AND player_id = ?2 AND status IN ('pending', 'running')").bind(req.contest_id, player),
        ]),
    saveScan(db, req.id, 'done', 0, now),
  ]);
  return { request: req.id, kind: req.kind, finished: true, jobsCreated: 0, deleted };
}

/**
 * The reference versions now in force for a contest that is still being scored, as `scores`
 * stores them; null for a draft, published or final contest (whose scores are frozen or absent).
 */
async function versionsNow(db: D1Database, store: RefStore, contestId: string, now: number): Promise<string | null> {
  const loaded = await getContest(db, contestId);
  if (!loaded || !['open', 'closed', 'judging'].includes(loaded.row.status)) return null;
  return canonicalJson((await compiledFrom(store, loaded.row, loaded.contest, now)).versions);
}

/**
 * Completes requests whose scan is done and whose jobs are all finished; for country and list
 * requests, adds the count of entrants whose totals changed to 003's changelog entry. 013: the
 * entrants the update didn't touch are re-stamped with the versions now in force (their scores are
 * the same under them), so stored results stay equal to a full rebuild (007, constitution V).
 */
export async function completeRequests(db: D1Database, now: number, store?: RefStore): Promise<number> {
  const ready = (
    await db
      .prepare(
        `SELECT r.id, r.contest_id, r.kind, r.detail_json, r.created_at FROM rescore_requests r JOIN rescore_scans s ON s.request_id = r.id
          WHERE r.done_at IS NULL AND s.cursor = 'done'
            AND NOT EXISTS (SELECT 1 FROM scoring_jobs j WHERE j.request_id = r.id AND j.status IN ('pending', 'running'))
          ORDER BY r.id LIMIT 10`,
      )
      .all<RescoreRequest>()
  ).results;
  if (!ready.length) return 0;
  const stmts: D1PreparedStatement[] = [];
  for (const r of ready) {
    stmts.push(db.prepare('UPDATE rescore_requests SET done_at = ?2 WHERE id = ?1').bind(r.id, now));
    if (r.kind === 'entrant') continue;
    const d = JSON.parse(r.detail_json) as { to?: string; list?: string; revision?: number };
    const where =
      r.kind === 'country'
        ? "kind = 'country-file' AND json_extract(detail_json, '$.to') = ?3"
        : "kind = 'list' AND json_extract(detail_json, '$.version') = ?3";
    const key = r.kind === 'country' ? (d.to ?? '') : `${d.list}@${d.revision}`;
    stmts.push(
      db
        .prepare(
          `WITH n AS (SELECT COUNT(*) AS c FROM scoring_jobs WHERE request_id = ?1 AND status = 'done' AND COALESCE(old_total, 0) <> COALESCE(new_total, 0))
           UPDATE changelog_entries SET
             text = text || ' ' || CASE (SELECT c FROM n) WHEN 1 THEN '1 entrant''s total changed.' ELSE (SELECT c FROM n) || ' entrants'' totals changed.' END,
             detail_json = json_set(COALESCE(detail_json, '{}'), '$.entrantsChanged', (SELECT c FROM n))
           WHERE contest_id = ?2 AND ${where} AND json_extract(COALESCE(detail_json, '{}'), '$.entrantsChanged') IS NULL`,
        )
        .bind(r.id, r.contest_id, key),
    );
    const v = store ? await versionsNow(db, store, r.contest_id, now) : null;
    if (v) stmts.push(db.prepare('UPDATE scores SET versions_json = ?2 WHERE contest_id = ?1 AND versions_json <> ?2').bind(r.contest_id, v));
  }
  await db.batch(stmts);
  return ready.length;
}
