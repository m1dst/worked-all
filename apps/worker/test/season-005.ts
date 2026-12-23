/**
 * A scripted WAE 2027 season for the 005 reproducibility and CLI tests: uploads, a country file
 * applied mid-season (Germany moves continent, so DL contacts stop counting), a member added from
 * 1 June, an alias approved, a club corrected and an account deleted; then the scheduled scoring
 * steps run until idle. Synthetic data only.
 */
import { env } from 'cloudflare:test';
import g4oed1200 from './fixtures/logs/g4oed-1200.adi?raw';
import m1dst300 from './fixtures/logs/m1dst-300.adi?raw';
import ctyNewer from '../../../packages/refdata/test/fixtures/cty-newer.dat?raw';
import { addAlias } from '../src/entrants/aliases.js';
import { deleteAccount } from '../src/entrants/deletion.js';
import { setGroup } from '../src/entries/service.js';
import { runAllStages } from '../src/refdata/country-stages.js';
import { createD1RefStore } from '../src/refdata/d1-store.js';
import { addOverride } from '../src/refdata/lists.js';
import { scoringStep } from '../src/scoring/scheduled.js';
import { registerAs } from './client.js';
import { BATCH, finishAll, NOW, playerId, recordsOf, setupWae, token, upload } from './scoring-helpers.js';

const noFetch = (() => Promise.reject(new Error('offline'))) as unknown as typeof fetch;
const store = () => createD1RefStore(env.DB);

/** The synthetic country file with Germany moved to Asia, under a later version marker. */
export const ctyGermanyInAsia = ctyNewer
  .replace(/=VER\d{8}/, '=VER20271120')
  .replace('Germany:                  14:  28:  EU:', 'Germany:                  14:  28:  AS:');

export async function applyCountry(text: string, now: number): Promise<void> {
  const r = await runAllStages({ store: store(), now, fetch: noFetch, cursor: null, text, sourceUrl: 'import:test.dat' });
  if (r.at(-1)?.outcome !== 'applied') throw new Error(`country import: ${JSON.stringify(r.at(-1))}`);
}

/** Runs the scheduled scoring step until there is nothing left; returns the number of steps. */
export async function runScoringUntilIdle(now: number): Promise<number> {
  for (let i = 1; i <= 500; i++) {
    const r = await scoringStep(env.DB, now);
    if (!r.again) return i;
  }
  throw new Error('scoring did not finish in 500 steps');
}

export const SEASON_END = NOW + 3600;

/** The season, scored by the cron's step until idle. (No parameters: tests pass it to `beforeEach`.) */
export function scriptedSeason(): Promise<void> {
  return scriptedSeasonWith(runScoringUntilIdle);
}

/** The season, with `drain` scoring what it queued: 039 T026 passes the scoring runner. */
export async function scriptedSeasonWith(drain: (now: number) => Promise<unknown>): Promise<void> {
  await setupWae(['G4OED', 'M1DST', 'G4DEL'], { invited: [{ value: 'M1DST', group: 'SWINDON' }] });
  const { c: g } = await registerAs('G4OED', { now: NOW });
  const { c: m } = await registerAs('M1DST', { now: NOW });
  const { c: d } = await registerAs('G4DEL', { now: NOW });
  const g4 = recordsOf(g4oed1200);

  // G4OED's import is split by a country-file update between its batches.
  const t = token();
  const batch = (i: number, n: number) => g.post('/imports', { importToken: t, batchIndex: i, batchCount: n, records: g4.slice(i * BATCH, (i + 1) * BATCH) });
  await batch(0, Math.ceil(g4.length / BATCH));
  await applyCountry(ctyGermanyInAsia, NOW + 10);
  g.now = NOW + 20;
  for (let i = 1; i < Math.ceil(g4.length / BATCH); i++) await batch(i, Math.ceil(g4.length / BATCH));
  const imp = (await g.get('/me/imports')).json.imports[0].id as string;
  await finishAll(g, imp);

  for (const [c, adif] of [
    [m, m1dst300],
    [d, g4oed1200.replaceAll('G4OED', 'G4DEL')],
  ] as const) {
    c.now = NOW + 30;
    const { importId } = await upload(c, recordsOf(adif));
    await finishAll(c, importId);
  }

  // A member added from 1 June (worked by G4OED or not, the scan decides).
  await addOverride(store(), { list: 'members', call: 'DL1NEW', from: Date.UTC(2027, 5, 1) / 1000, reason: 'joined in June', author: 'o', now: NOW + 40 });
  // An alias approved, a club corrected, an account deleted.
  await addAlias(env.DB, { playerId: await playerId('G4OED'), alias: 'M7OED', organiser: 'test', reason: 'second call', now: NOW + 50 });
  await setGroup(env.DB, {
    contestId: 'wae-2027',
    entrant: { playerId: await playerId('M1DST'), callsign: 'M1DST' },
    organiser: 'test',
    group: 'ANDOVER',
    reason: 'moved club',
    now: NOW + 60,
  });
  await deleteAccount(env.DB, { playerId: await playerId('G4DEL'), callsign: 'G4DEL', actor: 'organiser:test', reason: 'asked', now: NOW + 70 });

  await drain(SEASON_END);
}
