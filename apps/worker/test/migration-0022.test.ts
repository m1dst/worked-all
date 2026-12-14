/** 032 T011: migration 0022 adds QRZ logbook links and record links, and the qrz job (data-model.md). */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { resetDb } from './helpers.js';

const db = () => env.DB;
const HASH = (n: number) => String(n).padStart(64, '0');

async function player(callsign: string): Promise<number> {
  const r = await db().prepare('INSERT INTO players (callsign, created_at, updated_at) VALUES (?1, 0, 0) RETURNING id').bind(callsign).first<{ id: number }>();
  return r!.id;
}

const link = (over: Record<string, unknown> = {}) => {
  const row = {
    player_id: 1,
    callsign: 'M0TST',
    storage: 'site',
    key_hash: HASH(1),
    key_tail: '3F9A',
    sealed_key: 'v1.aaaa.bbbb',
    first_from: '2027-01-01',
    pull_state: null,
    last_outcome: null,
    paused: null,
    ...over,
  };
  return db()
    .prepare(
      `INSERT INTO qrz_links (player_id, callsign, storage, key_hash, key_tail, sealed_key, first_from, pull_state, last_outcome, paused, created_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, 0) RETURNING id`,
    )
    .bind(row.player_id, row.callsign, row.storage, row.key_hash, row.key_tail, row.sealed_key, row.first_from, row.pull_state, row.last_outcome, row.paused)
    .first<{ id: number }>();
};

describe('migration 0022_qrz', () => {
  let pid = 0;
  beforeEach(async () => {
    await resetDb(env.DB);
    pid = await player('M0TST');
  });

  it('qrz_links: a site link keeps a sealed key and its tail; a device link keeps neither', async () => {
    await link({ player_id: pid });
    await link({ player_id: pid, callsign: 'G0TST', storage: 'device', key_hash: HASH(2), key_tail: null, sealed_key: null });
    // A site link needs both; a device link may have neither (FR-003).
    await expect(link({ player_id: pid, callsign: 'G1TST', key_hash: HASH(3), sealed_key: null })).rejects.toThrow(/CHECK/);
    await expect(link({ player_id: pid, callsign: 'G1TST', key_hash: HASH(3), key_tail: null })).rejects.toThrow(/CHECK/);
    await expect(link({ player_id: pid, callsign: 'G1TST', key_hash: HASH(3), storage: 'device', sealed_key: null })).rejects.toThrow(/CHECK/);
    await expect(link({ player_id: pid, callsign: 'G1TST', key_hash: HASH(3), storage: 'device', key_tail: null })).rejects.toThrow(/CHECK/);
  });

  it('qrz_links: its other limits', async () => {
    let n = 10;
    const bad = (over: Record<string, unknown>) => link({ player_id: pid, callsign: `G${n}TST`, key_hash: HASH(n++), ...over });
    await expect(bad({ storage: 'cloud' })).rejects.toThrow(/CHECK/);
    await expect(bad({ key_tail: '3F9' })).rejects.toThrow(/CHECK/);
    await expect(bad({ key_hash: 'abc' })).rejects.toThrow(/CHECK/);
    await expect(bad({ sealed_key: 'x'.repeat(513) })).rejects.toThrow(/CHECK/);
    await expect(bad({ first_from: '2027-1-1' })).rejects.toThrow(/CHECK/);
    await expect(bad({ pull_state: 'x'.repeat(257) })).rejects.toThrow(/CHECK/);
    await expect(bad({ last_outcome: 'great' })).rejects.toThrow(/CHECK/);
    await expect(bad({ paused: 'tired' })).rejects.toThrow(/CHECK/);
    for (const last_outcome of ['ok', 'empty', 'refused', 'failed', 'unreadable']) await bad({ last_outcome });
    for (const paused of ['refused', 'alias']) await bad({ paused });
  });

  it('qrz_links: one link per callsign per member, and one per key across the site', async () => {
    await link({ player_id: pid });
    await expect(link({ player_id: pid, key_hash: HASH(2) })).rejects.toThrow(/UNIQUE/);
    const other = await player('G4TST');
    await expect(link({ player_id: other, callsign: 'G4TST' })).rejects.toThrow(/UNIQUE/);
  });

  it('qrz_records: one row per link and log id, gone with the link, and links gone with the member', async () => {
    const { id } = (await link({ player_id: pid }))!;
    const rec = (logid: number) =>
      db().prepare('INSERT INTO qrz_records (link_id, logid, player_id, fingerprint) VALUES (?1, ?2, ?3, ?4)').bind(id, logid, pid, `fp${logid}`).run();
    await rec(1);
    await rec(2);
    await expect(rec(1)).rejects.toThrow(/UNIQUE|PRIMARY/);
    const idx = (await db().prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'qrz_records'").all<{ name: string }>()).results;
    expect(idx.map((i) => i.name)).toContain('idx_qrz_records_contact');
    await db().prepare('DELETE FROM qrz_links WHERE id = ?1').bind(id).run();
    expect((await db().prepare('SELECT COUNT(*) AS n FROM qrz_records').first<{ n: number }>())!.n).toBe(0);
    await link({ player_id: pid });
    await db().prepare('DELETE FROM players WHERE id = ?1').bind(pid).run();
    expect((await db().prepare('SELECT COUNT(*) AS n FROM qrz_links').first<{ n: number }>())!.n).toBe(0);
  });

  it('job_state takes the qrz job and keeps the newsletter', async () => {
    const jobs = (await db().prepare('SELECT job FROM job_state').all<{ job: string }>()).results.map((r) => r.job);
    expect(jobs).toEqual(expect.arrayContaining(['qrz', 'newsletter']));
    await expect(db().prepare("INSERT INTO job_state (job) VALUES ('nope')").run()).rejects.toThrow(/CHECK/);
  });
});
