/**
 * Public read endpoints (006; contracts/http-api.md). No session needed; only public data.
 * Responses come from the versioned cache (`public/cache.ts`).
 */
import { HttpError, jsonResponse, type RequestContext, type Router } from '@sdarc/radio-kit/http';
import { resolveAccount } from '../../entrants/callsigns.js';
import { auth } from '../../identity.js';
import { entrantView, nextFor } from '../../public/entrant.js';
import { archivedSchemeView, hallOfFameView } from '../../public/hall-of-fame.js';
import type { WorkerEnv } from '../../env.js';
import { boardView } from '../../public/boards.js';
import { cachedJson, publicJson } from '../../public/cache.js';
import { boardVersionStmt, contestVersionStmt, SITE_VERSION_SQL } from '../../public/versions.js';
import { activityView, changelogView, contestView, homeView, rulesView, secretsView } from '../../public/contest.js';
import { REVEALED_SECRETS_SQL } from '../../contests/secrets.js';
import { createD1RefStore } from '../../refdata/d1-store.js';
import { cardsView } from '../../public/bingo.js';
import { codes } from '../errors.js';
import { SHOWING_SQL } from '../../wrapped/view.js';
import { RULES_TEXT_VERSION } from '@worked-all/rules-engine';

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
  return serve(
    c,
    `board:${id}:${b}`,
    boardVersionStmt(c.env.DB, id, c.now),
    () => boardView(c.env.DB, id, b, c.now, createD1RefStore(c.env.DB)),
    'No such leaderboard.',
  );
}

const contestId = (c: RequestContext<WorkerEnv>) => {
  const id = c.params.id!;
  if (!ID.test(id)) throw codes.fail('NOT_FOUND', 'No such contest.');
  return id;
};

async function home(c: RequestContext<WorkerEnv>): Promise<Response> {
  // The hour is part of the version: "taking uploads" changes when uploads close. 029: so is the
  // Year on the Air edition showing, for the banner.
  const version = c.env.DB.prepare(
    `SELECT (${SITE_VERSION_SQL}) || '|' || ?1 || '|' || COALESCE((SELECT year || ':' || published_at FROM (${SHOWING_SQL})), '') AS v`,
  ).bind(Math.floor(c.now / 3600));
  return serve(c, 'home', version, () => homeView(c.env.DB, c.now), 'Not found.');
}

async function contest(c: RequestContext<WorkerEnv>): Promise<Response> {
  const id = contestId(c);
  // 011: the hour is part of the version, because the period in progress changes with time.
  const version = c.env.DB.prepare(
    `SELECT c.rules_hash || ':' || c.status || ':' || c.updated_at || ':' || COALESCE(v.scores_version, 0) || '|' || ?2 AS v
       FROM contests c LEFT JOIN contest_versions v ON v.contest_id = c.id WHERE c.id = ?1`,
  ).bind(id, Math.floor(c.now / 3600));
  return serve(c, `contest:${id}`, version, () => contestView(c.env.DB, id, c.now), 'No such contest.');
}

/** 011: whether uploads have closed, in a cache version, so a Bingo seed appears with the first request after the close. */
const REVEALED_SQL = "CASE WHEN ?2 >= c.uploads_close_at THEN 'revealed' ELSE 'secret' END";

async function cards(c: RequestContext<WorkerEnv>): Promise<Response> {
  const id = contestId(c);
  const version = c.env.DB.prepare(
    `SELECT c.rules_hash || ':' || c.status || ':' || ${REVEALED_SQL} || ':' || COALESCE((SELECT fingerprint FROM contest_seeds WHERE contest_id = c.id), '') AS v
       FROM contests c WHERE c.id = ?1`,
  ).bind(id, c.now);
  return serve(c, `cards:${id}`, version, () => cardsView(c.env.DB, id, c.now), 'This contest has no Bingo cards.');
}

async function rules(c: RequestContext<WorkerEnv>): Promise<Response> {
  const id = contestId(c);
  const version = c.env.DB.prepare(
    `SELECT c.rules_hash || ':' || COALESCE((SELECT group_concat(version, ',') FROM (SELECT version FROM contest_refdata_applied WHERE contest_id = c.id ORDER BY id)), '')
            || ':' || ${REVEALED_SQL} || ':' || COALESCE((SELECT fingerprint FROM contest_seeds WHERE contest_id = c.id), '')
            || ':' || ${REVEALED_SECRETS_SQL}
            || ':' || COALESCE((SELECT max(id) FROM contest_amendments WHERE contest_id = c.id), 0) || ':t' || ?3 AS v
       FROM contests c WHERE c.id = ?1`,
  ).bind(id, c.now, RULES_TEXT_VERSION);
  return serve(c, `rules:${id}`, version, () => rulesView(c.env.DB, createD1RefStore(c.env.DB), id, c.now), 'No such contest.');
}

/** 023 (ADR-0024): the secret-bonus verifier's data; its version counts the revealed scopes. */
async function secrets(c: RequestContext<WorkerEnv>): Promise<Response> {
  const id = contestId(c);
  const version = c.env.DB.prepare(`SELECT c.rules_hash || ':' || c.status || ':' || ${REVEALED_SECRETS_SQL} AS v FROM contests c WHERE c.id = ?1`).bind(
    id,
    c.now,
  );
  return serve(c, `secrets:${id}`, version, () => secretsView(c.env.DB, id, c.now), 'This contest has no secret bonuses.');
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
  try {
    return await serve(
      c,
      `entrant:${id}:${call}`,
      contestVersionStmt(c.env.DB, id),
      () => entrantView(c.env.DB, createD1RefStore(c.env.DB), id, call, c.now),
      'Not entered in this contest.',
    );
  } catch (e) {
    // 040 (research R7): a link under an approved alias (an old primary, say) is sent on to the
    // primary's page, as wrapped does. Looked up only on a miss, so pages that exist cost nothing more.
    if (!(e instanceof HttpError) || e.code !== 'NOT_FOUND') throw e;
    const account = await resolveAccount(c.env.DB, call);
    if (!account?.viaAlias || account.status === 'deleted') throw e;
    return jsonResponse({ redirect: account.callsign }, { headers: { 'Cache-Control': 'no-store' } });
  }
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
  return serve(c, 'hof', version, () => hallOfFameView(c.env.DB, createD1RefStore(c.env.DB), c.now), 'Not found.');
}

async function archived(c: RequestContext<WorkerEnv>): Promise<Response> {
  const id = c.params.id!;
  if (!/^[a-z0-9-]{3,40}$/.test(id)) throw codes.fail('NOT_FOUND', 'No such scheme.');
  const version = c.env.DB.prepare(`SELECT (${SITE_VERSION_SQL}) AS v`);
  return serve(c, `hof:${id}`, version, () => archivedSchemeView(c.env.DB, createD1RefStore(c.env.DB), id), 'No such scheme.');
}

export function registerPublicRoutes(router: Router<WorkerEnv>): void {
  router.get('/hall-of-fame', hallOfFame);
  router.get('/hall-of-fame/:id', archived);
  router.get('/contests/:id/entrants/:callsign', entrant);
  router.get('/contests/:id/me/next', next);
  router.get('/home', home);
  router.get('/contests/:id', contest);
  router.get('/contests/:id/rules', rules);
  router.get('/contests/:id/cards', cards);
  router.get('/contests/:id/secrets', secrets);
  router.get('/contests/:id/changelog', changelog);
  router.get('/contests/:id/activity', activity);
  router.get('/contests/:id/boards/:board', board);
}

export { serve, ID };
