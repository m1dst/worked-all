/** 029 T007 (research R2, R3): which of a member's contacts count in a Year on the Air, read in pages. */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { contactsThatCount, earlierContacts, membersForYear } from '../../src/wrapped/read.js';
import { resetDb } from '../helpers.js';

const db = () => env.DB;
const T = (m: number, d = 15) => Date.UTC(2026, m - 1, d, 12) / 1000;
let seq = 0;

async function contest(id: string, from: number, to: number, status = 'open') {
  await db()
    .prepare(
      "INSERT INTO contests (id, title, status, rules_json, rules_hash, starts_at, ends_at, uploads_close_at, created_at, updated_at) VALUES (?1, ?1, ?2, '{}', 'h', ?3, ?4, ?4, 0, 0)",
    )
    .bind(id, status, from, to)
    .run();
}
async function player(id: number, call: string, status = 'active') {
  await db().prepare('INSERT INTO players (id, callsign, status, created_at, updated_at) VALUES (?1, ?2, ?3, 0, 0)').bind(id, call, status).run();
}
function contactStmt(pid: number, at: number, opts: { fp?: string; station?: string; source?: string } = {}) {
  const fp = opts.fp ?? `fp${++seq}`;
  return db()
    .prepare(
      "INSERT INTO contacts (player_id, fingerprint, station_call, station_source, worked_call, qso_at, band, mode, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, 'DL1TST', ?5, '20m', 'SSB', 0, 0)",
    )
    .bind(pid, fp, opts.station ?? 'G4WRA', opts.source ?? 'station_callsign', at);
}
const contact = (pid: number, at: number, opts: Parameters<typeof contactStmt>[2] = {}) => contactStmt(pid, at, opts).run();
const FROM = T(1, 1) - 12 * 3600;
const TO = T(12, 1) - 12 * 3600;
const fps = async (pid: number) => (await contactsThatCount(db(), pid, FROM, TO)).map((q) => q.fingerprint).sort();

describe('contacts that count', () => {
  beforeEach(async () => {
    await resetDb();
    seq = 0;
    await contest('a', T(1, 1), T(7, 1));
    await contest('b', T(6, 1), T(12, 31));
    await player(1, 'G4WRA');
  });

  it('counts a contact in the period that lies in some contest', async () => {
    await contact(1, T(3), { fp: 'in-a' });
    await contact(1, T(12, 10), { fp: 'after-period' });
    await expect(fps(1)).resolves.toEqual(['in-a']);
  });

  it('counts a contact in a contest that is judging or final, as at results night', async () => {
    await db().prepare('DELETE FROM contests').run();
    await contest('j', T(1, 1), T(3, 1), 'judging');
    await contest('f', T(3, 1), T(6, 1), 'final');
    await contact(1, T(2), { fp: 'in-judging' });
    await contact(1, T(4), { fp: 'in-final' });
    await expect(fps(1)).resolves.toEqual(['in-final', 'in-judging']);
  });

  it('does not count a contact in no contest, or only in a draft one', async () => {
    await db().prepare('DELETE FROM contests').run();
    await contest('d', T(1, 1), T(12, 31), 'draft');
    await contact(1, T(3), { fp: 'draft-only' });
    await expect(fps(1)).resolves.toEqual([]);
  });

  it('a contact excluded from one contest still counts when another contest covers it', async () => {
    await contact(1, T(6, 15), { fp: 'both' });
    await contact(1, T(3), { fp: 'only-a' });
    await db().batch([
      db().prepare("INSERT INTO contact_exclusions (player_id, contest_id, fingerprint, created_at) VALUES (1, 'a', 'both', 0)"),
      db().prepare("INSERT INTO contact_exclusions (player_id, contest_id, fingerprint, created_at) VALUES (1, 'a', 'only-a', 0)"),
    ]);
    await expect(fps(1)).resolves.toEqual(['both']);
  });

  it('does not count a contact a judge disallowed, unless the disallowance was undone', async () => {
    await contact(1, T(3), { fp: 'dis' });
    await contact(1, T(4), { fp: 'undone' });
    await db().batch([
      db().prepare(
        "INSERT INTO adjustments (contest_id, player_id, kind, fingerprint, public_reason, phase, made_by, made_at) VALUES ('a', 1, 'disallow', 'dis', 'r', 'judging', 'o', 0)",
      ),
      db().prepare(
        "INSERT INTO adjustments (contest_id, player_id, kind, fingerprint, public_reason, phase, made_by, made_at, undone_by, undone_at) VALUES ('a', 1, 'disallow', 'undone', 'r', 'judging', 'o', 0, 'o', 1)",
      ),
    ]);
    await expect(fps(1)).resolves.toEqual(['undone']);
  });

  it('counts contacts under an approved alias, not under a revoked one', async () => {
    await db().batch([
      db().prepare("INSERT INTO player_aliases (player_id, callsign, status, created_at) VALUES (1, 'M0WRA', 'approved', 0)"),
      db().prepare("INSERT INTO player_aliases (player_id, callsign, status, created_at) VALUES (1, 'G4OLD', 'revoked', 0)"),
    ]);
    await contact(1, T(3), { fp: 'alias', station: 'M0WRA' });
    await contact(1, T(3), { fp: 'revoked', station: 'G4OLD' });
    await contact(1, T(3), { fp: 'assumed', station: 'G4OLD', source: 'assumed' });
    await expect(fps(1)).resolves.toEqual(['alias', 'assumed']);
  });

  it('reads every contact of a big log, in pages', async () => {
    const stmts = Array.from({ length: 12_001 }, (_, i) => contactStmt(1, T(2) + i));
    for (let i = 0; i < stmts.length; i += 500) await db().batch(stmts.slice(i, i + 500));
    expect((await contactsThatCount(db(), 1, FROM, TO, 5_000)).length).toBe(12_001);
  });

  it('earlier contacts are those before the period, by the same rules', async () => {
    await contest('old', T(1, 1) - 400 * 86400, T(1, 1) - 1);
    await contact(1, T(1, 1) - 100 * 86400, { fp: 'last-year' });
    await contact(1, T(3), { fp: 'this-year' });
    expect((await earlierContacts(db(), 1, FROM)).map((q) => q.fingerprint)).toEqual(['last-year']);
  });

  it('members for the year are active players, with their choice and approved aliases', async () => {
    await player(2, 'G4WRB', 'suspended');
    await player(3, 'G4WRC', 'deleted');
    await player(4, 'G4WRD');
    await db().batch([
      db().prepare("UPDATE players SET wrapped_choice = 'none' WHERE id = 4"),
      db().prepare("INSERT INTO player_aliases (player_id, callsign, status, created_at) VALUES (1, 'M0WRA', 'approved', 0)"),
    ]);
    expect(await membersForYear(db())).toEqual([
      { playerId: 1, callsign: 'G4WRA', choice: 'public', aliases: ['M0WRA'] },
      { playerId: 4, callsign: 'G4WRD', choice: 'none', aliases: [] },
    ]);
  });
});
