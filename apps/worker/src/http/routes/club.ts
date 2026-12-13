/**
 * `GET /club/logo` (021 contracts/api.md): the club's logo as raw bytes from the site's own address.
 * Kept a year when asked for by its current version (`?v=`, as `/config` gives it), otherwise five
 * minutes. 404 when none is set or the stored value no longer passes the kit's checks (FR-021).
 */
import { API_SECURITY_HEADERS, type RequestContext, type Router } from '@sdarc/radio-kit/http';
import type { WorkerEnv } from '../../env.js';
import { loadClubLogo } from '../../settings.js';
import { codes } from '../errors.js';

async function logo(c: RequestContext<WorkerEnv>): Promise<Response> {
  const found = await loadClubLogo(c.env.DB);
  if (!found) throw codes.fail('NOT_FOUND', 'No club logo is set.');
  const versioned = c.url.searchParams.get('v') === String(found.version);
  const { type, bytes } = found.check;
  return new Response(c.request.method === 'HEAD' ? null : bytes, {
    headers: {
      ...API_SECURITY_HEADERS,
      'Content-Type': type,
      'Content-Length': String(bytes.length),
      'Cache-Control': versioned ? 'public, max-age=31536000, immutable' : 'public, max-age=300',
      // 031: the weekly newsletter shows the logo in webmail, a different origin; it is public anyway.
      'Cross-Origin-Resource-Policy': 'cross-origin',
    },
  });
}

export function registerClubRoutes(router: Router<WorkerEnv>): void {
  router.get('/club/logo', logo);
}
