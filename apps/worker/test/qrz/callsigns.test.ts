/**
 * 032 T039 (US3; FR-005, FR-007): a member with an alias links one logbook for both callsigns, or
 * one per callsign. Either way every contact counts under the callsign it was made with, a contact
 * in both logbooks counts once, and a record under a callsign the member doesn't hold is skipped.
 */
import { env } from 'cloudflare:test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { revokeAlias } from '../../src/entrants/aliases.js';
import { processPage } from '../../src/qrz/pull.js';
import { pruneJob } from '../../src/refdata/prune.js';
import { createD1RefStore } from '../../src/refdata/d1-store.js';
import g4oed1200 from '../fixtures/logs/g4oed-1200.adi?raw';
import { registerAs, type Client } from '../client.js';
import { resetDb } from '../helpers.js';
import { NOW, playerId, setupWae } from '../scoring-helpers.js';

const db = () => env.DB;
const DAY = 86_400;
const ALL = g4oed1200.split(/<EOH>/i)[1]!.trim().split(/\r?\n/);
/** 200 records; every third made as the alias M7OED. */
const LINES = ALL.slice(0, 200).map((l, i) => (i % 3 === 0 ? l.replace('<STATION_CALLSIGN:5>G4OED', '<STATION_CALLSIGN:5>M7OED') : l));
const qrzAdif = (lines: string[], firstLogid = 1) =>
  lines.map((l, i) => `<APP_QRZLOG_LOGID:${String(firstLogid + i).length}>${firstLogid + i} ${l}`).join('\n');

let c: Client;
let pid: number;
let tokens = 0;

async function setup(): Promise<void> {
  await resetDb();
  await setupWae(['G4OED']);
  ({ c } = await registerAs('G4OED', { now: NOW }));
  pid = await playerId('G4OED');
  await db().prepare("INSERT INTO player_aliases (player_id, callsign, status, created_at) VALUES (?1, 'M7OED', 'approved', 0)").bind(pid).run();
}

async function link(id: number, callsign: string) {
  await db()
    .prepare("INSERT INTO qrz_links (id, player_id, callsign, storage, key_hash, first_from, created_at) VALUES (?1, ?2, ?3, 'device', ?4, '2027-01-01', 0)")
    .bind(id, pid, callsign, String(id).repeat(64).slice(0, 64))
    .run();
  return { id, player_id: pid, callsign };
}

const page = (l: { id: number; player_id: number; callsign: string }, adif: string) =>
  processPage(db(), createD1RefStore(db()), l, adif, { playerCallsign: 'G4OED', now: NOW, importToken: `qrz-callsigns-${++tokens}` });

const credits = async () =>
  (
    await db()
      .prepare(
        'SELECT contest_id, board, key, fingerprint, qso_at, call, points, dims_json, bucket, multiplier_label FROM credits WHERE player_id = ?1 ORDER BY contest_id, board, key',
      )
      .bind(pid)
      .all()
  ).results;

describe('several callsigns (US3)', () => {
  beforeEach(setup);
  afterEach(() => vi.unstubAllGlobals());

  it('one logbook for both callsigns, or one each, gives the same credits', async () => {
    const one = await page(await link(1, 'G4OED'), qrzAdif(LINES));
    // The fixture has a few records made as another station: skipped either way.
    expect(one.mismatched).toBe(LINES.filter((l) => !/STATION_CALLSIGN:5>(G4OED|M7OED)/.test(l)).length);
    const shared = await credits();
    expect(shared.length).toBeGreaterThan(0);
    const stations = (await db().prepare('SELECT DISTINCT station_call FROM contacts ORDER BY 1').all<{ station_call: string }>()).results;
    expect(stations.map((s) => s.station_call)).toEqual(['G4OED', 'M7OED']);

    await setup();
    const mine = LINES.filter((l) => l.includes('STATION_CALLSIGN:5>G4OED'));
    const alias = LINES.filter((l) => l.includes('STATION_CALLSIGN:5>M7OED'));
    await page(await link(1, 'G4OED'), qrzAdif(mine));
    await page(await link(2, 'M7OED'), qrzAdif(alias, 1));
    expect(await credits()).toEqual(shared);
  });

  it('a contact in both logbooks counts once and is linked to both', async () => {
    const both = LINES.slice(0, 10);
    const a = await page(await link(1, 'G4OED'), qrzAdif(both, 100));
    const b = await page(await link(2, 'M7OED'), qrzAdif(both, 500));
    expect(b.added).toBe(0);
    expect(b.duplicate).toBe(a.added + a.duplicate);
    const contacts = (await db().prepare('SELECT count(*) AS n FROM contacts WHERE player_id = ?1').bind(pid).first<{ n: number }>())!.n;
    expect(contacts).toBe(a.added);
    const rows = (await db().prepare('SELECT link_id, count(*) AS n FROM qrz_records GROUP BY link_id ORDER BY link_id').all<{ link_id: number; n: number }>())
      .results;
    expect(rows).toEqual([
      { link_id: 1, n: a.added + a.duplicate },
      { link_id: 2, n: a.added + a.duplicate },
    ]);
  });

  it('skips a record made as a callsign the member doesn’t hold', async () => {
    const other = LINES.slice(0, 5).map((l) => l.replace(/<STATION_CALLSIGN:5>\w+/, '<STATION_CALLSIGN:5>G9XYZ'));
    const r = await page(await link(1, 'G4OED'), qrzAdif([...other, ...LINES.slice(5, 10)]));
    expect(r.mismatched).toBe(5);
    expect((await db().prepare("SELECT count(*) AS n FROM contacts WHERE station_call = 'G9XYZ'").first<{ n: number }>())!.n).toBe(0);
    expect((await db().prepare('SELECT count(*) AS n FROM qrz_records WHERE logid <= 5').first<{ n: number }>())!.n).toBe(0);
  });

  it('one logbook per callsign held: a fourth is refused, and device and site links mix', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('RESULT=OK&COUNT=1&LOGIDS=5')),
    );
    await db().prepare("INSERT INTO player_aliases (player_id, callsign, status, created_at) VALUES (?1, 'G0OED', 'approved', 0)").bind(pid).run();
    const add = (callsign: string, key: string, storage: string) => c.post('/me/qrz/links', { callsign, key, storage });
    expect((await add('G4OED', 'KEYA-1111-AAAA', 'device')).status).toBe(201);
    expect((await add('M7OED', 'KEYB-2222-BBBB', 'site')).status).toBe(201);
    expect((await add('G0OED', 'KEYC-3333-CCCC', 'device')).status).toBe(201);
    const fourth = await add('G4OED', 'KEYD-4444-DDDD', 'device');
    expect(fourth.json.error.code).toBe('QRZ_LINK_LIMIT');
    const view = (await c.get('/me/qrz')).json;
    expect(view.links.map((l: { callsign: string; storage: string }) => `${l.callsign}:${l.storage}`)).toEqual(['G4OED:device', 'M7OED:site', 'G0OED:device']);
  });
});

describe('an alias revoked (US3, T040)', () => {
  beforeEach(setup);
  afterEach(() => vi.unstubAllGlobals());

  it('pauses its logbook; moving it to a callsign held starts it again, audited', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('RESULT=OK&COUNT=1&LOGIDS=5')),
    );
    const id = (await c.post('/me/qrz/links', { callsign: 'M7OED', key: 'KEYB-2222-BBBB', storage: 'device' })).json.link.id as number;
    await revokeAlias(db(), { alias: 'M7OED', organiser: 'G4TST', reason: 'test', now: NOW });
    expect((await c.get('/me/qrz')).json.links[0]).toMatchObject({ callsign: 'M7OED', paused: 'alias' });
    expect((await c.post('/me/qrz/fetch', { linkId: id, key: 'KEYB-2222-BBBB', options: { max: 1 } })).json.error.code).toBe('WRONG_STATE');
    const moved = await c.post(`/me/qrz/links/${id}`, { callsign: 'G4OED' });
    expect(moved.json.link).toMatchObject({ callsign: 'G4OED', paused: null });
    expect((await db().prepare("SELECT detail_json FROM audit_log WHERE action = 'qrz.link.move'").first<{ detail_json: string }>())!.detail_json).toContain(
      '"from":"M7OED"',
    );
  });

  it('the weekly prune deletes a kept key paused for an alias over 30 days, with its records, and keeps device links', async () => {
    await db().batch([
      db()
        .prepare(
          "INSERT INTO qrz_links (id, player_id, callsign, storage, key_hash, key_tail, sealed_key, first_from, paused, paused_at, created_at) VALUES (1, ?1, 'M7OED', 'site', ?2, 'BBBB', 'v1.x', '2027-01-01', 'alias', ?3, 0)",
        )
        .bind(pid, '1'.repeat(64), NOW - 31 * DAY),
      db()
        .prepare(
          "INSERT INTO qrz_links (id, player_id, callsign, storage, key_hash, first_from, paused, paused_at, created_at) VALUES (2, ?1, 'G4OED', 'device', ?2, '2027-01-01', 'alias', ?3, 0)",
        )
        .bind(pid, '2'.repeat(64), NOW - 31 * DAY),
      db().prepare("INSERT INTO qrz_records (link_id, logid, player_id, fingerprint) VALUES (1, 5, ?1, 'x')").bind(pid),
    ]);
    await pruneJob({ store: createD1RefStore(db()), now: NOW - DAY });
    expect((await db().prepare('SELECT id FROM qrz_links ORDER BY id').all<{ id: number }>()).results.map((r) => r.id)).toEqual([1, 2]);
    await pruneJob({ store: createD1RefStore(db()), now: NOW });
    expect((await db().prepare('SELECT id FROM qrz_links ORDER BY id').all<{ id: number }>()).results.map((r) => r.id)).toEqual([2]);
    expect((await db().prepare('SELECT count(*) AS n FROM qrz_records').first<{ n: number }>())!.n).toBe(0);
  });
});
