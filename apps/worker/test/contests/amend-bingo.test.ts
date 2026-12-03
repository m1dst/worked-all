/** 011 T025: a published Bingo contest's card can't be amended; its text and awards can, and cards stay the same. */
import { env } from 'cloudflare:test';
import type { Contest } from '@worked-all/rules-engine';
import { beforeEach, describe, expect, it } from 'vitest';
import { applyAmendment, validateAmendment } from '../../src/contests/amend.js';
import { getContest } from '../../src/contests/store.js';
import { entrantContextFor } from '../../src/entries/service.js';
import { createD1RefStore } from '../../src/refdata/d1-store.js';
import { BINGO_ID, bingo2027, cardRows, seedRow } from '../bingo-helpers.js';
import { loadLists, registerAs, registerContest, setSetting, T0 } from '../client.js';
import { resetDb } from '../helpers.js';

const row = async () => (await getContest(env.DB, BINGO_ID))!.row;
const reasonOf = async (doc: Contest) => (await validateAmendment(await row(), doc, T0, null)).reason;

beforeEach(async () => {
  await resetDb();
  await setSetting('registration.mode', 'open');
  await loadLists({ members: ['M1DST'] });
  await registerContest(bingo2027, 'open');
});

describe('amending a published Bingo contest', () => {
  it('refuses a change to the card definition or the entity ("would change every card")', async () => {
    const b = bingo2027.bingo!;
    for (const doc of [
      { ...bingo2027, bingo: { ...b, size: 3 as const, freeCentre: false } },
      { ...bingo2027, bingo: { ...b, diagonals: false } },
      { ...bingo2027, bingo: { ...b, points: { ...b.points, line: 10 } } },
      { ...bingo2027, entity: { ...bingo2027.entity, validSet: { values: 'ABCDEFGHIJKLMNOPRSTUVWXYZ'.split('') } } },
    ])
      expect(await reasonOf(doc as Contest)).toMatch(/would change every card/);
    const noBingo: Contest = { ...bingo2027, aggregate: { kind: 'sum' } };
    delete noBingo.bingo;
    expect(await reasonOf(noBingo)).toMatch(/adding or removing them would change every card/);
  });

  it('allows the text and the awards, and the cards stay the same', async () => {
    const { c } = await registerAs('M1DST');
    expect((await c.post(`/contests/${BINGO_ID}/entry`, {})).status).toBe(201);
    const id = (await env.DB.prepare("SELECT id FROM players WHERE callsign = 'M1DST'").first<{ id: number }>())!.id;
    const before = (await entrantContextFor(env.DB, BINGO_ID, id, T0))!.card;
    const seed = await seedRow();
    const next = {
      ...bingo2027,
      text: { ...bingo2027.text, aim: 'A new aim.' },
      awards: [...bingo2027.awards!, { id: 'runner-up', title: 'Runner-up', leaderboard: 'overall', places: 1 }],
    } as Contest;
    const v = await validateAmendment(await row(), next, T0, null);
    expect(v.ok, v.reason).toBe(true);
    await applyAmendment(env.DB, createD1RefStore(env.DB), {
      row: await row(),
      contest: v.contest!,
      fromHash: v.fromHash!,
      toHash: v.toHash!,
      lines: ['Text and awards'],
      reason: 'test',
      actor: 'organiser:test',
      now: T0,
    });
    expect((await row()).rules_hash).toBe(v.toHash);
    expect(await seedRow()).toEqual(seed);
    expect((await entrantContextFor(env.DB, BINGO_ID, id, T0))!.card).toEqual(before);
    expect((await cardRows()).map((r) => JSON.parse(r.targets))).toEqual([before]);
  });
});
