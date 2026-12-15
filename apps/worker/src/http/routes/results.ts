/**
 * Public results endpoints (007 US4; contracts/http-api.md). Served from 006's versioned cache;
 * finalising and corrections bump the contest's version. Results that aren't published yet answer
 * RESULTS_NOT_PUBLISHED with the contest's status and uploads-close time, so the page can say why.
 */
import type { RequestContext, Router } from '@sdarc/radio-kit/http';
import type { WorkerEnv } from '../../env.js';
import { contestVersionStmt } from '../../public/versions.js';
import { resultsBoardView, resultsState, resultsView } from '../../public/results.js';
import { createD1RefStore } from '../../refdata/d1-store.js';
import { codes } from '../errors.js';
import { ID, serve } from './public.js';

async function published(c: RequestContext<WorkerEnv>) {
  const id = c.params.id!;
  if (!ID.test(id)) throw codes.fail('NOT_FOUND', 'No such contest.');
  const s = await resultsState(c.env.DB, id);
  if (!s) throw codes.fail('NOT_FOUND', 'No such contest.');
  if (!s.published) throw codes.fail('RESULTS_NOT_PUBLISHED', 'The results are not published yet.', { status: s.status, uploadsCloseAt: s.uploadsCloseAt });
  return { id, s };
}

const revisionOf = (raw: string | null | undefined): number | undefined => {
  if (raw === null || raw === undefined || raw === '') return undefined;
  if (!/^\d{1,2}$/.test(raw)) throw codes.fail('NOT_FOUND', 'No such revision.');
  return Number(raw);
};

async function results(c: RequestContext<WorkerEnv>): Promise<Response> {
  const { id, s } = await published(c);
  return serve(c, `results:${id}`, contestVersionStmt(c.env.DB, id), () => resultsView(c.env.DB, id, s.contest, s.title, s.status), 'No such results.');
}

async function revision(c: RequestContext<WorkerEnv>): Promise<Response> {
  const { id, s } = await published(c);
  const n = revisionOf(c.params.n);
  return serve(
    c,
    `results:${id}:r${n}`,
    contestVersionStmt(c.env.DB, id),
    () => resultsView(c.env.DB, id, s.contest, s.title, s.status, n),
    'No such revision.',
  );
}

async function board(c: RequestContext<WorkerEnv>): Promise<Response> {
  const { id, s } = await published(c);
  const b = c.params.board!;
  if (!ID.test(b)) throw codes.fail('NOT_FOUND', 'No such leaderboard.');
  const n = revisionOf(new URL(c.request.url).searchParams.get('revision'));
  return serve(
    c,
    `results-board:${id}:${b}:r${n ?? 'current'}`,
    contestVersionStmt(c.env.DB, id),
    () => resultsBoardView(c.env.DB, id, s.contest, b, n, createD1RefStore(c.env.DB)),
    'No such leaderboard or revision.',
  );
}

export function registerResultsRoutes(router: Router<WorkerEnv>): void {
  router.get('/contests/:id/results', results);
  router.get('/contests/:id/results/revisions/:n', revision);
  router.get('/contests/:id/results/boards/:board', board);
}
