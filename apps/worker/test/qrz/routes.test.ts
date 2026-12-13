/** 032 T021, T022: the `/me/qrz` routes (contracts/http.md; FR-001–FR-004, FR-008b, FR-017, SC-005). */
import { env } from 'cloudflare:test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadLists, registerAs, type Client } from '../client.js';
import { resetDb } from '../helpers.js';

const KEY = 'ABCD-1234-EFGH-5678';
const OTHER = 'WXYZ-9876-STUV-5432';
const NOW = Date.UTC(2027, 1, 10, 12) / 1000;
const db = () => env.DB;

/** QRZ, as the stub answers: one function per request body; records every call. */
let qrz: ReturnType<typeof vi.fn>;
function answer(reply: (body: URLSearchParams) => string | Response) {
  qrz = vi.fn(async (_url: string, init: RequestInit) => {
    const r = reply(new URLSearchParams(String(init.body)));
    return typeof r === 'string' ? new Response(r) : r;
  });
  vi.stubGlobal('fetch', qrz);
}
const OK_LOGIDS = () => 'RESULT=OK&COUNT=1&LOGIDS=5';

let c: Client;
let pid: number;

async function addDevice(key = KEY, callsign = 'M1ABC') {
  return c.post('/me/qrz/links', { callsign, key, storage: 'device' });
}

const everything = async () => {
  const tables = ['qrz_links', 'qrz_records', 'audit_log', 'rate_limits'];
  let out = '';
  for (const t of tables) out += JSON.stringify((await db().prepare(`SELECT * FROM ${t}`).all()).results);
  return out;
};

describe('/me/qrz', () => {
  beforeEach(async () => {
    await resetDb();
    await db()
      .prepare(
        "INSERT INTO contests (id, title, status, rules_json, rules_hash, starts_at, ends_at, uploads_close_at, created_at, updated_at) VALUES ('year', 'T', 'open', '{}', 'h', ?1, ?2, ?2, 0, 0)",
      )
      .bind(Date.UTC(2027, 0, 1) / 1000, NOW + 300 * 86400)
      .run();
    await loadLists({ members: ['M1ABC', 'G4WRA'] });
    ({ c } = await registerAs('M1ABC', { now: NOW }));
    pid = (await db().prepare("SELECT id FROM players WHERE callsign = 'M1ABC'").first<{ id: number }>())!.id;
    answer(OK_LOGIDS);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('needs a session, and the same origin for changes', async () => {
    const { client } = await import('../client.js');
    const anon = client({ now: NOW });
    expect((await anon.get('/me/qrz')).json.error.code).toBe('UNAUTHENTICATED');
    expect((await c.req('POST', '/me/qrz/links', { callsign: 'M1ABC', key: KEY, storage: 'device' }, { Origin: 'https://evil.test' })).json.error.code).toBe(
      'CSRF_REJECTED',
    );
    expect((await c.req('POST', '/me/qrz/fetch', { linkId: 1, key: KEY, options: {} }, { Origin: 'https://evil.test' })).json.error.code).toBe('CSRF_REJECTED');
    expect(qrz).not.toHaveBeenCalled();
  });

  it('adds a device link after one read proves the key, and lists it with no key', async () => {
    const r = await addDevice();
    expect(r.status).toBe(201);
    expect(qrz).toHaveBeenCalledTimes(1);
    const sent = new URLSearchParams(String((qrz.mock.calls[0]![1] as RequestInit).body));
    expect(Object.fromEntries(sent)).toEqual({ KEY, ACTION: 'FETCH', OPTION: 'MAX:1,TYPE:LOGIDS' });
    expect((qrz.mock.calls[0]![1] as RequestInit).headers).toMatchObject({ 'user-agent': expect.stringMatching(/^WorkedAll\/\S+ \(\+https:\/\/wa\.test\)$/) });
    const o = await c.get('/me/qrz');
    expect(o.json).toMatchObject({
      siteKeys: true,
      callsigns: [{ callsign: 'M1ABC', kind: 'registered' }],
      links: [{ callsign: 'M1ABC', storage: 'device', keyTail: null, maxLogid: 0, firstFrom: '2027-01-01' }],
      pulls: [],
    });
    expect(JSON.stringify([r.json, o.json])).not.toMatch(/ABCD|5678|v1\./);
  });

  it('stores nothing when QRZ refuses the key', async () => {
    answer(() => 'RESULT=AUTH&REASON=invalid api key');
    const r = await addDevice();
    expect(r.json.error.code).toBe('QRZ_REFUSED');
    expect((await db().prepare('SELECT count(*) AS n FROM qrz_links').first<{ n: number }>())?.n).toBe(0);
  });

  it('maps QRZ being down or unreadable', async () => {
    answer(() => new Response('', { status: 503 }));
    expect((await addDevice()).json.error.code).toBe('QRZ_UNAVAILABLE');
    answer(() => '<html>maintenance</html>');
    expect((await addDevice()).json.error.code).toBe('QRZ_UNREADABLE');
  });

  it('refuses a body over 4 KiB', async () => {
    const r = await c.post('/me/qrz/links', { callsign: 'M1ABC', key: KEY, storage: 'device', pad: 'x'.repeat(5000) });
    expect(r.status).toBe(413);
    expect(qrz).not.toHaveBeenCalled();
  });

  it('keeps a key on the site sealed, and shows only its tail', async () => {
    const r = await c.post('/me/qrz/links', { callsign: 'M1ABC', key: KEY, storage: 'site' });
    expect(r.json.link).toMatchObject({ storage: 'site', keyTail: '5678' });
    expect(r.json.link.nextDueAt).toBeGreaterThanOrEqual(NOW);
    expect(JSON.stringify(r.json)).not.toMatch(/ABCD|v1\./);
  });

  it('switches storage, moves callsign and removes, each audited', async () => {
    await db().prepare("INSERT INTO player_aliases (player_id, callsign, status, created_at) VALUES (?1, 'G9XYZ', 'approved', 0)").bind(pid).run();
    const id = (await addDevice()).json.link.id;
    expect((await c.post(`/me/qrz/links/${id}`, { storage: 'site' })).json.error.code).toBe('VALIDATION_FAILED');
    expect((await c.post(`/me/qrz/links/${id}`, { storage: 'site', key: KEY })).json.link).toMatchObject({ storage: 'site', keyTail: '5678' });
    expect((await c.post(`/me/qrz/links/${id}`, { callsign: 'G9XYZ' })).json.link).toMatchObject({ callsign: 'G9XYZ' });
    expect((await c.post(`/me/qrz/links/${id}`, { storage: 'device' })).json.link).toMatchObject({ storage: 'device', keyTail: null, nextDueAt: null });
    expect((await c.post(`/me/qrz/links/${id}/remove`)).status).toBe(200);
    expect((await c.post(`/me/qrz/links/${id}/remove`)).json.error.code).toBe('NOT_FOUND');
    const actions = (await db().prepare("SELECT action FROM audit_log WHERE action LIKE 'qrz.%' ORDER BY id").all<{ action: string }>()).results.map(
      (a) => a.action,
    );
    expect(actions).toEqual(['qrz.link.add', 'qrz.link.storage', 'qrz.link.move', 'qrz.link.storage', 'qrz.link.remove']);
  });

  it('a re-entered key clears a refusal', async () => {
    const id = (await addDevice()).json.link.id;
    await db().prepare("UPDATE qrz_links SET paused = 'refused', paused_at = 1 WHERE id = ?1").bind(id).run();
    expect((await c.post(`/me/qrz/links/${id}`, { key: OTHER })).json.link).toMatchObject({ paused: null });
    expect(qrz).toHaveBeenCalledTimes(2);
  });

  describe('Pull now, for a kept key', () => {
    const site = async () => (await c.post('/me/qrz/links', { callsign: 'M1ABC', key: KEY, storage: 'site' })).json.link.id as number;
    const EMPTY = () => 'RESULT=FAIL&REASON=no log entries found&COUNT=0';

    it('pulls the first page inside the request, audited as a button pull, and remembers the site for QRZ', async () => {
      const id = await site();
      answer(EMPTY);
      const r = await c.post(`/me/qrz/links/${id}/pull`, {});
      expect(r.status).toBe(202);
      expect(r.json).toEqual({ pulling: true, added: 0 });
      expect(qrz).toHaveBeenCalledTimes(1);
      expect(String(qrz.mock.calls[0]![1].headers['user-agent'])).toMatch(/^WorkedAll\/\S+ \(\+http/);
      const row = await db().prepare('SELECT last_pull_at, last_outcome, next_due_at FROM qrz_links WHERE id = ?1').bind(id).first();
      expect(row).toMatchObject({ last_pull_at: NOW, last_outcome: 'empty' });
      const audit = await db().prepare("SELECT detail_json FROM audit_log WHERE action = 'qrz.pull'").first<{ detail_json: string }>();
      expect(JSON.parse(audit!.detail_json)).toMatchObject({ trigger: 'now', outcome: 'empty' });
      expect(await db().prepare("SELECT value_json FROM settings WHERE key = 'qrz.origin'").first()).toBeTruthy();
    });

    it('only sets the due time while uploads are stopped (FR-014)', async () => {
      const id = await site();
      await db().prepare("INSERT INTO usage_daily (day, rows_written, uploads) VALUES ('2027-02-10', 999999, 0)").run();
      answer(EMPTY);
      const r = await c.post(`/me/qrz/links/${id}/pull`, {});
      expect(r.status).toBe(202);
      expect(r.json).toEqual({ pulling: true });
      expect(qrz).not.toHaveBeenCalled();
      expect((await db().prepare('SELECT next_due_at FROM qrz_links WHERE id = ?1').bind(id).first())!.next_due_at).toBe(NOW);
    });

    it('refuses a device link and a paused one, and is limited to 6 an hour', async () => {
      const dev = (await addDevice()).json.link.id;
      expect((await c.post(`/me/qrz/links/${dev}/pull`, {})).json.error.code).toBe('QRZ_SITE_KEYS_OFF');
      await c.post(`/me/qrz/links/${dev}/remove`);
      const id = await site();
      await db().prepare("UPDATE qrz_links SET paused = 'refused', paused_at = 1 WHERE id = ?1").bind(id).run();
      expect((await c.post(`/me/qrz/links/${id}/pull`, {})).json.error.code).toBe('WRONG_STATE');
      for (let i = 0; i < 4; i++) await c.post(`/me/qrz/links/${id}/pull`, {});
      expect((await c.post(`/me/qrz/links/${id}/pull`, {})).json.error.code).toBe('RATE_LIMITED');
    });
  });

  describe('the relay', () => {
    let id: number;
    beforeEach(async () => {
      id = (await addDevice()).json.link.id;
      qrz.mockClear();
    });

    it('makes exactly one read, built from the kit grammar', async () => {
      answer(() => 'RESULT=OK&COUNT=0&ADIF=');
      const r = await c.post('/me/qrz/fetch', { linkId: id, key: KEY, options: { max: 250, afterLogid: 12 } });
      expect(r.json).toEqual({ kind: 'empty' });
      expect(qrz).toHaveBeenCalledTimes(1);
      expect(new URLSearchParams(String((qrz.mock.calls[0]![1] as RequestInit).body)).get('OPTION')).toBe('MAX:250,AFTERLOGID:12');
    });

    it('refuses anything outside the grammar without calling QRZ', async () => {
      for (const options of [{ action: 'INSERT' }, { max: 1000 }, { modSince: 'yesterday' }])
        expect((await c.post('/me/qrz/fetch', { linkId: id, key: KEY, options })).json.error.code).toBe('VALIDATION_FAILED');
      expect(qrz).not.toHaveBeenCalled();
    });

    it('needs the key the link was made with, and the member’s own device link', async () => {
      expect((await c.post('/me/qrz/fetch', { linkId: id, key: OTHER, options: {} })).json.error.code).toBe('VALIDATION_FAILED');
      const { c: them } = await registerAs('G4WRA', { now: NOW });
      expect((await them.post('/me/qrz/fetch', { linkId: id, key: KEY, options: {} })).json.error.code).toBe('NOT_FOUND');
      await db().prepare("UPDATE qrz_links SET storage = 'site', sealed_key = 'v1.x.y', key_tail = '5678' WHERE id = ?1").bind(id).run();
      expect((await c.post('/me/qrz/fetch', { linkId: id, key: KEY, options: {} })).json.error.code).toBe('VALIDATION_FAILED');
      expect(qrz).not.toHaveBeenCalled();
    });

    it('records a refusal on the link and audits the failed pull (FR-017)', async () => {
      answer(() => 'RESULT=AUTH');
      expect((await c.post('/me/qrz/fetch', { linkId: id, key: KEY, options: {} })).json.error.code).toBe('QRZ_REFUSED');
      expect(await db().prepare('SELECT last_outcome FROM qrz_links WHERE id = ?1').bind(id).first()).toEqual({ last_outcome: 'refused' });
      const o = await c.get('/me/qrz');
      expect(o.json.pulls).toEqual([{ at: NOW, callsign: 'M1ABC', trigger: 'button', added: 0, changed: 0, removed: 0, outcome: 'refused' }]);
    });
  });

  describe('records, at the end of a device pull', () => {
    let id: number;
    const contact = (fp: string) =>
      db()
        .prepare(
          `INSERT INTO contacts (player_id, fingerprint, station_call, station_source, worked_call, qso_at, band, mode, created_at, updated_at)
           VALUES (?1, ?2, 'M1ABC', 'station_callsign', 'G4WRA', ?3, '40m', 'CW', 0, 0)`,
        )
        .bind(pid, fp, Date.UTC(2027, 0, 20) / 1000)
        .run();
    beforeEach(async () => {
      id = (await addDevice()).json.link.id;
      await contact('M1ABC|G4WRA|a');
      await contact('M1ABC|G4WRA|b');
    });

    it('links pairs, keeps only the member’s contacts, and audits the pull once', async () => {
      const r = await c.post(`/me/qrz/links/${id}/records`, {
        pairs: [
          { logid: 1, fingerprint: 'M1ABC|G4WRA|a' },
          { logid: 2, fingerprint: 'G4WRA|nope' },
        ],
        fetched: 2,
        added: 1,
        lastLogid: 2,
      });
      expect(r.json).toEqual({ linked: 1, excluded: 0, removed: 0 });
      expect((await c.get('/me/qrz')).json.links[0]).toMatchObject({ maxLogid: 1, lastOutcome: 'ok', lastAdded: 1 });
      const a = (await db().prepare("SELECT detail_json FROM audit_log WHERE action = 'qrz.pull'").all<{ detail_json: string }>()).results;
      expect(a.map((x) => JSON.parse(x.detail_json))).toEqual([
        { player: pid, link: id, trigger: 'button', fetched: 2, added: 1, changed: 0, removed: 0, outcome: 'ok' },
      ]);
    });

    it('an empty pull is still audited', async () => {
      expect((await c.post(`/me/qrz/links/${id}/records`, { pairs: [], removed: [] })).json).toEqual({ linked: 0, excluded: 0, removed: 0 });
      expect((await c.get('/me/qrz')).json.pulls[0]).toMatchObject({ trigger: 'button', outcome: 'empty' });
    });

    it('sets aside edited and deleted contacts, and lists what the site holds', async () => {
      await c.post(`/me/qrz/links/${id}/records`, {
        pairs: [
          { logid: 1, fingerprint: 'M1ABC|G4WRA|a' },
          { logid: 2, fingerprint: 'M1ABC|G4WRA|b' },
        ],
      });
      expect((await c.get(`/me/qrz/links/${id}/logids?after=0`)).json).toEqual({ ids: [1, 2], next: null });
      await contact('M1ABC|G4WRA|c');
      const r = await c.post(`/me/qrz/links/${id}/records`, { pairs: [{ logid: 1, fingerprint: 'M1ABC|G4WRA|c' }], removed: [2] });
      expect(r.json).toEqual({ linked: 1, excluded: 2, removed: 1 });
      expect((await c.get(`/me/qrz/links/${id}/logids`)).json).toEqual({ ids: [1], next: null });
      const out = (await db().prepare('SELECT fingerprint FROM contact_exclusions ORDER BY fingerprint').all<{ fingerprint: string }>()).results;
      expect(out.map((x) => x.fingerprint)).toEqual(['M1ABC|G4WRA|a', 'M1ABC|G4WRA|b']);
    });

    it('gives the fingerprints it holds for given log ids, for the preview to count edits (US4-5)', async () => {
      await c.post(`/me/qrz/links/${id}/records`, {
        pairs: [
          { logid: 1, fingerprint: 'M1ABC|G4WRA|a' },
          { logid: 2, fingerprint: 'M1ABC|G4WRA|b' },
        ],
      });
      expect((await c.get(`/me/qrz/links/${id}/held?logids=2,1,9`)).json).toEqual({
        pairs: [
          [1, 'M1ABC|G4WRA|a'],
          [2, 'M1ABC|G4WRA|b'],
        ],
      });
      expect((await c.get(`/me/qrz/links/${id}/held?logids=`)).json).toEqual({ pairs: [] });
      for (const bad of ['x', '1,-2', Array.from({ length: 251 }, (_, i) => i + 1).join(',')])
        expect((await c.get(`/me/qrz/links/${id}/held?logids=${bad}`)).json.error.code).toBe('VALIDATION_FAILED');
    });

    it('a pull sent in parts is recorded once, by its last part', async () => {
      await c.post(`/me/qrz/links/${id}/records`, { pairs: [{ logid: 1, fingerprint: 'M1ABC|G4WRA|a' }], fetched: 2, added: 2, more: true });
      await c.post(`/me/qrz/links/${id}/records`, { pairs: [{ logid: 2, fingerprint: 'M1ABC|G4WRA|b' }], fetched: 2, added: 2 });
      expect((await c.get(`/me/qrz/links/${id}/logids`)).json.ids).toEqual([1, 2]);
      const n = await db().prepare("SELECT count(*) AS n FROM audit_log WHERE action = 'qrz.pull'").first<{ n: number }>();
      expect(n?.n).toBe(1);
    });

    it('takes at most 500 pairs', async () => {
      const pairs = Array.from({ length: 501 }, (_, i) => ({ logid: i + 1, fingerprint: 'M1ABC|G4WRA|a' }));
      expect((await c.post(`/me/qrz/links/${id}/records`, { pairs })).json.error.code).toBe('VALIDATION_FAILED');
    });
  });

  it('no key anywhere after adding, relaying and recording (SC-005)', async () => {
    const id = (await addDevice()).json.link.id;
    await c.post('/me/qrz/fetch', { linkId: id, key: KEY, options: { max: 1 } });
    await c.post(`/me/qrz/links/${id}/records`, { pairs: [] });
    const all = await everything();
    for (const part of ['ABCD-1234', 'EFGH-5678', KEY.toLowerCase()]) expect(all).not.toContain(part);
  });
});
