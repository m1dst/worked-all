/** 031 T017 (research R5–R7; FR-004, FR-006, FR-007, SC-002, SC-003): gathering an issue's figures. */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import alphabet2028 from '../../../../contests/presets/alphabet-2028.json';
import { recentActivity } from '../../src/public/activity.js';
import { emptyFacts, type IssueFacts } from '../../src/newsletter/facts.js';
import { gatherSection, SECTIONS, type GatherContext } from '../../src/newsletter/gather.js';
import { createD1RefStore } from '../../src/refdata/d1-store.js';
import { registerContest } from '../client.js';
import { countingDb, DAY, HOUR, resetDb } from '../helpers.js';
import { setupWae } from '../scoring-helpers.js';

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
const sets = { ...alphabet2028, id: 'abc', title: 'Alphabet', bonuses: [{ kind: 'completeSet', points: 26, label: 'Full alphabet' }] };
/** Monday 29 November 2027, the issue's week (2027-W48); gathered at the Monday 07:00 send. */
const MONDAY = Date.UTC(2027, 10, 29) / 1000;
const SEND = MONDAY + 7 * DAY + 7 * HOUR;
const IN_WEEK = MONDAY + 2 * DAY;
const db = () => env.DB;

const ctxOf = (d: D1Database = db()): GatherContext => ({ db: d, store: createD1RefStore(d), monday: MONDAY, now: SEND });
const fresh = (): IssueFacts => emptyFacts('2027-W48', '2027-11-29', '2027-12-05', SEND);

async function gather(...names: (typeof SECTIONS)[number][]): Promise<IssueFacts> {
  const f = fresh();
  for (const n of names) await gatherSection(n, ctxOf(), f);
  return f;
}

let nextId = 100;
async function member(
  callsign: string,
  opts: {
    contest?: string;
    total?: number;
    entities?: string[];
    status?: string;
    player?: string;
    firstUpload?: number | null;
    completedAt?: number | null;
  } = {},
): Promise<number> {
  const id = nextId++;
  const contest = opts.contest ?? 'abc';
  const ents = opts.entities ?? [];
  await db().batch([
    db()
      .prepare('INSERT INTO players (id, callsign, status, created_at, updated_at) VALUES (?1, ?2, ?3, 0, 0)')
      .bind(id, callsign, opts.player ?? 'active'),
    db()
      .prepare(
        "INSERT INTO entries (contest_id, player_id, status, entered_at, entered_by, first_upload_at, updated_at) VALUES (?1, ?2, ?3, 0, 'entrant', ?4, 0)",
      )
      .bind(contest, id, opts.status ?? 'active', opts.firstUpload === undefined ? 1 : opts.firstUpload),
    db()
      .prepare(
        `INSERT INTO scores (contest_id, board, player_id, total, entities, credits, reached_at, completed_at, breakdown_json, bonuses_json, versions_json, engine_version, rules_hash, computed_at)
         VALUES (?1, 'overall', ?2, ?3, ?4, ?4, 1, ?5, '{}', '[]', '{}', 'test', 'test', 0)`,
      )
      .bind(contest, id, opts.total ?? ents.length, ents.length, opts.completedAt ?? null),
    ...ents.map((e) =>
      db()
        .prepare(
          "INSERT INTO credits (contest_id, board, player_id, key, fingerprint, qso_at, call, points, dims_json) VALUES (?1, 'overall', ?2, ?3, ?4, 1, 'X1X', 1, ?5)",
        )
        .bind(contest, id, e, `${callsign}|${e}`, JSON.stringify({ entity: e })),
    ),
  ]);
  return id;
}

const line = (contest: string, player: number, at: number, label: string, key: string | null) =>
  db().prepare('INSERT INTO activity (contest_id, player_id, at, label, key) VALUES (?1, ?2, ?3, ?4, ?5)').bind(contest, player, at, label, key).run();

const snapshot = (player: number, rank: number, total: number, week = '2027-W48') =>
  db()
    .prepare("INSERT INTO rank_snapshots (contest_id, board, week, player_id, rank, total) VALUES ('abc', 'overall', ?1, ?2, ?3, ?4)")
    .bind(week, player, rank, total)
    .run();

beforeEach(async () => {
  await resetDb(env.DB);
  nextId = 100;
  await setupWae(['G4OED']);
  await registerContest(sets, 'open');
});

describe('the week in numbers', () => {
  it("equals activity_weeks' '*' row for this week and last", async () => {
    await db().batch([
      db().prepare("INSERT INTO activity_weeks (contest_id, week, uploads, uploaders, accepted) VALUES ('*', '2027-W48', 40, 12, 900)"),
      db().prepare("INSERT INTO activity_weeks (contest_id, week, uploads, uploaders, accepted) VALUES ('*', '2027-W47', 30, 12, 1000)"),
      db().prepare("INSERT INTO activity_weeks (contest_id, week, uploads, uploaders, accepted) VALUES ('abc', '2027-W48', 99, 99, 99)"),
    ]);
    const f = await gather('numbers');
    expect(f.quiet).toBe(false);
    expect(f.numbers).toEqual({ contacts: { now: 900, before: 1000 }, uploaders: { now: 12, before: 12 }, uploads: { now: 40, before: 30 } });
  });

  it('a week with no uploads is quiet', async () => {
    expect((await gather('numbers')).quiet).toBe(true);
    await db().prepare("INSERT INTO activity_weeks (contest_id, week, uploads, hand) VALUES ('*', '2027-W48', 0, 5)").run();
    const f = await gather('numbers');
    expect(f.quiet).toBe(true);
    expect(f.numbers).toBeUndefined();
  });
});

describe('On the move', () => {
  it('names climbers and a new leader against the start-of-week snapshot', async () => {
    const a = await member('G4AAA', { total: 30 });
    const b = await member('G4BBB', { total: 20 });
    const c = await member('G4CCC', { total: 10 });
    const d = await member('G4DDD', { total: 5 });
    await snapshot(b, 1, 20);
    await snapshot(c, 2, 9);
    await snapshot(a, 3, 8);
    await snapshot(d, 4, 9); // fell from 9 to 5 (a disallowance): never a climber
    const f = await gather('moves');
    expect(f.moves).toEqual([
      {
        scheme: 'abc',
        title: 'Alphabet',
        path: '/contests/abc/leaderboards/overall',
        leader: 'G4AAA',
        climbers: [{ callsign: 'G4AAA', from: 3, to: 1 }],
        more: 0,
      },
    ]);
  });

  it('is left out without the snapshot (the job stopped)', async () => {
    const a = await member('G4AAA', { total: 30 });
    await snapshot(a, 2, 1, '2027-W47');
    expect((await gather('moves')).moves).toBeUndefined();
  });

  it('lists at most 5 climbers, biggest gain first, then "more"', async () => {
    for (let i = 0; i < 8; i++) {
      const id = await member(`M${i}AAA`, { total: 100 - i });
      await snapshot(id, 20 - i, 1);
    }
    const m = (await gather('moves')).moves![0]!;
    expect(m.climbers).toHaveLength(5);
    expect(m.more).toBe(3);
    expect(m.climbers[0]).toEqual({ callsign: 'M0AAA', from: 20, to: 1 });
  });
});

describe('New on the board and Catch of the week', () => {
  it("are this week's activity lines, as the public activity shows them", async () => {
    const a = await member('G4AAA', { entities: ['Q', 'A'] });
    const b = await member('G4BBB', { entities: ['A'] });
    const gone = await member('G4WDN', { status: 'withdrawn', entities: ['Z'] });
    await line('abc', a, MONDAY - DAY, 'Last week', 'B');
    await line('abc', a, IN_WEEK, 'A · 20m', 'A');
    await line('abc', a, IN_WEEK + 1, 'Q · 20m', 'Q');
    await line('abc', b, IN_WEEK + 2, 'A · 40m', 'A');
    await line('abc', gone, IN_WEEK + 3, 'Z · 6m', 'Z');
    await line('abc', b, IN_WEEK + 4, 'No key', null);
    const f = await gather('newOnBoard', 'catch');
    expect(f.newOnBoard).toEqual({
      items: [
        { callsign: 'G4BBB', label: 'No key', scheme: 'abc' },
        { callsign: 'G4BBB', label: 'A · 40m', scheme: 'abc' },
        { callsign: 'G4AAA', label: 'Q · 20m', scheme: 'abc' },
        { callsign: 'G4AAA', label: 'A · 20m', scheme: 'abc' },
      ],
      more: 0,
      path: '/contests/abc/activity',
    });
    // The same lines the public activity view gives (withdrawn entrants left out).
    const pub = (await recentActivity(db(), { contestId: 'abc', limit: 10 })).filter((l) => l.on >= '2027-11-29').map((l) => l.label);
    expect(f.newOnBoard!.items.map((i) => i.label)).toEqual(pub);
    // Q is held by 1 member (A by 2); the withdrawn entrant's Z isn't considered.
    expect(f.catch).toEqual({ callsign: 'G4AAA', label: 'Q · 20m', scheme: 'abc', holders: 1 });
  });

  it('Catch of the week: ties go to the earliest line, and lines without a key are skipped', async () => {
    const a = await member('G4AAA', { entities: ['A'] });
    const b = await member('G4BBB', { entities: ['B'] });
    await line('abc', b, IN_WEEK, 'unkeyed', null);
    await line('abc', a, IN_WEEK + 1, 'A · 20m', 'A');
    await line('abc', b, IN_WEEK + 2, 'B · 20m', 'B');
    expect((await gather('catch')).catch).toMatchObject({ callsign: 'G4AAA', holders: 1 });
  });

  it('New on the board lists 5 and "more"', async () => {
    const a = await member('G4AAA');
    for (let i = 0; i < 8; i++) await line('abc', a, IN_WEEK + i, `L${i}`, null);
    expect((await gather('newOnBoard')).newOnBoard).toMatchObject({ more: 3 });
  });
});

describe('Welcome, Set complete! and Nearly there', () => {
  it('welcomes first-ever uploaders only', async () => {
    await member('G4NEW', { firstUpload: IN_WEEK });
    await member('G4OLD', { firstUpload: MONDAY - 30 * DAY });
    const old = (await db().prepare("SELECT id FROM players WHERE callsign = 'G4OLD'").first<{ id: number }>())!.id;
    // An older member's first upload to another scheme this week is not a welcome.
    await db()
      .prepare(
        "INSERT INTO entries (contest_id, player_id, status, entered_at, entered_by, first_upload_at, updated_at) VALUES ('wae-2027', ?1, 'active', 0, 'entrant', ?2, 0)",
      )
      .bind(old, IN_WEEK)
      .run();
    await member('G4WDN', { firstUpload: IN_WEEK, status: 'withdrawn' });
    await member('G4DEL', { firstUpload: IN_WEEK, player: 'deleted' });
    expect((await gather('welcome')).welcome).toEqual({ callsigns: ['G4NEW'], more: 0 });
  });

  it('Set complete! from scores.completed_at this week', async () => {
    await member('G4SET', { entities: LETTERS, completedAt: IN_WEEK });
    await member('G4EAR', { entities: LETTERS, completedAt: MONDAY - DAY });
    expect((await gather('complete')).complete).toEqual({ items: [{ callsign: 'G4SET', what: 'Full alphabet', scheme: 'abc' }], more: 0 });
  });

  it("Nearly there is 030's nearlyThere, with how far along", async () => {
    await member('G4ACA', { entities: LETTERS.filter((l) => l !== 'Q') });
    await member('G4BBB', { entities: LETTERS.filter((l) => l !== 'X' && l !== 'Z') });
    await member('G4CCC', { entities: LETTERS.slice(5) });
    expect((await gather('nearly')).nearly).toEqual({
      items: [
        { callsign: 'G4ACA', target: 'Full alphabet', needed: 1, missing: ['Q'], percent: 96, scheme: 'abc' },
        { callsign: 'G4BBB', target: 'Full alphabet', needed: 2, missing: ['X', 'Z'], percent: 92, scheme: 'abc' },
      ],
      more: 0,
    });
  });
});

describe('Coming up, Results, Year on the Air and the leaderboards', () => {
  it('Coming up: the next 14 days of starts, ends and upload deadlines', async () => {
    await registerContest(
      { ...sets, id: 'soon', title: 'Soon', period: { start: '2027-12-10T00:00:00Z', end: '2028-03-01T00:00:00Z', uploadsCloseAt: '2028-03-05T00:00:00Z' } },
      'published',
    );
    await registerContest(
      {
        ...sets,
        id: 'ending',
        title: 'Ending',
        period: { start: '2027-01-01T00:00:00Z', end: '2027-12-12T00:00:00Z', uploadsCloseAt: '2027-12-30T00:00:00Z' },
      },
      'open',
    );
    const f = await gather('comingUp');
    expect(f.comingUp).toEqual([
      { at: '2027-12-10', text: 'Soon starts', path: '/contests/soon' },
      { at: '2027-12-12', text: 'Ending ends', path: '/contests/ending' },
    ]);
  });

  it('Results: final results published this week, winners and fun awards', async () => {
    const w = await member('G4WIN');
    const o = await member('M0OWL');
    await db().batch([
      db()
        .prepare(
          "INSERT INTO result_revisions (contest_id, revision, kind, published_at, published_by, reason, versions_json, engine_version, rules_hash) VALUES ('abc', 1, 'final', ?1, 'x', 'x', '{}', 'x', 'x')",
        )
        .bind(IN_WEEK),
      db()
        .prepare(
          "INSERT INTO award_results (contest_id, revision, award_id, place, seq, title, board, player_id, callsign, score) VALUES ('abc', 1, 'winner', 1, 0, 'Alphabet Soup 2028 Winner', 'overall', ?1, 'G4WIN', 26)",
        )
        .bind(w),
      db()
        .prepare(
          "INSERT INTO award_results (contest_id, revision, award_id, place, seq, title, board, player_id, callsign, score) VALUES ('abc', 1, 'winner', 2, 0, 'Alphabet Soup 2028 Winner', 'overall', ?1, 'M0OWL', 20)",
        )
        .bind(o),
      db()
        .prepare(
          "INSERT INTO fun_award_results (contest_id, revision, kind, seq, player_id, callsign, measure, figure, joint) VALUES ('abc', 1, 'night-owl', 0, ?1, 'M0OWL', 1, '40%', 0)",
        )
        .bind(o),
    ]);
    expect((await gather('results')).results).toEqual([
      {
        scheme: 'abc',
        title: 'Alphabet',
        path: '/contests/abc/results',
        winners: [{ title: 'Alphabet Soup 2028 Winner', callsign: 'G4WIN' }],
        fun: [{ title: 'Night Owl', callsigns: ['M0OWL'] }],
      },
    ]);
  });

  it('Year on the Air published (and showing) this week', async () => {
    const ins = (year: number, at: number, showing: number) =>
      db()
        .prepare("INSERT INTO wrapped_years (year, period_from, period_to, country_version, published_at, showing, members) VALUES (?1, 0, 1, 'v', ?2, ?3, 1)")
        .bind(year, at, showing)
        .run();
    await ins(2026, MONDAY - 300 * DAY, 1);
    expect((await gather('wrapped')).wrapped).toBeUndefined();
    await ins(2027, IN_WEEK, 1);
    expect((await gather('wrapped')).wrapped).toEqual({ year: 2027, path: '/wrapped/2027' });
  });

  it('the leaderboards of the open schemes', async () => {
    expect((await gather('leaderboards')).leaderboards).toEqual([
      { title: 'Worked All Europe 2027', path: '/contests/wae-2027/leaderboards' },
      { title: 'Alphabet', path: '/contests/abc/leaderboards' },
    ]);
  });
});

describe('privacy and budget', () => {
  it('reads under 10,000 rows for 300 members, never `contacts`, keeping public fields only', async () => {
    const ids: number[] = [];
    for (let i = 0; i < 300; i++)
      ids.push(await member(`M${i}ABC`, { total: 300 - i, entities: LETTERS.slice(0, 10 + (i % 15)), firstUpload: i < 3 ? IN_WEEK : 1 }));
    for (let i = 0; i < 300; i++) await snapshot(ids[i]!, ((i + 7) % 300) + 1, 0);
    for (let i = 0; i < 40; i++) await line('abc', ids[i]!, IN_WEEK + i, `${LETTERS[i % 26]} · 20m`, LETTERS[i % 26]!);
    await db().prepare("INSERT INTO activity_weeks (contest_id, week, uploads, uploaders, accepted) VALUES ('*', '2027-W48', 40, 30, 4000)").run();
    const c = countingDb(env.DB);
    const f = fresh();
    const per: string[] = [];
    for (const n of SECTIONS) {
      const before = c.rowsRead();
      await gatherSection(n, ctxOf(c.db), f);
      per.push(`${n}=${c.rowsRead() - before}`);
    }
    const rows = c.rowsRead();
    // Measured 9,242 (2026-12-13): catch 5,608, moves 1,204, nearly 919, welcome 910.
    expect(rows, per.join(' ')).toBeLessThan(10_000);
    expect(c.heaviest(1000).some((h) => /\bcontacts\b/.test(h.sql))).toBe(false);
    expect(f.moves?.[0]?.climbers.length).toBe(5);
    expect(f.catch).toBeDefined();
    expect(f.welcome?.callsigns).toHaveLength(3);
    // Only callsigns, counts and labels: no player ids, keys or addresses.
    const json = JSON.stringify(f);
    expect(json).not.toMatch(/player_?id|"key"|@/i);
  });
});
