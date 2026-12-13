/**
 * 028 T018 (US2; FR-009, FR-010): every score write keeps the entry's home country (the entity of
 * the registered callsign by the contest's country file) up to date, with one statement that
 * changes no row when the value is already right.
 */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import g4oed1200 from '../fixtures/logs/g4oed-1200.adi?raw';
import { registerAs } from '../client.js';
import { resetDb } from '../helpers.js';
import { finishAll, NOW, playerId, rebuild, recordsOf, setupWae, upload } from '../scoring-helpers.js';
import { createD1RefStore } from '../../src/refdata/d1-store.js';
import { compiledFor } from '../../src/scoring/contest-cache.js';
import { writeScoresStmts } from '../../src/scoring/finish.js';
import { applyRebuild, rebuildContest, rescoreEntrants } from '../../src/scoring/rebuild.js';

const home = async (pid: number) =>
  (await env.DB.prepare("SELECT home_entity AS h FROM entries WHERE contest_id = 'wae-2027' AND player_id = ?1").bind(pid).first<{ h: string | null }>())!.h;
const clear = () => env.DB.prepare('UPDATE entries SET home_entity = NULL').run();

/** Runs the score writer for G4OED as if their callsign were `call`; returns the rows its last statement changed. */
async function writeAs(pid: number, call: string | null) {
  const sc = (await compiledFor(createD1RefStore(env.DB), env.DB, 'wae-2027', NOW))!;
  const { score, scores } = await rebuild('wae-2027', pid);
  const results = await env.DB.batch(writeScoresStmts(env.DB, sc, pid, { score, scores }, NOW, call));
  return results.at(-1)!.meta.changes;
}

let pid: number;
beforeEach(async () => {
  await resetDb();
  await setupWae(['G4OED']);
  const { c } = await registerAs('G4OED', { now: NOW });
  const { importId } = await upload(c, recordsOf(g4oed1200));
  await finishAll(c, importId);
  pid = await playerId('G4OED');
});

describe('the home country on the entry', () => {
  it('an upload sets it from the registered callsign', async () => {
    expect(await home(pid)).toBe('G');
  });

  it('the score writer sets the entity, or nothing for a callsign with no entity', async () => {
    await writeAs(pid, 'GM4TST');
    expect(await home(pid)).toBe('GM');
    await writeAs(pid, 'G4TST/MM');
    expect(await home(pid)).toBeNull();
  });

  it('writes no row when the value is already right', async () => {
    expect(await writeAs(pid, 'G4OED')).toBe(0);
    expect(await writeAs(pid, 'GM4TST')).toBe(1);
  });

  it('a rebuild and a correction rescore set it too', async () => {
    await clear();
    await applyRebuild(env.DB, await rebuildContest(env.DB, createD1RefStore(env.DB), 'wae-2027', NOW), NOW);
    expect(await home(pid)).toBe('G');
    await clear();
    await rescoreEntrants(env.DB, createD1RefStore(env.DB), 'wae-2027', [pid], NOW);
    expect(await home(pid)).toBe('G');
  });
});
