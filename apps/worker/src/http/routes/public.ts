/**
 * Public read endpoints (006; contracts/http-api.md). No session needed; only public data.
 * Responses come from the versioned cache (`public/cache.ts`).
 */
import { jsonResponse, type RequestContext, type Router } from '@sdarc/radio-kit/http';
import { auth } from '../../identity.js';
import { entrantView, nextFor } from '../../public/entrant.js';
import { archivedSchemeView, hallOfFameView } from '../../public/hall-of-fame.js';
import type { WorkerEnv } from '../../env.js';
import { boardView } from '../../public/boards.js';
import { cachedJson, publicJson } from '../../public/cache.js';
import { contestVersionStmt, SITE_VERSION_SQL } from '../../public/versions.js';
import { activityView, changelogView, contestView, homeView, rulesView } from '../../public/contest.js';
import { createD1RefStore } from '../../refdata/d1-store.js';
import { codes } from '../errors.js';

const ID = /^[a-z0-9][a-z0-9-]{0,63}$/;

class NotPublic extends Error {}

/** Serves a cached public JSON response, or NOT_FOUND when `compute` finds nothing public. */
async function serve(
  c: RequestContext<WorkerEnv>,
  key: string,
  version: D1PreparedStatement,
  compute: () => Promise<unknown | null>,
  notFound: string,
): Promise<Response> {
  try {
    return publicJson(
      await cachedJson(
        c.env.DB,
        key,
        version,
        async () => {
          const v = await compute();
          if (v === null) throw new NotPublic();
          return v;
        },
        c.now,
      ),
    );
  } catch (e) {
    if (e instanceof NotPublic) throw codes.fail('NOT_FOUND', notFound);
    throw e;
  }
}

async function board(c: RequestContext<WorkerEnv>): Promise<Response> {
  const { id, board: b } = c.params as { id: string; board: string };
  if (!ID.test(id) || !ID.test(b)) throw codes.fail('NOT_FOUND', 'No such leaderboard.');
  return serve(c, `board:${id}:${b}`, contestVersionStmt(c.env.DB, id), () => boardView(c.env.DB, id, b), 'No such leaderboard.');
}

const contestId = (c: RequestContext<WorkerEnv>) => {
  const id = c.params.id!;
  if (!ID.test(id)) throw codes.fail('NOT_FOUND', 'No such contest.');
  return id;
};

async function home(c: RequestContext<WorkerEnv>): Promise<Response> {
  // The hour is part of the version: "taking uploads" changes when uploads close.
  const version = c.env.DB.prepare(`SELECT (${SITE_VERSION_SQL}) || '|' || ?1 AS v`).bind(Math.floor(c.now / 3600));
  return serve(c, 'home', version, () => homeView(c.env.DB, c.now), 'Not found.');
}

async function contest(c: RequestContext<WorkerEnv>): Promise<Response> {
  const id = contestId(c);
  return serve(c, `contest:${id}`, contestVersionStmt(c.env.DB, id), () => contestView(c.env.DB, id, c.now), 'No such contest.');
}

async function rules(c: RequestContext<WorkerEnv>): Promise<Response> {
  const id = contestId(c);
  const version = c.env.DB.prepare(
    `SELECT c.rules_hash || ':' || COALESCE((SELECT group_concat(version, ',') FROM (SELECT version FROM contest_refdata_applied WHERE contest_id = c.id ORDER BY id)), '') AS v
       FROM contests c WHERE c.id = ?1`,
  ).bind(id);
  return serve(c, `rules:${id}`, version, () => rulesView(c.env.DB, createD1RefStore(c.env.DB), id, c.now), 'No such contest.');
}

async function changelog(c: RequestContext<WorkerEnv>): Promise<Response> {
  const id = contestId(c);
  const version = c.env.DB.prepare("SELECT COALESCE(MAX(id), 0) || ':' || COUNT(*) AS v FROM changelog_entries WHERE contest_id = ?1").bind(id);
  return serve(c, `changelog:${id}`, version, () => changelogView(c.env.DB, id), 'No such contest.');
}

async function activity(c: RequestContext<WorkerEnv>): Promise<Response> {
  const id = contestId(c);
  return serve(c, `activity:${id}`, contestVersionStmt(c.env.DB, id), () => activityView(c.env.DB, id), 'No such contest.');
}

const CALL = /^[A-Z0-9/]{3,20}$/i;

async function entrant(c: RequestContext<WorkerEnv>): Promise<Response> {
  const id = contestId(c);
  const call = (c.params.callsign ?? '').toUpperCase();
  if (!CALL.test(call)) throw codes.fail('NOT_FOUND', 'Not entered in this contest.');
  return serve(
    c,
    `entrant:${id}:${call}`,
    contestVersionStmt(c.env.DB, id),
    () => entrantView(c.env.DB, createD1RefStore(c.env.DB), id, call, c.now),
    'Not entered in this contest.',
  );
}

/** The signed-in entrant's own suggestions (not cached publicly). */
async function next(c: RequestContext<WorkerEnv>): Promise<Response> {
  const p = await auth.requireSession(c);
  const r = await nextFor(c.env.DB, createD1RefStore(c.env.DB), contestId(c), p.playerId, c.now);
  if (!r) throw codes.fail('NOT_FOUND', "You haven't entered this contest.");
  return jsonResponse(r);
}

async function hallOfFame(c: RequestContext<WorkerEnv>): Promise<Response> {
  // The day is part of the version: "Results pending" begins when uploads close.
  const version = c.env.DB.prepare(`SELECT (${SITE_VERSION_SQL}) || '|' || ?1 AS v`).bind(Math.floor(c.now / 86_400));
  return serve(c, 'hof', version, () => hallOfFameView(c.env.DB, c.now), 'Not found.');
}

async function archived(c: RequestContext<WorkerEnv>): Promise<Response> {
  const id = c.params.id!;
  if (!/^[a-z0-9-]{3,40}$/.test(id)) throw codes.fail('NOT_FOUND', 'No such scheme.');
  const version = c.env.DB.prepare(`SELECT (${SITE_VERSION_SQL}) AS v`);
  return serve(c, `hof:${id}`, version, () => archivedSchemeView(c.env.DB, id), 'No such scheme.');
}

export function registerPublicRoutes(router: Router<WorkerEnv>): void {
  router.get('/hall-of-fame', hallOfFame);
  router.get('/hall-of-fame/:id', archived);
  router.get('/contests/:id/entrants/:callsign', entrant);
  router.get('/contests/:id/me/next', next);
  router.get('/home', home);
  router.get('/contests/:id', contest);
  router.get('/contests/:id/rules', rules);
  router.get('/contests/:id/changelog', changelog);
  router.get('/contests/:id/activity', activity);
  router.get('/contests/:id/boards/:board', board);
}

export { serve, ID };
