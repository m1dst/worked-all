/** `GET /config`: what the site needs before anyone signs in (004 contracts/http-api.md; 021 adds the branding; 033 the music; 037 the home notice; 041 the analytics token). */
import { jsonResponse, type RequestContext, type Router } from '@sdarc/radio-kit/http';
import type { WorkerEnv } from '../../env.js';
import { loadSettings, noticeShowing } from '../../settings.js';

async function config(c: RequestContext<WorkerEnv>): Promise<Response> {
  const s = await loadSettings(c.env.DB);
  return jsonResponse({
    clubName: s.clubName,
    registrationMode: s.registrationMode,
    ...(c.env.TURNSTILE_SECRET_KEY && s.turnstileSiteKey ? { turnstileSiteKey: s.turnstileSiteKey } : {}),
    ...(s.analyticsToken ? { analyticsToken: s.analyticsToken } : {}),
    clubUrl: s.clubUrl,
    clubLogoUrl: s.clubLogoVersion === null ? null : `/api/v1/club/logo?v=${s.clubLogoVersion}`,
    clubInvite: s.clubInvite,
    sourceUrl: s.sourceUrl,
    // 033: the Year on the Air soundtrack, for the story player and the Help page's credit.
    // 037: the home notice while it shows; its last day is decided here, by the Worker's clock, and not sent.
    notice: s.notice && noticeShowing(s.notice, c.now) ? { title: s.notice.title, text: s.notice.text, url: s.notice.url, linkText: s.notice.linkText } : null,
    music: s.music && { url: `/api/v1/wrapped/music?v=${s.music.version}`, title: s.music.title, artist: s.music.artist, licence: s.music.licence },
  });
}

export function registerConfigRoutes(router: Router<WorkerEnv>): void {
  router.get('/config', config);
}
