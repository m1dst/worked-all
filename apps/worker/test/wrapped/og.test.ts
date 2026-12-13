/** 029 T028 (US4, FR-015a, contracts/http.md "HTML for /wrapped/*"): link previews and the preview picture. */
import { createExecutionContext, env, waitOnExecutionContext } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import worker from '../../src/index.js';
import type { WorkerEnv } from '../../src/env.js';
import { client, setSetting } from '../client.js';
import { countingDb, resetDb } from '../helpers.js';

const db = () => env.DB;
const INDEX = '<!doctype html><html><head><meta charset="utf-8"><title>Worked All</title></head><body><div id="root"></div></body></html>';
const ASSETS = { fetch: async () => new Response(INDEX, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'X-From-Assets': '1' } }) };

async function page(path: string, database: D1Database = db()): Promise<{ status: number; html: string; headers: Headers }> {
  const ctx = createExecutionContext();
  const res = await worker.fetch(
    new Request(`https://wa.test${path}`) as Request<unknown, IncomingRequestCfProperties>,
    { ...(env as unknown as WorkerEnv), DB: database, ASSETS } as unknown as WorkerEnv,
    ctx,
  );
  await waitOnExecutionContext(ctx);
  return { status: res.status, html: await res.text(), headers: res.headers };
}
const meta = (html: string, key: string) => new RegExp(`<meta (?:property|name)="${key}" content="([^"]*)"`).exec(html)?.[1];
const title = (html: string) => /<title>([^<]*)<\/title>/.exec(html)?.[1];

async function seed(choice = 'public', png = true) {
  await db().batch([
    db().prepare("INSERT INTO players (id, callsign, status, wrapped_choice, created_at, updated_at) VALUES (1, 'G4WRA', 'active', ?1, 0, 0)").bind(choice),
    db().prepare("INSERT INTO player_aliases (player_id, callsign, status, created_at) VALUES (1, 'M0WRA', 'approved', 0)"),
    db()
      .prepare(
        "INSERT INTO wrapped_years (year, period_from, period_to, country_version, published_at, showing, members, og_png, og_version) VALUES (2026, 1, 2, 'c', 1000, 1, 1, ?1, 4)",
      )
      .bind(png ? new Uint8Array([137, 80, 78, 71]) : null),
    db().prepare("INSERT INTO wrapped_members (year, player_id, figures_json) VALUES (2026, 1, '{}')"),
  ]);
}

describe('the served page for /wrapped/*', () => {
  beforeEach(async () => {
    await resetDb();
    await setSetting('club.name', 'Example & "Friends" Club');
  });

  it("a public member's link: their title, description, picture, address, type and card", async () => {
    await seed();
    const r = await page('/wrapped/2026/g4wra');
    expect(r.status).toBe(200);
    expect(r.headers.get('X-From-Assets')).toBe('1');
    expect(title(r.html)).toBe("G4WRA's 2026 on the air");
    expect(meta(r.html, 'og:title')).toBe("G4WRA's 2026 on the air");
    expect(meta(r.html, 'og:description')).toBe("Example &amp; &quot;Friends&quot; Club's Year on the Air: the contacts G4WRA made in the club's schemes");
    expect(meta(r.html, 'og:image')).toBe('https://wa.test/api/v1/wrapped/2026/preview.png?v=4');
    expect(meta(r.html, 'og:url')).toBe('https://wa.test/wrapped/2026/g4wra');
    expect(meta(r.html, 'og:type')).toBe('website');
    expect(meta(r.html, 'twitter:card')).toBe('summary_large_image');
    expect(r.html).toContain('<div id="root"></div>');
  });

  it("an approved alias gets the member's title", async () => {
    await seed();
    expect(title((await page('/wrapped/2026/M0WRA')).html)).toBe("G4WRA's 2026 on the air");
  });

  it("private and unknown callsigns, and the club's page, get the club's title", async () => {
    await seed('private');
    const generic = 'Example &amp; "Friends" Club\'s 2026 on the air';
    for (const path of ['/wrapped/2026/G4WRA', '/wrapped/2026/G4ZZZ', '/wrapped/2026']) {
      const r = await page(path);
      expect(title(r.html), path).toBe(generic);
      expect(meta(r.html, 'og:description'), path).toBe("Example &amp; &quot;Friends&quot; Club's Year on the Air");
      expect(meta(r.html, 'og:image'), path).toBe('https://wa.test/api/v1/wrapped/2026/preview.png?v=4');
    }
  });

  it('leaves the picture out when there is none, and tolerates a malformed path', async () => {
    await seed('public', false);
    expect(meta((await page('/wrapped/2026/G4WRA')).html, 'og:image')).toBeUndefined();
    const odd = await page('/wrapped/<script>/x');
    expect(odd.status).toBe(200);
    expect(odd.html).not.toContain('<script>');
  });

  it('reads the database once', async () => {
    await seed();
    const c = countingDb(db());
    await page('/wrapped/2026/G4WRA', c.db);
    expect(c.queries()).toBe(1);
  });
});

describe('GET /api/v1/wrapped/:year/preview.png', () => {
  beforeEach(() => resetDb());

  it('serves the picture, immutable when the version matches', async () => {
    await seed();
    const r = await client().raw('GET', '/wrapped/2026/preview.png?v=4');
    expect(r.status).toBe(200);
    expect(r.headers.get('Content-Type')).toBe('image/png');
    expect(r.headers.get('Cache-Control')).toBe('public, max-age=31536000, immutable');
    expect([...r.bytes]).toEqual([137, 80, 78, 71]);
    expect((await client().raw('GET', '/wrapped/2026/preview.png?v=3')).headers.get('Cache-Control')).toBe('public, max-age=300');
  });

  it('404 when there is no picture or no edition showing', async () => {
    await seed('public', false);
    expect((await client().raw('GET', '/wrapped/2026/preview.png')).status).toBe(404);
    expect((await client().raw('GET', '/wrapped/2031/preview.png')).status).toBe(404);
  });
});
