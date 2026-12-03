/** 011 T022: the entrant context of a Bingo contest carries the stored card, drawn once from the frozen members. */
import { env } from 'cloudflare:test';
import { bingoCard, bingoDefinition, CARD_FREE } from '@worked-all/rules-engine';
import { beforeEach, describe, expect, it } from 'vitest';
import { entrantContextFor } from '../../src/entries/service.js';
import { BINGO_ID, bingo2027, cardRows, seedRow } from '../bingo-helpers.js';
import { loadLists, registerAs, registerContest, setSetting, T0 } from '../client.js';
import { resetDb } from '../helpers.js';

async function enterAs(call: string) {
  const { c } = await registerAs(call);
  expect((await c.post(`/contests/${BINGO_ID}/entry`, {})).status).toBe(201);
  return (await env.DB.prepare('SELECT id FROM players WHERE callsign = ?1').bind(call).first<{ id: number }>())!.id;
}

beforeEach(async () => {
  await resetDb();
  await setSetting('registration.mode', 'open');
  await loadLists({ members: ['M1DST', 'G4OED'] });
});

describe('the Bingo card in the entrant context', () => {
  it('is drawn from the stored seed and members, written once, and read after', async () => {
    await registerContest(bingo2027, 'open');
    const id = await enterAs('M1DST');
    const s = (await seedRow())!;
    const expected = bingoCard(JSON.parse(s.members) as string[], { contest: bingo2027, bingo: bingoDefinition(bingo2027) }, s.seed, 'M1DST');
    const ctx = (await entrantContextFor(env.DB, BINGO_ID, id, T0))!;
    expect(ctx.card).toEqual(expected);
    expect(ctx.card![12]).toBe(CARD_FREE);
    expect(await cardRows()).toEqual([{ player_id: id, callsign: 'M1DST', targets: JSON.stringify(expected) }]);
    // A second build reads the stored row (it makes no write): changing the row shows through.
    const marked = [...expected].reverse();
    await env.DB.prepare('UPDATE bingo_cards SET targets = ?1').bind(JSON.stringify(marked)).run();
    expect((await entrantContextFor(env.DB, BINGO_ID, id, T0))!.card).toEqual(marked);
  });

  it('draws from the frozen members, whatever the set holds now', async () => {
    await registerContest(bingo2027, 'draft');
    const frozen = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N', 'O', 'P'];
    await env.DB.prepare('INSERT INTO contest_seeds (contest_id, seed, members, fingerprint, created_at) VALUES (?1, ?2, ?3, ?4, 0)')
      .bind(BINGO_ID, 'a'.repeat(32), JSON.stringify(frozen), 'b'.repeat(64))
      .run();
    await env.DB.prepare("UPDATE contests SET status = 'open' WHERE id = ?1").bind(BINGO_ID).run();
    const id = await enterAs('G4OED');
    const card = (await entrantContextFor(env.DB, BINGO_ID, id, T0))!.card!;
    expect(card.filter((t) => t !== CARD_FREE).every((t) => frozen.includes(t))).toBe(true);
    expect(card).toEqual(bingoCard(frozen, { contest: bingo2027, bingo: bingoDefinition(bingo2027) }, 'a'.repeat(32), 'G4OED'));
  });

  it('aliases do not change it', async () => {
    await registerContest(bingo2027, 'open');
    const id = await enterAs('M1DST');
    const before = (await entrantContextFor(env.DB, BINGO_ID, id, T0))!.card;
    await env.DB.prepare('DELETE FROM bingo_cards').run();
    await env.DB.prepare("INSERT INTO player_aliases (player_id, callsign, status, created_at) VALUES (?1, 'M7DST', 'approved', 0)").bind(id).run();
    const ctx = (await entrantContextFor(env.DB, BINGO_ID, id, T0))!;
    expect(ctx.aliases).toEqual(['M7DST']);
    expect(ctx.card).toEqual(before);
  });

  it('a Bingo contest with no seed raises BINGO_SEED_MISSING', async () => {
    await registerContest(bingo2027, 'draft');
    await env.DB.prepare("UPDATE contests SET status = 'open' WHERE id = ?1").bind(BINGO_ID).run();
    const id = await enterAs('M1DST');
    await expect(entrantContextFor(env.DB, BINGO_ID, id, T0)).rejects.toMatchObject({ code: 'BINGO_SEED_MISSING' });
  });
});
