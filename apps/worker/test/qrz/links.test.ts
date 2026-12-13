/** 032 T017: a member's QRZ logbook links (data-model.md qrz_links; FR-001, FR-003, FR-008a). */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import type { WorkerEnv } from '../../src/env.js';
import { keyHash, openKey } from '../../src/qrz/keys.js';
import { addLink, callsignsHeld, listLinks, removeLink } from '../../src/qrz/links.js';
import { DAY, resetDb } from '../helpers.js';

const E = env as unknown as WorkerEnv;
const db = () => E.DB;
const NOW = Date.UTC(2027, 1, 10, 12) / 1000;
const KEY = 'abcd-1234-efgh-5678';
const OTHER = 'WXYZ-9876-STUV-5432';

async function player(id: number, callsign: string, aliases: [string, 'approved' | 'revoked'][] = []): Promise<void> {
  await db().prepare("INSERT INTO players (id, callsign, status, created_at, updated_at) VALUES (?1, ?2, 'active', 0, 0)").bind(id, callsign).run();
  for (const [a, status] of aliases)
    await db().prepare('INSERT INTO player_aliases (player_id, callsign, status, created_at) VALUES (?1, ?2, ?3, 0)').bind(id, a, status).run();
}

async function contest(id: string, status: string, startsAt: number, uploadsCloseAt: number): Promise<void> {
  await db()
    .prepare(
      "INSERT INTO contests (id, title, status, rules_json, rules_hash, starts_at, ends_at, uploads_close_at, created_at, updated_at) VALUES (?1, 'T', ?2, '{}', 'h', ?3, ?4, ?4, 0, 0)",
    )
    .bind(id, status, startsAt, uploadsCloseAt)
    .run();
}

const add = (over: Partial<Parameters<typeof addLink>[2]> = {}) =>
  addLink(db(), E, { playerId: 1, callsign: 'M1ABC', key: KEY, storage: 'device', now: NOW, random: () => 0.5, ...over });

async function failsWith(p: Promise<unknown>, code: string): Promise<void> {
  await expect(p).rejects.toMatchObject({ code });
}

const rows = async () => (await db().prepare('SELECT * FROM qrz_links ORDER BY id').all<Record<string, unknown>>()).results;
const audits = async () =>
  (await db().prepare("SELECT actor, action, target, detail_json FROM audit_log WHERE action LIKE 'qrz.%' ORDER BY id").all<Record<string, string>>()).results;

describe('QRZ links', () => {
  beforeEach(async () => {
    await resetDb();
    await player(1, 'M1ABC', [
      ['G9XYZ', 'approved'],
      ['G9OLD', 'revoked'],
    ]);
    await player(2, 'G4WRA');
    await contest('old', 'final', Date.UTC(2026, 0, 1) / 1000, NOW - DAY);
    await contest('year', 'open', Date.UTC(2027, 0, 1) / 1000, NOW + 300 * DAY);
    await contest('spring', 'published', Date.UTC(2027, 2, 1) / 1000, NOW + 100 * DAY);
  });

  it('knows the callsigns a member holds: registered, then approved aliases', async () => {
    expect(await callsignsHeld(db(), 1)).toEqual([
      { callsign: 'M1ABC', kind: 'registered' },
      { callsign: 'G9XYZ', kind: 'alias' },
    ]);
  });

  it('keeps only the hash of a key that stays on the device', async () => {
    const link = await add();
    const [row] = await rows();
    expect(row).toMatchObject({ player_id: 1, callsign: 'M1ABC', storage: 'device', sealed_key: null, key_tail: null, next_due_at: null, check_due_at: null });
    expect(row?.key_hash).toBe(await keyHash(E, KEY));
    expect(link).toMatchObject({ id: row?.id, callsign: 'M1ABC', storage: 'device', keyTail: null, firstFrom: '2027-01-01' });
  });

  it('seals a key kept on the site, with a random first pull and check', async () => {
    await add({ storage: 'site', callsign: 'G9XYZ', random: () => 0.25 });
    const [row] = await rows();
    expect(row).toMatchObject({ storage: 'site', key_tail: '5678', next_due_at: NOW + 6 * 3600, check_due_at: NOW + 42 * 3600 });
    expect(String(row?.sealed_key)).not.toContain('5678');
    expect(await openKey(E, { id: Number(row?.id), sealed_key: String(row?.sealed_key) })).toBe('ABCD-1234-EFGH-5678');
  });

  it('starts from the earliest scheme open for uploads, or today if none is', async () => {
    expect((await add()).firstFrom).toBe('2027-01-01');
    await db().prepare("UPDATE contests SET status = 'final' WHERE id IN ('year', 'spring')").run();
    expect((await add({ callsign: 'G9XYZ', key: OTHER })).firstFrom).toBe('2027-02-10');
  });

  it('refuses a key that is not one', async () => {
    for (const key of ['short', 'ABCD 1234 EFGH', 'x'.repeat(65)]) await failsWith(add({ key }), 'VALIDATION_FAILED');
    expect(await rows()).toEqual([]);
  });

  it('refuses a callsign the member does not hold', async () => {
    for (const callsign of ['G4WRA', 'G9OLD', 'M9NOPE']) await failsWith(add({ callsign }), 'VALIDATION_FAILED');
  });

  it('allows one link per callsign held', async () => {
    await add();
    await failsWith(add({ key: OTHER }), 'QRZ_LINK_LIMIT');
    await add({ callsign: 'g9xyz', key: OTHER });
    expect((await rows()).map((r) => r.callsign)).toEqual(['M1ABC', 'G9XYZ']);
  });

  it('refuses a key already linked, by this or any member, without saying whose', async () => {
    await add();
    await failsWith(add({ callsign: 'G9XYZ', key: ` ${KEY.toLowerCase()} ` }), 'QRZ_KEY_LINKED');
    const theirs = add({ playerId: 2, callsign: 'G4WRA' });
    await failsWith(theirs, 'QRZ_KEY_LINKED');
    await theirs.catch((e: Error) => expect(e.message).not.toMatch(/M1ABC/));
  });

  it('refuses keeping a key on the site when site keys are off', async () => {
    await failsWith(addLink(db(), { INSTALLATION_ID: 'test' }, { playerId: 1, callsign: 'M1ABC', key: KEY, storage: 'site', now: NOW }), 'QRZ_SITE_KEYS_OFF');
    expect(await rows()).toEqual([]);
  });

  it('lists a member’s links without the sealed key or the hash', async () => {
    await add({ storage: 'site' });
    await add({ playerId: 2, callsign: 'G4WRA', key: OTHER });
    const list = await listLinks(db(), 1);
    expect(list).toHaveLength(1);
    const text = JSON.stringify(list);
    expect(text).not.toContain(await keyHash(E, KEY));
    expect(text).not.toContain('v1.');
    expect(list[0]).toMatchObject({ callsign: 'M1ABC', storage: 'site', keyTail: '5678', maxLogid: 0, paused: null, pulling: false });
  });

  it('removes a link and the records it brought, only for its owner', async () => {
    const link = await add();
    await db().prepare("INSERT INTO qrz_records (link_id, logid, player_id, fingerprint) VALUES (?1, 5, 1, 'f')").bind(link.id).run();
    expect(await removeLink(db(), 2, link.id, NOW)).toBe(false);
    expect(await removeLink(db(), 1, link.id, NOW)).toBe(true);
    expect(await rows()).toEqual([]);
    expect((await db().prepare('SELECT count(*) AS n FROM qrz_records').first<{ n: number }>())?.n).toBe(0);
  });

  it('audits adding and removing, never with the key or its tail', async () => {
    const link = await add({ storage: 'site' });
    await removeLink(db(), 1, link.id, NOW);
    const a = await audits();
    expect(a.map((r) => [r.actor, r.action, r.target])).toEqual([
      ['entrant:1', 'qrz.link.add', 'M1ABC'],
      ['entrant:1', 'qrz.link.remove', 'M1ABC'],
    ]);
    const text = JSON.stringify(a);
    for (const secret of ['ABCD', '5678', await keyHash(E, KEY)]) expect(text).not.toContain(secret);
    expect(JSON.parse(a[0]?.detail_json ?? '{}')).toEqual({ link: link.id, storage: 'site' });
  });
});
