/** 015 T022 (US3; FR-006): `admin summary`'s weekly counts, read only. */
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { summaryReport, summaryText } from './summary.js';

const db = () => env.DB;
const DAY = 86_400;
const NOW = Date.UTC(2027, 2, 15, 7) / 1000; // Monday 15 March 2027, 07:00 UTC

async function contest(id: string, status: string, startsAt: number, endsAt: number, closeAt: number) {
  await db()
    .prepare(
      "INSERT INTO contests (id, title, status, rules_json, rules_hash, starts_at, ends_at, uploads_close_at, created_at, updated_at) VALUES (?1, ?2, ?3, '{}', 'h', ?4, ?5, ?6, 0, 0)",
    )
    .bind(id, `Title ${id}`, status, startsAt, endsAt, closeAt)
    .run();
}
const player = (id: number) => db().prepare('INSERT INTO players (id, callsign, created_at, updated_at) VALUES (?1, ?2, 0, 0)').bind(id, `G${id}TST`).run();
const entry = (contestId: string, playerId: number, status = 'active') =>
  db()
    .prepare("INSERT INTO entries (contest_id, player_id, status, entered_at, entered_by, updated_at) VALUES (?1, ?2, ?3, 0, 'entrant', 0)")
    .bind(contestId, playerId, status)
    .run();
let importN = 0;
async function upload(playerId: number, contestId: string, at: number, accepted: number) {
  const id = `imp-${++importN}`;
  await db()
    .prepare(
      "INSERT INTO imports (id, player_id, client_token, mode, status, batch_count, records_accepted, created_at, updated_at, completed_at) VALUES (?1, ?2, ?1, 'merge', 'completed', 1, ?3, ?4, ?4, ?4)",
    )
    .bind(id, playerId, accepted, at)
    .run();
  await db().prepare('INSERT INTO import_finishes (import_id, contest_id, finished_at) VALUES (?1, ?2, ?3)').bind(id, contestId, at).run();
}
const contact = (playerId: number, fp: string, at: number) =>
  db()
    .prepare(
      "INSERT INTO contacts (player_id, fingerprint, station_call, station_source, worked_call, qso_at, band, mode, created_at, updated_at) VALUES (?1, ?2, 'G0TST', 'station_callsign', 'DL1ABC', ?3, '20m', 'SSB', 0, 0)",
    )
    .bind(playerId, fp, at)
    .run();
const usage = (day: string, rows: number) => db().prepare('INSERT INTO usage_daily (day, rows_written, uploads) VALUES (?1, ?2, 0)').bind(day, rows).run();

describe('admin summary', () => {
  it('counts each active contest: entrants, uploads and contacts this week and in total, days to close', async () => {
    const start = Date.UTC(2027, 0, 1) / 1000;
    const end = Date.UTC(2027, 10, 30, 23, 59, 59) / 1000;
    await contest('wae-2027', 'open', start, end, Date.UTC(2027, 11, 5) / 1000);
    await contest('old-2026', 'final', start - 400 * DAY, start - 80 * DAY, NOW - 40 * DAY);
    await contest('next-2028', 'draft', end + DAY, end + 300 * DAY, end + 310 * DAY);
    for (const p of [1, 2, 3, 4]) await player(p);
    await entry('wae-2027', 1);
    await entry('wae-2027', 2);
    await entry('wae-2027', 3);
    await entry('wae-2027', 4, 'withdrawn');
    await upload(1, 'wae-2027', NOW - 2 * DAY, 100);
    await upload(2, 'wae-2027', NOW - 6 * DAY, 50);
    await upload(1, 'wae-2027', NOW - 9 * DAY, 400); // last week
    await upload(1, 'old-2026', NOW - 1 * DAY, 7); // another contest
    await contact(1, 'a', start + DAY);
    await contact(1, 'b', start + 2 * DAY);
    await contact(2, 'c', start + 3 * DAY);
    await contact(2, 'd', start - DAY); // before the contest
    await contact(4, 'e', start + DAY); // withdrawn
    await usage('2027-03-10', 31_000);
    await usage('2027-03-14', 12_000);
    await usage('2027-03-01', 99_000); // outside the 7 days

    const r = await summaryReport(db(), NOW, null);
    expect(r.contests).toEqual([
      { id: 'wae-2027', title: 'Title wae-2027', status: 'open', entrants: 3, uploadsWeek: 2, contactsWeek: 150, contactsTotal: 3, daysToClose: 265 },
    ]);
    expect(r.health.busiestDay).toEqual({ day: '2027-03-10', rowsWritten: 31_000, share: 0.31, high: false });
    expect(summaryText(r)).toMatch(/wae-2027 +open +3 entrants; 2 uploads and 150 contacts this week; 3 contacts in all; uploads close in 265 days/);
  });

  it('includes a contest whose uploads closed in the last 4 weeks, and flags a busy day at 80 % (not 79,999 rows)', async () => {
    await contest('recent', 'judging', 0, NOW - 30 * DAY, NOW - 20 * DAY);
    await usage('2027-03-12', 79_999);
    let r = await summaryReport(db(), NOW, null);
    expect(r.contests.map((c) => [c.id, c.daysToClose])).toEqual([['recent', 0]]);
    expect(r.health.busiestDay!.high).toBe(false);
    await usage('2027-03-13', 80_000);
    r = await summaryReport(db(), NOW, null);
    expect(r.health.busiestDay).toMatchObject({ day: '2027-03-13', high: true });
  });

  it('with nothing active: no contests, and the health line from the country file and the last backup', async () => {
    await db()
      .prepare(
        "INSERT INTO country_file_versions (id, marker, source_url, retrieved_at, sha256, entity_count, prefix_count, exact_count, compiled_json) VALUES ('2027-03-11', 'VER20270310', 'u', ?1, 'h', 1, 1, 1, '{}')",
      )
      .bind(NOW - 4 * DAY)
      .run();
    const r = await summaryReport(db(), NOW, { ageDays: 12 });
    expect(r).toEqual({
      contests: [],
      health: { countryVersion: 'VER20270310', countryAgeDays: 4, backupAgeDays: 12, busiestDay: null },
    });
  });
});
