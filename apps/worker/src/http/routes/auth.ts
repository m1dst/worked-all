/** `/auth/*`: radio-kit's access-key sign-in with Worked All's identity and policy (004 US1, US4). */
import type { Router } from '@sdarc/radio-kit/http';
import type { WorkerEnv } from '../../env.js';
import { auth } from '../../identity.js';

export function registerAuthRoutes(router: Router<WorkerEnv>): void {
  router.post('/auth/register', auth.register);
  router.post('/auth/login', auth.login);
  router.post('/auth/logout', auth.logout);
  router.post('/auth/rotate-key', auth.rotateKey);
  router.post('/auth/recover', auth.recover);
  router.get('/auth/me', auth.me);
}
