/** 005 T028: re-score requests (003/004) become scoring jobs (research R7). */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import g4oed1200 from './fixtures/logs/g4oed-1200.adi?raw';
import m1dst300 from './fixtures/logs/m1dst-300.adi?raw';
import { registerAs, registerContest, type Client } from './client.js';
import { resetDb } from './helpers.js';
import { expectRebuildEqual, finishAll, NOW, playerId, recordsOf, setupWae, upload, wae2027 } from './scoring-helpers.js';
import { deleteAccount } from '../src/entrants/deletion.js';
import { setDeclarations, withdraw, playerRescoreStmt } from '../src/entries/service.js';
import { scoringStep } from '../src/scoring/scheduled.js';

const db = () => env.DB;
let g: Client;
let m: Client;
let gid: number;
let mid: number;

async function runScoring(now = NOW) {
  const outcomes: string[] = [];
  for (let i = 0; i < 200; i++) {
    const r = await scoringStep(db(), now);
    outcomes.push(r.outcome);
    if (!r.again) break;
  }
  return outcomes;
}
const count = async (sql: string, ...b: unknown[]) =>
  (await db()
    .prepare(sql)
    .bind(...b)
    .first<{ n: number }>())!.n;
const request = (kind: string, detail: unknown) =>
  db()
    .prepare("INSERT INTO rescore_requests (contest_id, kind, detail_json, created_at) VALUES ('wae-2027', ?1, ?2, ?3)")
    .bind(kind, JSON.stringify(detail), NOW)
    .run();
const jobsFor = async () =>
  (await db().prepare('SELECT player_id, cause FROM scoring_jobs ORDER BY player_id').all<{ player_id: number; cause: string }>()).results;

beforeEach(async () => {
  await resetDb();
  await setupWae(['G4OED', 'M1DST']);
  ({ c: g } = await registerAs('G4OED', { now: NOW }));
  ({ c: m } = await registerAs('M1DST', { now: NOW }));
  gid = await playerId('G4OED');
  mid = await playerId('M1DST');
  for (const [c, adif] of [
    [g, g4oed1200],
    [m, m1dst300],
  ] as const) {
    const { importId } = await upload(c, recordsOf(adif));
    await finishAll(c, importId);
  }
});

describe('entrant requests', () => {
  it('alias, group, declaration and restore create a job for the contest', async () => {
    await db().batch([playerRescoreStmt(db(), gid, 'alias', NOW)]);
    expect(await runScoring()).toContain('job-done');
    expect(await jobsFor()).toEqual([{ player_id: gid, cause: 'alias' }]);
    expect(await count('SELECT COUNT(*) AS n FROM rescore_requests WHERE done_at IS NULL')).toBe(0);
    await expectRebuildEqual('wae-2027', gid);
  });

  it('withdrawal is done at once', async () => {
    await withdraw(db(), { contestId: 'wae-2027', entrant: { playerId: mid, callsign: 'M1DST' }, actor: { kind: 'entrant', playerId: mid }, now: NOW });
    await runScoring();
    expect(await jobsFor()).toEqual([]);
    expect(await count('SELECT COUNT(*) AS n FROM rescore_requests WHERE done_at IS NULL')).toBe(0);
  });

  it("deletion removes the player's contacts and results, but never a final contest's", async () => {
    await registerContest({ ...wae2027, id: 'wae-old' }, 'closed');
    await db().prepare("UPDATE contests SET status = 'final' WHERE id = 'wae-old'").run();
    await db()
      .prepare(
        "INSERT INTO credits (contest_id, board, player_id, key, fingerprint, qso_at, call, points, dims_json) VALUES ('wae-old', 'overall', ?1, 'DL', 'f', 0, 'DL1A', 1, '{}')",
      )
      .bind(mid)
      .run();
    await deleteAccount(db(), { playerId: mid, callsign: 'M1DST', actor: 'organiser:test', reason: 'asked', now: NOW });
    await runScoring();
    expect(await count('SELECT COUNT(*) AS n FROM contacts WHERE player_id = ?1', mid)).toBe(0);
    expect(await count('SELECT COUNT(*) AS n FROM imports WHERE player_id = ?1', mid)).toBe(0);
    expect(await count("SELECT COUNT(*) AS n FROM credits WHERE player_id = ?1 AND contest_id = 'wae-2027'", mid)).toBe(0);
    expect(await count("SELECT COUNT(*) AS n FROM scores WHERE player_id = ?1 AND contest_id = 'wae-2027'", mid)).toBe(0);
    expect(await count("SELECT COUNT(*) AS n FROM credits WHERE player_id = ?1 AND contest_id = 'wae-old'", mid)).toBe(1);
    expect(await count('SELECT COUNT(*) AS n FROM contacts WHERE player_id = ?1', gid)).toBeGreaterThan(0);
  });

  const left = async (id: number) => ({
    contacts: await count('SELECT COUNT(*) AS n FROM contacts WHERE player_id = ?1', id),
    imports: await count('SELECT COUNT(*) AS n FROM imports WHERE player_id = ?1', id),
    waiting: await count('SELECT COUNT(*) AS n FROM rescore_requests WHERE done_at IS NULL'),
  });
  const remove = () => deleteAccount(db(), { playerId: mid, callsign: 'M1DST', actor: 'organiser:test', reason: 'asked', now: NOW });

  it('deletion removes the contacts when every contest entered is final, and leaves the final results alone', async () => {
    await db().prepare("UPDATE contests SET status = 'final'").run();
    const results = async () =>
      JSON.stringify([
        (await db().prepare('SELECT * FROM credits WHERE player_id = ?1 ORDER BY contest_id, board, key, fingerprint').bind(mid).all()).results,
        (await db().prepare('SELECT * FROM scores WHERE player_id = ?1 ORDER BY contest_id, board').bind(mid).all()).results,
        (await db().prepare('SELECT * FROM entries WHERE player_id = ?1 ORDER BY contest_id').bind(mid).all()).results,
      ]);
    const [before, others] = [await results(), (await left(gid)).contacts];
    expect((await left(mid)).contacts).toBeGreaterThan(0);
    await remove();
    await runScoring();
    expect(await left(mid)).toEqual({ contacts: 0, imports: 0, waiting: 0 });
    expect(await results()).toBe(before);
    expect((await left(gid)).contacts).toBe(others);
  });

  it('deletion removes Year on the Air figures and account notices', async () => {
    await db().batch([
      db().prepare('INSERT INTO wrapped_years (year, period_from, period_to, country_version, published_at, members) VALUES (2026, 0, 1, ?1, 0, 2)').bind('v'),
      ...[mid, gid].map((id) => db().prepare("INSERT INTO wrapped_members (year, player_id, figures_json) VALUES (2026, ?1, '{}')").bind(id)),
      db().prepare("INSERT INTO account_notices (player_id, kind, detail_json, reason, at) VALUES (?1, 'primary-switched', '{}', 'r', 0)").bind(mid),
    ]);
    await remove();
    expect((await db().prepare('SELECT player_id FROM wrapped_members').all()).results).toEqual([{ player_id: gid }]);
    expect(await count('SELECT COUNT(*) AS n FROM account_notices')).toBe(0);
  });

  it('deletion removes the contacts of a member with no entries left', async () => {
    await db().prepare("UPDATE entries SET status = 'withdrawn' WHERE player_id = ?1").bind(mid).run();
    await db().prepare("UPDATE contests SET status = 'draft'").run();
    await remove();
    await runScoring();
    expect(await left(mid)).toEqual({ contacts: 0, imports: 0, waiting: 0 });
  });

  it("deletion still removes the contacts when a contest's rebuild closes its own requests first", async () => {
    await remove();
    // As rebuild.ts and rerun/run.ts do once a contest is rebuilt.
    await db().prepare("UPDATE rescore_requests SET done_at = ?1 WHERE contest_id = 'wae-2027' AND done_at IS NULL").bind(NOW).run();
    await runScoring();
    expect(await left(mid)).toEqual({ contacts: 0, imports: 0, waiting: 0 });
  });

  it('an incomplete entry completed later gets its credits from the declaration request', async () => {
    const withPower = {
      ...wae2027,
      id: 'wae-power',
      entry: { ...wae2027.entry, declarations: [{ id: 'power', label: 'Power', options: ['QRP', 'HIGH'], lock: 'never' }] },
    };
    await registerContest(withPower, 'open');
    const { importId } = await upload(g, recordsOf(g4oed1200).slice(0, 400));
    await finishAll(g, importId);
    expect(await count("SELECT COUNT(*) AS n FROM credits WHERE contest_id = 'wae-power'")).toBe(0);
    await setDeclarations(db(), {
      contestId: 'wae-power',
      entrant: { playerId: gid, callsign: 'G4OED' },
      actor: { kind: 'entrant', playerId: gid },
      declarations: { power: 'QRP' },
      now: NOW,
    });
    await runScoring();
    expect(await count("SELECT COUNT(*) AS n FROM credits WHERE contest_id = 'wae-power'")).toBeGreaterThan(0);
    await expectRebuildEqual('wae-power', gid);
  });
});

describe('list and country requests', () => {
  it('a list change creates jobs for entrants who worked a changed callsign, and for that callsign', async () => {
    const only = await db()
      .prepare(
        'SELECT worked_call AS c FROM contacts WHERE player_id = ?1 AND worked_call NOT IN (SELECT worked_call FROM contacts WHERE player_id = ?2) LIMIT 1',
      )
      .bind(gid, mid)
      .first<{ c: string }>();
    await request('list', { list: 'members', revision: 2, values: [only!.c] });
    await runScoring();
    expect((await jobsFor()).map((j) => j.player_id)).toEqual([gid]);
    await db().prepare('DELETE FROM scoring_jobs').run();
    await request('list', { list: 'members', revision: 3, values: ['M1DST'] });
    await runScoring();
    expect((await jobsFor()).map((j) => j.player_id)).toEqual([mid]);
  });

  it('a country change creates jobs only for entrants with matching contacts, 40 prefixes per step', async () => {
    await db().prepare("DELETE FROM contacts WHERE player_id = ?1 AND (worked_call GLOB 'R9X*' OR worked_call = 'GM3ZET')").bind(mid).run();
    await db()
      .prepare(
        "UPDATE contacts SET worked_call = 'GM3ZET' WHERE player_id = ?1 AND fingerprint = (SELECT MIN(fingerprint) FROM contacts WHERE player_id = ?1 AND worked_call GLOB 'GM3*')",
      )
      .bind(gid)
      .run();
    const fillers = Array.from({ length: 45 }, (_, i) => `QQ${i}`);
    await request('country', { from: 'a', to: '2027-03-14', prefixes: [...fillers, 'R9X'], exact: ['GM3ZET'] });
    const outcomes = await runScoring();
    expect(outcomes.slice(0, 3)).toEqual(['scanning', 'scanning', 'scanned']);
    expect((await jobsFor()).map((j) => [j.player_id, j.cause])).toEqual([[gid, 'country']]);
  });

  it("completes the request and adds the count to 003's changelog entry", async () => {
    await db()
      .prepare(
        "INSERT INTO changelog_entries (contest_id, at, kind, text, detail_json) VALUES ('wae-2027', ?1, 'country-file', 'Country file updated to 2027-03-14.', ?2)",
      )
      .bind(NOW, JSON.stringify({ from: 'a', to: '2027-03-14' }))
      .run();
    // Make G4OED's stored total wrong so its rebuild changes it.
    await db().prepare("UPDATE scores SET total = total + 5 WHERE player_id = ?1 AND board = 'overall'").bind(gid).run();
    await request('country', { from: 'a', to: '2027-03-14', prefixes: ['G', 'M', 'D', 'R', 'U', 'E', 'F', 'I', 'P', 'K', 'V', 'Z', '2'], exact: [] });
    await runScoring();
    expect(await count('SELECT COUNT(*) AS n FROM rescore_requests WHERE done_at IS NULL')).toBe(0);
    const entry = (await db()
      .prepare("SELECT text, detail_json FROM changelog_entries WHERE kind = 'country-file'")
      .first<{ text: string; detail_json: string }>())!;
    expect(entry.text).toBe("Country file updated to 2027-03-14. 1 entrant's total changed.");
    expect(JSON.parse(entry.detail_json)).toMatchObject({ entrantsChanged: 1 });
  });

  it('013: entrants the update did not touch get the versions now in force, so a full rebuild is identical', async () => {
    // Found by the season rehearsal: after a country-file update only affected entrants were re-scored,
    // so the others kept the old file's version stamp and `scoring rebuild` reported a difference.
    const versionsOf = async (pid: number) =>
      (await db().prepare("SELECT versions_json AS v FROM scores WHERE player_id = ?1 AND board = 'overall'").bind(pid).first<{ v: string }>())!.v;
    const current = await versionsOf(mid);
    const old = JSON.stringify({ ...(JSON.parse(current) as object), country: '2026-11-30' });
    await db().prepare('UPDATE scores SET versions_json = ?1').bind(old).run();
    // A change that touches only G4OED's contacts: M1DST gets no job.
    await db()
      .prepare("UPDATE contacts SET worked_call = 'GM3ZET' WHERE player_id = ?1 AND fingerprint = (SELECT MIN(fingerprint) FROM contacts WHERE player_id = ?1)")
      .bind(gid)
      .run();
    await request('country', { from: '2026-11-30', to: 'now', prefixes: [], exact: ['GM3ZET'] });
    await runScoring();
    expect((await jobsFor()).map((j) => j.player_id)).toEqual([gid]);
    expect(await versionsOf(gid)).toBe(current);
    expect(await versionsOf(mid)).toBe(current);
    expect(await count('SELECT COUNT(*) AS n FROM scores WHERE versions_json <> ?1', current)).toBe(0);
  });

  it('013: a final contest keeps its stamps (its results are frozen)', async () => {
    const before = (await db().prepare('SELECT versions_json AS v FROM scores ORDER BY player_id, board').all<{ v: string }>()).results;
    await db().prepare("UPDATE scores SET versions_json = 'frozen'").run();
    await db().prepare("UPDATE contests SET status = 'final' WHERE id = 'wae-2027'").run();
    await request('country', { from: 'a', to: 'b', prefixes: [], exact: ['GM3ZET'] });
    await runScoring();
    expect(await count("SELECT COUNT(*) AS n FROM scores WHERE versions_json <> 'frozen'")).toBe(0);
    expect(before.length).toBeGreaterThan(0);
  });
});
