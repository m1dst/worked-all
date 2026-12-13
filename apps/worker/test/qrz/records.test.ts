/** 032 T018: which QRZ record brought which contact, setting aside orphans, re-scoring (research R7; FR-008b, FR-008c). */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import type { WorkerEnv } from '../../src/env.js';
import { excludeIfOrphaned, linkRecords, queueQrzRescore } from '../../src/qrz/records.js';
import { DAY, resetDb } from '../helpers.js';

const E = env as unknown as WorkerEnv;
const db = () => E.DB;
const NOW = Date.UTC(2027, 1, 10, 12) / 1000;
const JAN = Date.UTC(2027, 0, 1) / 1000;
const QSO = Date.UTC(2027, 0, 20, 12) / 1000;

async function contact(fingerprint: string, importId: string | null, handEntered = 0, playerId = 1): Promise<void> {
  await db()
    .prepare(
      `INSERT INTO contacts (player_id, fingerprint, station_call, station_source, worked_call, qso_at, band, mode, hand_entered, first_import_id, last_import_id, created_at, updated_at)
       VALUES (?1, ?2, 'M1ABC', 'station_callsign', 'G4WRA', ?3, '40m', 'CW', ?4, ?5, ?5, 0, 0)`,
    )
    .bind(playerId, fingerprint, QSO, handEntered, importId)
    .run();
}

async function importRow(id: string, source: string | null): Promise<void> {
  await db()
    .prepare(
      "INSERT INTO imports (id, player_id, client_token, mode, source, status, batch_count, created_at, updated_at) VALUES (?1, 1, ?1, 'merge', ?2, 'completed', 1, 0, 0)",
    )
    .bind(id, source)
    .run();
}

async function contest(id: string, status: string, uploadsCloseAt: number): Promise<void> {
  await db()
    .prepare(
      "INSERT INTO contests (id, title, status, rules_json, rules_hash, starts_at, ends_at, uploads_close_at, created_at, updated_at) VALUES (?1, 'T', ?2, '{}', 'h', ?3, ?4, ?4, 0, 0)",
    )
    .bind(id, status, JAN, uploadsCloseAt)
    .run();
  await db()
    .prepare("INSERT INTO entries (contest_id, player_id, status, entered_at, entered_by, updated_at) VALUES (?1, 1, 'active', 0, 'entrant', 0)")
    .bind(id)
    .run();
}

const records = async () => (await db().prepare('SELECT link_id, logid, fingerprint FROM qrz_records ORDER BY link_id, logid').all()).results;
const excluded = async () =>
  (await db().prepare('SELECT contest_id, fingerprint, import_id FROM contact_exclusions ORDER BY contest_id, fingerprint').all()).results;

describe('QRZ records', () => {
  beforeEach(async () => {
    await resetDb();
    await db().batch([
      db().prepare("INSERT INTO players (id, callsign, created_at, updated_at) VALUES (1, 'M1ABC', 0, 0), (2, 'G4WRA', 0, 0)"),
      db()
        .prepare(
          "INSERT INTO qrz_links (id, player_id, callsign, storage, key_hash, first_from, created_at) VALUES (1, 1, 'M1ABC', 'device', ?1, '2027-01-01', 0), (2, 1, 'G9XYZ', 'device', ?2, '2027-01-01', 0)",
        )
        .bind('a'.repeat(64), 'b'.repeat(64)),
    ]);
    await importRow('q1', 'qrz:M1ABC');
    await importRow('f1', 'file.adi');
    await contest('year', 'open', NOW + 300 * DAY);
    await contest('done', 'judging', NOW - DAY);
  });

  it('links log ids to contacts the member holds, replacing an edited one', async () => {
    await contact('fa', 'q1');
    await contact('fb', 'q1');
    await contact('fz', 'q1', 0, 2);
    await linkRecords(db(), { id: 1, player_id: 1 }, [
      [10, 'fa'],
      [11, 'fz'],
      [12, 'nope'],
    ]).run();
    await linkRecords(db(), { id: 1, player_id: 1 }, [[10, 'fb']]).run();
    await linkRecords(db(), { id: 2, player_id: 1 }, [[10, 'fb']]).run();
    expect(await records()).toEqual([
      { link_id: 1, logid: 10, fingerprint: 'fb' },
      { link_id: 2, logid: 10, fingerprint: 'fb' },
    ]);
  });

  it('binds one parameter set for 500 pairs', () => {
    const pairs = Array.from({ length: 500 }, (_, i): [number, string] => [i + 1, `f${i}`]);
    const stmt = linkRecords(db(), { id: 1, player_id: 1 }, pairs);
    expect(stmt).toBeTruthy();
  });

  it('sets aside a contact only QRZ sent and nothing still points at, in schemes open for uploads', async () => {
    await contact('gone', 'q1');
    await contact('other-link', 'q1');
    await contact('from-file', 'f1');
    await contact('by-hand', null, 1);
    await db().prepare("INSERT INTO qrz_records (link_id, logid, player_id, fingerprint) VALUES (2, 7, 1, 'other-link')").run();
    await excludeIfOrphaned(db(), 1, ['gone', 'other-link', 'from-file', 'by-hand', 'unknown'], 'q2', NOW).run();
    expect(await excluded()).toEqual([{ contest_id: 'year', fingerprint: 'gone', import_id: 'q2' }]);
  });

  it('re-scores the member only in schemes open for uploads', async () => {
    await queueQrzRescore(db(), 1, NOW).run();
    const r = (await db().prepare('SELECT contest_id, kind, detail_json FROM rescore_requests').all<Record<string, string>>()).results;
    expect(r).toEqual([{ contest_id: 'year', kind: 'entrant', detail_json: JSON.stringify({ player: 1, cause: 'qrz' }) }]);
  });
});
