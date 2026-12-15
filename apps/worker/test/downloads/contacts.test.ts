/** 035 T013, T022, T027: a member's whole log for an ADIF download (contracts/http.md; research R4–R8). */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { addOrganiser } from '../../src/organisers/role.js';
import { client, DAY, loadLists, registerAs, type Client } from '../client.js';
import { resetDb } from '../helpers.js';

const NOW = Date.UTC(2027, 1, 10, 12) / 1000;
const HOUR = 3600;
const db = () => env.DB;
const sql = (q: string, ...b: unknown[]) =>
  db()
    .prepare(q)
    .bind(...b)
    .run();

let c: Client;
let pid: number;

/** Contacts for `player`, `n` of them, one a minute from `from`; `same` of them share one instant. */
async function addContacts(player: number, n: number, opts: { from?: number; createdAt?: number; prefix?: string; same?: number } = {}) {
  const from = opts.from ?? Date.UTC(2026, 0, 1) / 1000;
  const rows: unknown[][] = [];
  for (let i = 0; i < n; i++) {
    const at = opts.same && i < opts.same ? from : from + i * 60;
    const call = `${opts.prefix ?? 'DL'}${i}TST`;
    rows.push([player, `M1ABC|${call}|${at}|20m|CW`, call, at, opts.createdAt ?? NOW - DAY]);
  }
  for (let i = 0; i < rows.length; i += 50)
    await db().batch(
      rows.slice(i, i + 50).map((r) =>
        db()
          .prepare(
            "INSERT INTO contacts (player_id, fingerprint, station_call, station_source, worked_call, qso_at, band, mode, created_at, updated_at) VALUES (?1, ?2, 'M1ABC', 'station_callsign', ?3, ?4, '20m', 'CW', ?5, ?5)",
          )
          .bind(...r),
      ),
    );
}

async function start(who: Client = c) {
  return who.post('/me/contacts/download');
}

/** Every page of a started download: the rows and the number of pages. */
async function all(id: string, who: Client = c) {
  const rows: unknown[][] = [];
  let next: string | null = null;
  let pages = 0;
  do {
    const r = await who.get(`/me/contacts/download/${id}${next ? `?after=${next}` : ''}`);
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    rows.push(...r.json.rows);
    next = r.json.next;
    pages++;
  } while (next);
  return { rows, pages };
}

const audit = async (action: string) =>
  (await db().prepare('SELECT actor, action, target, reason, detail_json FROM audit_log WHERE action = ?1').bind(action).all()).results;

beforeEach(async () => {
  await resetDb();
  await loadLists({ members: ['M1ABC', 'G4WRA', 'G4OED'] });
  ({ c } = await registerAs('M1ABC', { now: NOW - DAY }));
  c.now = NOW;
  pid = (await db().prepare("SELECT id FROM players WHERE callsign = 'M1ABC'").first<{ id: number }>())!.id;
});

describe('POST /me/contacts/download (US1)', () => {
  it('needs a session and the same origin', async () => {
    expect((await client({ now: NOW }).post('/me/contacts/download')).json.error.code).toBe('UNAUTHENTICATED');
    expect((await c.req('POST', '/me/contacts/download', {}, { Origin: 'https://evil.test' })).json.error.code).toBe('CSRF_REJECTED');
  });

  it('starts a download: the span, a row and an audit entry', async () => {
    await addContacts(pid, 3);
    const r = await start();
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    expect(r.headers.get('Cache-Control')).toBe('no-store');
    expect(r.json).toMatchObject({
      callsign: 'M1ABC',
      asOf: '2027-02-10T12:00:00Z',
      expiresAt: '2027-02-10T12:30:00Z',
      first: '2026-01-01T00:00:00Z',
      last: '2026-01-01T00:02:00Z',
    });
    expect(r.json.id).toMatch(/^[A-Za-z0-9_-]{22}$/);
    const row = await db().prepare('SELECT player_id, as_of, started_at, expires_at FROM contact_downloads WHERE id = ?1').bind(r.json.id).first();
    expect(row).toEqual({ player_id: pid, as_of: NOW, started_at: NOW, expires_at: NOW + 1800 });
    expect(await audit('entrant.contacts_download')).toEqual([
      {
        actor: `entrant:${pid}`,
        action: 'entrant.contacts_download',
        target: 'M1ABC',
        reason: null,
        detail_json: JSON.stringify({ id: r.json.id, asOf: NOW }),
      },
    ]);
  });

  it('lets a suspended member download their own log', async () => {
    await addContacts(pid, 1);
    await sql("UPDATE players SET status = 'suspended' WHERE id = ?1", pid);
    expect((await start()).status).toBe(201);
  });

  it('with no contacts: nothing to download, and nothing is spent', async () => {
    const r = await start();
    expect(r.status).toBe(201);
    expect(r.json).toMatchObject({ id: null, first: null, last: null });
    expect((await db().prepare('SELECT COUNT(*) AS n FROM contact_downloads').first<{ n: number }>())!.n).toBe(0);
    expect(await audit('entrant.contacts_download')).toEqual([]);
    expect((await db().prepare("SELECT COUNT(*) AS n FROM rate_limits WHERE bucket LIKE 'contact-download%'").first<{ n: number }>())!.n).toBe(0);
  });
});

describe('GET /me/contacts/download/:id (US1)', () => {
  it('pages 2,500 contacts as 1,000, 1,000 and 500, oldest first, as arrays', async () => {
    await addContacts(pid, 2500);
    const { id } = (await start()).json;
    const p1 = await c.get(`/me/contacts/download/${id}`);
    expect(p1.status).toBe(200);
    expect(p1.headers.get('Cache-Control')).toBe('no-store');
    expect(p1.json.columns.slice(0, 4)).toEqual(['worked_call', 'station_call', 'operator', 'qso_at']);
    expect(p1.json.columns).toHaveLength(25);
    expect(p1.json.rows).toHaveLength(1000);
    expect(p1.json.rows[0].slice(0, 4)).toEqual(['DL0TST', 'M1ABC', null, Date.UTC(2026, 0, 1) / 1000]);
    const p2 = await c.get(`/me/contacts/download/${id}?after=${p1.json.next}`);
    expect(p2.json.rows).toHaveLength(1000);
    const p3 = await c.get(`/me/contacts/download/${id}?after=${p2.json.next}`);
    expect(p3.json.rows).toHaveLength(500);
    expect(p3.json.next).toBeNull();
    const times = [...p1.json.rows, ...p2.json.rows, ...p3.json.rows].map((r: unknown[]) => r[3] as number);
    expect(times).toEqual([...times].sort((a, b) => a - b));
    const row = await db().prepare('SELECT pages, rows_sent, finished_at FROM contact_downloads WHERE id = ?1').bind(id).first();
    expect(row).toEqual({ pages: 3, rows_sent: 2500, finished_at: NOW });
  });

  it('neither repeats nor drops contacts that share a time across a page boundary', async () => {
    await addContacts(pid, 1003, { same: 5, from: Date.UTC(2026, 0, 1) / 1000 });
    // Five at the first instant, and the page boundary falls among later ties too: add four at one later instant.
    await addContacts(pid, 4, { same: 4, from: Date.UTC(2026, 0, 1) / 1000 + 995 * 60, prefix: 'F' });
    const { id } = (await start()).json;
    const { rows, pages } = await all(id);
    expect(pages).toBe(2);
    const calls = rows.map((r) => r[0]);
    expect(new Set(calls).size).toBe(1007);
    expect(calls).toHaveLength(1007);
  });

  it('freezes the set at the start: later contacts are left out, re-sent ones appear once', async () => {
    await addContacts(pid, 10);
    const { id } = (await start()).json;
    await addContacts(pid, 2, { prefix: 'LATE', createdAt: NOW + 1 });
    // A re-sent contact keeps its created_at (the upsert only touches updated_at).
    await sql("UPDATE contacts SET updated_at = ?1 WHERE player_id = ?2 AND worked_call = 'DL3TST'", NOW + 1, pid);
    const { rows } = await all(id);
    expect(rows.map((r) => r[0])).toEqual(Array.from({ length: 10 }, (_, i) => `DL${i}TST`));
  });

  it("never serves another member's download, an expired one or a bad cursor", async () => {
    await addContacts(pid, 3);
    const { id } = (await start()).json;
    const { c: other } = await registerAs('G4WRA', { now: NOW });
    expect((await other.get(`/me/contacts/download/${id}`)).json.error.code).toBe('NOT_FOUND');
    expect((await client({ now: NOW }).get(`/me/contacts/download/${id}`)).json.error.code).toBe('UNAUTHENTICATED');
    expect((await c.get('/me/contacts/download/nope')).json.error.code).toBe('NOT_FOUND');
    expect((await c.get(`/me/contacts/download/${id}?after=!!`)).json.error.code).toBe('VALIDATION_FAILED');
    c.now = NOW + 1801;
    expect((await c.get(`/me/contacts/download/${id}`)).json.error.code).toBe('NOT_FOUND');
  });

  it('carries every stored detail, custom values included', async () => {
    await sql(
      `INSERT INTO contacts (player_id, fingerprint, station_call, station_source, operator, worked_call, qso_at, band, band_rx, mode, submode, grid, my_grid,
         prop_mode, sat_name, pota_ref, sota_ref, wwff_ref, iota, sig, sig_info, state, cnty, tx_pwr, my_pota_ref, my_sota_ref, my_wwff_ref, custom_json, created_at, updated_at)
       VALUES (?1, 'fp', 'M1ABC', 'operator', 'M1ABC', 'DL1TST', 100, '2m', '70cm', 'SSB', 'USB', 'JO62', 'IO91',
         'SAT', 'QO-100', 'DE-0001', 'DM/BW-001', 'DLFF-0001', 'EU-005', 'WWFF', 'DLFF-0002', 'BY', 'Bayern', '50', 'GB-0001', 'G/LD-001', 'GFF-0001',
         '{"scrabble-2026":{"bonus":"yes"}}', ?2, ?2)`,
      pid,
      NOW - DAY,
    );
    const { id } = (await start()).json;
    const p = (await c.get(`/me/contacts/download/${id}`)).json;
    expect(Object.fromEntries(p.columns.map((k: string, i: number) => [k, p.rows[0][i]]))).toEqual({
      worked_call: 'DL1TST',
      station_call: 'M1ABC',
      operator: 'M1ABC',
      qso_at: 100,
      band: '2m',
      band_rx: '70cm',
      mode: 'SSB',
      submode: 'USB',
      grid: 'JO62',
      my_grid: 'IO91',
      prop_mode: 'SAT',
      sat_name: 'QO-100',
      pota_ref: 'DE-0001',
      sota_ref: 'DM/BW-001',
      wwff_ref: 'DLFF-0001',
      my_pota_ref: 'GB-0001',
      my_sota_ref: 'G/LD-001',
      my_wwff_ref: 'GFF-0001',
      iota: 'EU-005',
      sig: 'WWFF',
      sig_info: 'DLFF-0002',
      state: 'BY',
      cnty: 'Bayern',
      tx_pwr: '50',
      custom_json: '{"scrabble-2026":{"bonus":"yes"}}',
    });
  });
});

describe('the switch (US2)', () => {
  let org: Client;
  beforeEach(async () => {
    ({ c: org } = await registerAs('G4OED', { now: NOW - DAY }));
    org.now = NOW;
    await addOrganiser(env.DB, { callsign: 'G4OED', actor: 'organiser:cli', reason: 'test', now: NOW - DAY });
  });

  it('is on when unset or unreadable, and /me says so', async () => {
    expect((await c.get('/me')).json.contactDownloads).toBe('on');
    await sql("INSERT INTO settings (key, value_json, updated_at) VALUES ('downloads.contacts', 'junk', 0)");
    expect((await c.get('/me')).json.contactDownloads).toBe('on');
  });

  it('organisers switch it off and on with a reason; both changes are audited', async () => {
    expect((await org.post('/organiser/downloads/contacts', { enabled: false })).json.error.code).toBe('VALIDATION_FAILED');
    expect((await org.post('/organiser/downloads/contacts', { enabled: 'no', reason: 'x' })).json.error.code).toBe('VALIDATION_FAILED');
    expect((await c.post('/organiser/downloads/contacts', { enabled: false, reason: 'x' })).status).toBe(404);
    const off = await org.post('/organiser/downloads/contacts', { enabled: false, reason: 'someone is hammering it' });
    expect(off.status, JSON.stringify(off.json)).toBe(200);
    expect(off.json).toEqual({ contactDownloads: 'off' });
    expect((await c.get('/me')).json.contactDownloads).toBe('off');
    await org.post('/organiser/downloads/contacts', { enabled: true, reason: 'quiet again' });
    expect((await c.get('/me')).json.contactDownloads).toBe('on');
    expect(await audit('settings.contact_downloads')).toEqual([
      { actor: 'organiser:G4OED', action: 'settings.contact_downloads', target: 'off', reason: 'someone is hammering it', detail_json: null },
      { actor: 'organiser:G4OED', action: 'settings.contact_downloads', target: 'on', reason: 'quiet again', detail_json: null },
    ]);
  });

  it('while off: no start, and a running download stops at its next page', async () => {
    await addContacts(pid, 1500);
    const { id } = (await start()).json;
    const p1 = await c.get(`/me/contacts/download/${id}`);
    await org.post('/organiser/downloads/contacts', { enabled: false, reason: 'abuse' });
    expect((await c.get(`/me/contacts/download/${id}?after=${p1.json.next}`)).json.error.code).toBe('DOWNLOADS_OFF');
    const r = await start();
    expect(r.status).toBe(403);
    expect(r.json.error.code).toBe('DOWNLOADS_OFF');
  });

  it("the organiser overview shows the state and today's downloads", async () => {
    await addContacts(pid, 1200);
    const { id } = (await start()).json;
    await all(id);
    await org.post('/organiser/downloads/contacts', { enabled: false, reason: 'abuse' });
    const o = (await org.get('/organiser')).json.contactDownloads;
    expect(o.state).toBe('off');
    expect(o.changedAt).toBe('2027-02-10T12:00:00Z');
    expect(o.today.downloads).toBe(1);
    expect(o.today.rowsRead).toBeGreaterThanOrEqual(1200);
    expect(o.today.stopAt).toBe(1_000_000);
  });
});

describe('limits (US3)', () => {
  it('3 starts an hour per member; the 4th is refused before anything is written', async () => {
    await addContacts(pid, 1);
    for (let i = 0; i < 3; i++) expect((await start()).status).toBe(201);
    const r = await start();
    expect(r.status).toBe(429);
    expect(r.json.error.code).toBe('RATE_LIMITED');
    expect(r.json.error.details.retryAfterSeconds).toBeGreaterThan(0);
    expect((await db().prepare('SELECT COUNT(*) AS n FROM contact_downloads').first<{ n: number }>())!.n).toBe(3);
    expect(await audit('entrant.contacts_download')).toHaveLength(3);
    const { c: other } = await registerAs('G4WRA', { now: NOW });
    const opid = (await db().prepare("SELECT id FROM players WHERE callsign = 'G4WRA'").first<{ id: number }>())!.id;
    await addContacts(opid, 1);
    expect((await start(other)).status).toBe(201);
    c.now = NOW + HOUR;
    expect((await start()).status).toBe(201);
  });

  it("counts each page's rows read, and stops downloads at the day's share", async () => {
    await addContacts(pid, 1500);
    const { id } = (await start()).json;
    const p1 = await c.get(`/me/contacts/download/${id}`);
    const read = (await db().prepare("SELECT download_rows FROM usage_daily WHERE day = '2027-02-10'").first<{ download_rows: number }>())!.download_rows;
    expect(read).toBeGreaterThanOrEqual(1000);
    await sql("UPDATE usage_daily SET download_rows = 1000000 WHERE day = '2027-02-10'");
    const page = await c.get(`/me/contacts/download/${id}?after=${p1.json.next}`);
    expect(page.json.error.code).toBe('QUOTA_EXCEEDED');
    expect(page.json.error.details.resumesAt).toBe('2027-02-11T00:00:00Z');
    expect((await start()).json.error.code).toBe('QUOTA_EXCEEDED');
    c.now = Date.UTC(2027, 1, 11, 0, 1) / 1000;
    expect((await start()).status).toBe(201);
  });
});
