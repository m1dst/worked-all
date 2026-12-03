/** 011 T031: `admin contest cards` and the fingerprint printed by `contest publish`. */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { BINGO_CLOSE, BINGO_ID, bingo2027, seedRow } from '../../apps/worker/test/bingo-helpers.js';
import { loadLists, registerAs, registerContest, setSetting, T0 } from '../../apps/worker/test/client.js';
import { resetDb } from '../../apps/worker/test/helpers.js';
import { applyCountry, ctyGermanyInAsia } from '../../apps/worker/test/season-005.js';
import { entrantContextFor } from '../../apps/worker/src/entries/service.js';
import { runAdminCommand } from './commands.js';
import { adminContext } from './test-helpers.js';

const deps = { backups: () => [] };
const cards = (now: number, ...argv: string[]) => runAdminCommand(adminContext(now), 'contest', 'cards', argv, deps);

async function withCards() {
  await setSetting('registration.mode', 'open');
  await loadLists({ members: ['M1DST', 'G4OED'] });
  await registerContest(bingo2027, 'open');
  for (const call of ['M1DST', 'G4OED']) {
    const { c } = await registerAs(call);
    expect((await c.post(`/contests/${BINGO_ID}/entry`, {})).status).toBe(201);
    const id = (await env.DB.prepare('SELECT id FROM players WHERE callsign = ?1').bind(call).first<{ id: number }>())!.id;
    await entrantContextFor(env.DB, BINGO_ID, id, T0); // writes the card
  }
}

beforeEach(() => resetDb());

describe('contest cards', () => {
  it('before uploads close: the fingerprint and the reveal time, never the seed', async () => {
    await withCards();
    const s = (await seedRow())!;
    const r = await cards(BINGO_CLOSE - 1, BINGO_ID, '--callsign', 'M1DST', '--verify');
    expect(r.code, r.text).toBe(0);
    expect(r.text).toContain(`Fingerprint: ${s.fingerprint}`);
    expect(r.text).toMatch(/The seed is revealed when uploads close: 5 December 2027/);
    expect(r.text).not.toContain(s.seed);
    expect(JSON.stringify(r.json)).not.toContain(s.seed);
  });

  it('after: the seed and "✓ fingerprint matches"; --callsign prints the grid; --verify checks every stored card', async () => {
    await withCards();
    const s = (await seedRow())!;
    const r = await cards(BINGO_CLOSE, BINGO_ID, '--callsign', 'm1dst', '--verify');
    expect(r.code, r.text).toBe(0);
    expect(r.text).toContain(`Seed: ${s.seed}`);
    expect(r.text).toContain('✓ fingerprint matches the seed and the frozen members');
    const card = (r.json as { card: { targets: string[] } }).card.targets;
    expect(r.text).toContain("M1DST's card:");
    expect(r.text).toContain(
      `  ${card
        .slice(0, 5)
        .map((t) => t.padEnd(5))
        .join(' ')
        .trimEnd()}`,
    );
    expect(r.text).toContain('free');
    expect(r.text).toContain('✓ all 2 stored cards match the seed and the frozen members');
  });

  it('--verify fails (exit 1) on a tampered card, naming it', async () => {
    await withCards();
    await env.DB.prepare("UPDATE bingo_cards SET targets = '[\"A\"]' WHERE callsign = 'G4OED'").run();
    const r = await cards(BINGO_CLOSE, BINGO_ID, '--verify');
    expect(r.code).toBe(1);
    expect(r.text).toContain("✗ 1 of 2 stored cards don't match the seed: G4OED");
  });

  it('cards come from the stored members: a country-file update changes nothing', async () => {
    await withCards();
    await applyCountry(ctyGermanyInAsia, T0 + 60);
    expect((await cards(BINGO_CLOSE, BINGO_ID, '--verify')).code).toBe(0);
  });

  it('refuses a non-Bingo contest, a draft and an unknown id', async () => {
    const { default: wae } = await import('../../contests/presets/wae-2027.json');
    await registerContest(wae, 'open');
    await registerContest({ ...bingo2027, id: 'bingo-draft' }, 'draft');
    expect((await cards(T0, 'wae-2027')).text).toMatch(/isn't a Bingo contest/);
    expect((await cards(T0, 'bingo-draft')).text).toMatch(/is a draft: its seed is created when it is published/);
    expect((await cards(T0, 'nope')).code).toBe(1);
  });
});

describe('contest publish', () => {
  it('prints the fingerprint of a Bingo contest', async () => {
    await registerContest(bingo2027, 'draft');
    const r = await runAdminCommand(adminContext(T0), 'contest', 'publish', [BINGO_ID, '--reason', 'test', '--yes'], deps);
    expect(r.code, r.text).toBe(0);
    const s = (await seedRow())!;
    expect(r.text).toContain(`Bingo card fingerprint: ${s.fingerprint} (the seed stays secret until uploads close).`);
    expect(r.text).not.toContain(s.seed);
  });
});
