/** The `/api/v1` application: the kit's router and handler with Worked All's routes (004). */
import { createApiHandler, Router } from '@sdarc/radio-kit/http';
import type { WorkerEnv } from '../env.js';
import { TEST_CLOCK_HEADER } from '../identity.js';
import { registerAuthRoutes } from './routes/auth.js';
import { registerClubRoutes } from './routes/club.js';
import { registerConfigRoutes } from './routes/config.js';
import { registerContactRoutes } from './routes/contacts.js';
import { registerContestRoutes } from './routes/contests.js';
import { registerDownloadRoutes } from './routes/downloads.js';
import { registerHealthRoutes } from './routes/health.js';
import { registerImportRoutes } from './routes/imports.js';
import { registerPlaygroundRoutes } from './routes/playground.js';
import { registerMeRoutes } from './routes/me.js';
import { registerAvatarRoutes } from './routes/avatars.js';
import { registerPublicRoutes } from './routes/public.js';
import { registerQrzRoutes } from './routes/qrz.js';
import { registerWrappedRoutes } from './routes/wrapped.js';
import { registerResultsRoutes } from './routes/results.js';
import { registerCertificateRoutes } from './routes/certificates.js';
import { registerRefdataRoutes } from './routes/refdata.js';
import { registerScoringRoutes } from './routes/scoring.js';
import { registerOrganiserRoutes } from './routes/organiser.js';

export const API_PREFIX = '/api/v1';
export { MAX_BODY_BYTES } from './limits.js';

/** Every route of the API. Route modules never import this file. */
export function buildRouter(): Router<WorkerEnv> {
  const router = new Router<WorkerEnv>();
  for (const register of [
    registerHealthRoutes,
    registerConfigRoutes,
    registerClubRoutes,
    registerAuthRoutes,
    registerMeRoutes,
    registerContestRoutes,
    registerImportRoutes,
    registerScoringRoutes,
    registerRefdataRoutes,
    registerContactRoutes,
    registerPublicRoutes,
    registerResultsRoutes,
    registerCertificateRoutes,
    registerPlaygroundRoutes,
    registerOrganiserRoutes,
    registerAvatarRoutes,
    registerWrappedRoutes,
    registerQrzRoutes,
    registerDownloadRoutes,
  ])
    register(router);
  return router;
}

let handler: ((request: Request, env: WorkerEnv, ctx: ExecutionContext) => Promise<Response>) | null = null;
export function handleApi(request: Request, env: WorkerEnv, ctx: ExecutionContext): Promise<Response> {
  handler ??= createApiHandler<WorkerEnv>({ prefix: API_PREFIX, router: buildRouter(), testClockHeader: TEST_CLOCK_HEADER });
  return handler(request, env, ctx);
}
