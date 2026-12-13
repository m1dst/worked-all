/**
 * 029 (FR-015a, contracts/http.md "HTML for /wrapped/*"): the SPA's page for a Year on the Air
 * link, with the title and Open Graph tags that chat apps show. One statement; nothing drawn here
 * (the edition's preview picture is made once, at publish).
 */
import type { WorkerEnv } from '../env.js';

const PATH = /^\/wrapped\/(\d{4})(?:\/([A-Za-z0-9/]{3,20}))?\/?$/;

const escapeAttr = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const clubName = (json: string | null): string => {
  try {
    const v = json ? (JSON.parse(json) as unknown) : null;
    return typeof v === 'string' && v ? v : 'The club';
  } catch {
    return 'The club';
  }
};

interface Row {
  og_version: number | null;
  has_png: number | null;
  club: string | null;
  member: string | null;
}

/** What a link's preview says: the member's when their story is public, otherwise the club's. */
export async function previewFor(db: D1Database, origin: string, pathname: string) {
  const m = PATH.exec(pathname);
  if (!m) return null;
  const year = Number(m[1]);
  const call = m[2]?.toUpperCase() ?? '';
  const r = await db
    .prepare(
      `SELECT y.og_version, (y.og_png IS NOT NULL) AS has_png,
              (SELECT value_json FROM settings WHERE key = 'club.name') AS club,
              (SELECT p.callsign FROM players p JOIN wrapped_members wm ON wm.player_id = p.id AND wm.year = y.year
                WHERE p.status = 'active' AND p.wrapped_choice = 'public'
                  AND p.id = (SELECT id FROM players WHERE callsign = ?2
                              UNION ALL SELECT player_id FROM player_aliases WHERE callsign = ?2 AND status = 'approved' LIMIT 1)) AS member
         FROM (SELECT ?1 AS yr) q LEFT JOIN wrapped_years y ON y.year = q.yr AND y.showing = 1`,
    )
    .bind(year, call)
    .first<Row>();
  const club = clubName(r?.club ?? null);
  const member = r?.member ?? null;
  return {
    title: member ? `${member}'s ${year} on the air` : `${club}'s ${year} on the air`,
    description: member ? `${club}'s Year on the Air: the contacts ${member} made in the club's schemes` : `${club}'s Year on the Air`,
    image: r?.has_png ? `${origin}/api/v1/wrapped/${year}/preview.png?v=${r.og_version}` : null,
    url: `${origin}${pathname}`,
  };
}

/** Serves the SPA's index.html for `/wrapped/*` with the preview tags in its head. */
export async function wrappedPage(request: Request, env: WorkerEnv): Promise<Response> {
  const res = await env.ASSETS!.fetch(request);
  if (!res.ok || !(res.headers.get('Content-Type') ?? '').includes('text/html')) return res;
  const url = new URL(request.url);
  const p = await previewFor(env.DB, url.origin, url.pathname);
  if (!p) return res;
  const tags = [
    ['property', 'og:title', p.title],
    ['property', 'og:description', p.description],
    ...(p.image ? [['property', 'og:image', p.image]] : []),
    ['property', 'og:url', p.url],
    ['property', 'og:type', 'website'],
    ['name', 'twitter:card', 'summary_large_image'],
  ]
    .map(([k, n, v]) => `<meta ${k}="${n}" content="${escapeAttr(v!)}">`)
    .join('');
  return new HTMLRewriter()
    .on('title', { element: (e) => void e.setInnerContent(p.title) })
    .on('head', { element: (e) => void e.append(tags, { html: true }) })
    .transform(res);
}
