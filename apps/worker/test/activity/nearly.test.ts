/** 030 T028 (contracts/http.md; research R10; US5): Nearly there, from what scoring already stores. */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import alphabet2028 from '../../../../contests/presets/alphabet-2028.json';
import bingo2028 from '../../../../contests/presets/bingo-2028.json';
import { NEARLY_THERE, nearlyThere } from '../../src/activity/scheme.js';
import { addOrganiser } from '../../src/organisers/role.js';
import { createD1RefStore } from '../../src/refdata/d1-store.js';
import { DAY, registerAs, registerContest, type Client } from '../client.js';
import { countingDb, resetDb } from '../helpers.js';
import { NOW, setupWae } from '../scoring-helpers.js';

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
const sets = { ...alphabet2028, id: 'abc', bonuses: [{ kind: 'completeSet', points: 26, label: 'Full alphabet' }] };
const board = (doc: { leaderboards: { id: string; hidden?: boolean }[] }) => doc.leaderboards.find((b) => !b.hidden)!.id;
let org: Client;

async function member(id: number, callsign: string, contest: string, entities: string[], breakdown: object = {}) {
  const b = board(contest === 'abc' ? sets : bingo2028);
  await env.DB.batch([
    env.DB.prepare("INSERT INTO players (id, callsign, status, created_at, updated_at) VALUES (?1, ?2, 'active', 0, 0)").bind(id, callsign),
    env.DB.prepare(
      `INSERT INTO scores (contest_id, board, player_id, total, entities, credits, reached_at, completed_at, breakdown_json, bonuses_json, versions_json, engine_version, rules_hash, computed_at)
       VALUES (?1, ?2, ?3, ?4, ?4, ?4, NULL, NULL, ?5, '[]', '{}', 'test', 'test', 0)`,
    ).bind(contest, b, id, entities.length, JSON.stringify(breakdown)),
    ...entities.map((e, i) =>
      env.DB.prepare(
        "INSERT INTO credits (contest_id, board, player_id, key, fingerprint, qso_at, call, points, dims_json) VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'X1X', 1, ?7)",
      ).bind(contest, b, id, e, `${callsign}|${e}`, NOW - i, JSON.stringify({ entity: e })),
    ),
  ]);
}

beforeEach(async () => {
  await resetDb();
  await setupWae(['G4OED']);
  ({ c: org } = await registerAs('G4OED', { now: NOW - DAY }));
  org.now = NOW;
  await addOrganiser(env.DB, { callsign: 'G4OED', actor: 'organiser:cli', reason: 'test', now: NOW - DAY });
  await registerContest(sets, 'open');
});

describe('complete sets', () => {
  it('lists members within 2 of the whole set, closest first, with what they still need', async () => {
    expect(NEARLY_THERE).toBe(2);
    await member(
      101,
      'G4ACA',
      'abc',
      LETTERS.filter((l) => l !== 'Q'),
    );
    await member(
      102,
      'G4BBB',
      'abc',
      LETTERS.filter((l) => l !== 'X' && l !== 'Z'),
    );
    await member(103, 'G4CCC', 'abc', LETTERS.slice(3));
    await member(104, 'G4DDD', 'abc', LETTERS);
    const r = await org.get('/organiser/activity/schemes/abc/nearly');
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(r.headers.get('Cache-Control')).toBe('no-store');
    expect(r.json).toEqual({
      kind: 'sets',
      items: [
        { callsign: 'G4ACA', target: 'Full alphabet', needed: 1, missing: [{ label: 'Q' }] },
        { callsign: 'G4BBB', target: 'Full alphabet', needed: 2, missing: [{ label: 'X' }, { label: 'Z' }] },
      ],
    });
  });

  it('shows at most 20, and reads only the board’s scores and those members’ credits, re-scoring nothing', async () => {
    for (let i = 0; i < 25; i++) await member(200 + i, `M${i}AAA`, 'abc', LETTERS.slice(1 + (i % 2)));
    const c = countingDb(env.DB);
    const r = await nearlyThere(c.db, createD1RefStore(c.db), 'abc', NOW);
    expect(r!.items.length).toBe(20);
    expect(r!.items.slice(0, 13).every((x) => x.needed === 1)).toBe(true);
    expect(c.rowsRead()).toBeLessThan(2000);
    // Nothing is re-scored: scoring would write scores and credits.
    expect(c.rowsWritten()).toBe(0);
  });
});

describe('bingo', () => {
  it('lists members within 2 of a full card', async () => {
    await registerContest(bingo2028, 'open');
    const values = LETTERS.slice(0, 24);
    const card = [...values.slice(0, 12), 'FREE', ...values.slice(12)];
    const cardOf = (id: number) =>
      env.DB.prepare('INSERT INTO bingo_cards (contest_id, player_id, callsign, targets) SELECT ?1, id, callsign, ?2 FROM players WHERE id = ?3')
        .bind(bingo2028.id, JSON.stringify(card), id)
        .run();
    const marks = card.filter((t) => t !== 'FREE');
    await member(301, 'G4NEA', bingo2028.id, marks.slice(1), { squares: 24, lines: 4, fullHouse: 0 });
    await cardOf(301);
    await member(302, 'G4FAR', bingo2028.id, marks.slice(5), { squares: 20, lines: 1, fullHouse: 0 });
    await cardOf(302);
    const r = await org.get(`/organiser/activity/schemes/${bingo2028.id}/nearly`);
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(r.json).toEqual({ kind: 'sets', items: [{ callsign: 'G4NEA', target: 'Full card', needed: 1, missing: [{ label: marks[0] }] }] });
  });
});

describe('nothing to show', () => {
  it('is none for a scheme with neither a whole-set bonus nor a bingo card, and a 404 for an unknown one', async () => {
    const r = await org.get('/organiser/activity/schemes/wae-2027/nearly');
    expect(r.json).toEqual({ kind: 'none', items: [] });
    expect((await org.get('/organiser/activity/schemes/nope/nearly')).status).toBe(404);
  });
});
