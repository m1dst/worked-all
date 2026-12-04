/**
 * 016 T018: migration 0009 adds the entrant's own outdoor references to contacts, each at most 32
 * characters, NULL for every contact stored before it.
 */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { resetDb } from './helpers.js';

const db = () => env.DB;

async function player(): Promise<number> {
  await db().prepare("INSERT INTO players (callsign, status, created_at, updated_at) VALUES ('G0TST', 'active', 0, 0)").run();
  return (await db().prepare("SELECT id FROM players WHERE callsign = 'G0TST'").first<{ id: number }>())!.id;
}

const insert = (id: number, fp: string, cols = '', vals = '') =>
  db()
    .prepare(
      `INSERT INTO contacts (player_id, fingerprint, station_call, station_source, worked_call, qso_at, band, mode, created_at, updated_at${cols}) VALUES (?1, '${fp}', 'G0TST', 'assumed', 'G4AND', 1, '40m', 'SSB', 0, 0${vals})`,
    )
    .bind(id)
    .run();

describe('migration 0009_own_refs', () => {
  beforeEach(() => resetDb());

  it('adds my_pota_ref, my_sota_ref and my_wwff_ref to contacts', async () => {
    const cols = (await db().prepare('PRAGMA table_info(contacts)').all<{ name: string }>()).results.map((c) => c.name);
    expect(cols).toEqual(expect.arrayContaining(['my_pota_ref', 'my_sota_ref', 'my_wwff_ref']));
  });

  it('a contact stored without them reads NULL', async () => {
    const id = await player();
    await insert(id, 'old');
    expect(await db().prepare("SELECT my_pota_ref, my_sota_ref, my_wwff_ref FROM contacts WHERE fingerprint = 'old'").first()).toEqual({
      my_pota_ref: null,
      my_sota_ref: null,
      my_wwff_ref: null,
    });
  });

  it('refuses a value over 32 characters', async () => {
    const id = await player();
    await insert(id, 'ok', ', my_pota_ref', `, '${'G'.repeat(32)}'`);
    for (const col of ['my_pota_ref', 'my_sota_ref', 'my_wwff_ref'])
      await expect(insert(id, `long-${col}`, `, ${col}`, `, '${'G'.repeat(33)}'`)).rejects.toThrow(/CHECK/);
  });
});
