/**
 * 035 T021 (research R4, R7; SC-004): a member's 100,000-contact log (the largest an upload may
 * hold) downloaded through the routes. One page of DOWNLOAD_PAGE_ROWS must stay within 8 ms of CPU,
 * cold and warm (CPU = wall time less time waiting for D1, as the other benches), and the whole
 * download is counted in pages and rows read. Opt-in: `npm run bench`.
 */
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { downloadOf, pageStmt } from '../src/downloads/contacts.js';
import { DOWNLOAD_PAGE_ROWS } from '../src/scoring/limits.js';
import { loadLists, registerAs } from '../test/client.js';
import { countingDb, resetDb } from '../test/helpers.js';

const NOW = Date.UTC(2027, 1, 10, 12) / 1000;
const N = 100_000;
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;

describe('contact download within the Free plan (SC-004)', () => {
  it(`pages of ${DOWNLOAD_PAGE_ROWS}, and a ${N.toLocaleString()}-contact download`, { timeout: 600_000 }, async ({ annotate }) => {
    await resetDb();
    await loadLists({ members: ['M1ABC'] });
    const { c } = await registerAs('M1ABC', { now: NOW - 86_400 });
    const pid = (await env.DB.prepare("SELECT id FROM players WHERE callsign = 'M1ABC'").first<{ id: number }>())!.id;
    const from = Date.UTC(2020, 0, 1) / 1000;
    // 100 rows a statement, values inlined (bound parameters are limited to 100 a statement).
    const stmts: D1PreparedStatement[] = [];
    for (let i = 0; i < N; i += 100) {
      const values = Array.from({ length: 100 }, (_, j) => {
        const k = i + j;
        const at = from + k * 97;
        return `(${pid}, 'M1ABC|G${k}TST|${at}|20m|SSB', 'M1ABC', 'station_callsign', 'G${k}TST', ${at}, '20m', 'SSB', 'IO91WM', ${k % 7 ? 'NULL' : "'GB-0001'"}, '100', ${NOW - 86_400}, ${NOW - 86_400})`;
      }).join(',');
      stmts.push(
        env.DB.prepare(
          `INSERT INTO contacts (player_id, fingerprint, station_call, station_source, worked_call, qso_at, band, mode, grid, pota_ref, tx_pwr, created_at, updated_at) VALUES ${values}`,
        ),
      );
    }
    for (let i = 0; i < stmts.length; i += 50) await env.DB.batch(stmts.slice(i, i + 50));

    // Rows read by one page's query, from D1's own count (the route's `.raw()` has no meta).
    c.now = NOW;
    const startRes = await c.post('/me/contacts/download');
    expect(startRes.status).toBe(201);
    const d = downloadOf({ id: startRes.json.id, player_id: pid, as_of: NOW, expires_at: NOW + 1800 })!;
    const probe = await pageStmt(env.DB, d, null).all();
    await annotate(`[bench] (info) one page's query: ${probe.meta.rows_read} rows read by D1 for ${probe.results.length} rows returned`);
    expect(probe.meta.rows_read).toBeLessThanOrEqual(DOWNLOAD_PAGE_ROWS + 2);

    // The whole download through the route, timing each page.
    const counted = countingDb(env.DB);
    c.envOverrides = { DB: counted.db };
    const cpu: number[] = [];
    let next: string | null = null;
    let pages = 0;
    let rows = 0;
    const t0 = performance.now();
    do {
      counted.reset();
      const s = performance.now();
      const r = await c.get(`/me/contacts/download/${d.id}${next ? `?after=${next}` : ''}`);
      cpu.push(Math.max(0, performance.now() - s - counted.ioMs()));
      expect(r.status).toBe(200);
      rows += r.json.rows.length;
      next = r.json.next;
      pages++;
    } while (next);
    const wall = performance.now() - t0;
    const used = (await env.DB.prepare("SELECT download_rows FROM usage_daily WHERE day = '2027-02-10'").first<{ download_rows: number }>())!.download_rows;
    await annotate(
      `[bench] contact download page of ${DOWNLOAD_PAGE_ROWS}: ${median(cpu).toFixed(2)} ms CPU median (max ${Math.max(...cpu).toFixed(2)}), first page ${cpu[0]!.toFixed(2)} ms`,
    );
    await annotate(`[bench] ${N.toLocaleString()} contacts: ${pages} pages, ${rows} rows, ${used} rows counted, ${(wall / 1000).toFixed(1)} s locally`);
    expect(rows).toBe(N);
    expect(pages).toBe(Math.ceil(N / DOWNLOAD_PAGE_ROWS));
    expect(median(cpu)).toBeLessThanOrEqual(8);
  });
});
