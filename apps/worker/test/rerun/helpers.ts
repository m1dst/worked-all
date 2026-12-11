/**
 * 025 test set-up: the synthetic Scrabble 2026 fixture (contests/presets/__fixtures__/scrabble-2026)
 * as a re-run source, and the contest registered open in late 2025 then moved to judging, as the
 * live run does it (research R3). Every call is synthetic (constitution VIII).
 */
import { env } from 'cloudflare:test';
import scrabble2026 from '../../../../contests/presets/scrabble-2026.json';
import entrantsJson from '../../../../contests/presets/__fixtures__/scrabble-2026/entrants.json';
import logG0TST from '../../../../contests/presets/__fixtures__/scrabble-2026/log-G0TST.adi?raw';
import logG4AND from '../../../../contests/presets/__fixtures__/scrabble-2026/log-G4AND.adi?raw';
import logM0KYB from '../../../../contests/presets/__fixtures__/scrabble-2026/log-M0KYB.adi?raw';
import ctyNewer from '../../../../packages/refdata/test/fixtures/cty-newer.dat?raw';
import expectRows from '../fixtures/rerun/expect.json';
import { runAllStages } from '../../src/refdata/country-stages.js';
import { createD1RefStore } from '../../src/refdata/d1-store.js';
import { addOverride } from '../../src/refdata/lists.js';
import { registerContest } from '../client.js';

export { scrabble2026, expectRows };
export const CONTEST = 'scrabble-2026';
const at = (iso: string) => Date.parse(iso) / 1000;
/** Lists loaded, and the contest registered open (before it starts). */
export const SETUP_AT = at('2025-12-01T12:00:00Z');
/** The re-run: after uploads closed (1 Dec 2026), the contest in judging. */
export const RERUN_NOW = at('2026-12-11T12:00:00Z');

export const refStore = () => createD1RefStore(env.DB);

/** The fixture as a source folder's files: entrants.json and log-<CALL>.adi. */
export function sourceFiles(): { entrants: string; logs: Record<string, string> } {
  return {
    entrants: JSON.stringify(entrantsJson),
    logs: { 'log-G0TST.adi': logG0TST, 'log-G4AND.adi': logG4AND, 'log-M0KYB.adi': logM0KYB },
  };
}

/** Country file, the fixture's lists, and Scrabble 2026 registered open then moved to `status`. */
export async function scrabbleIn(status: 'open' | 'closed' | 'judging' | 'final' = 'judging'): Promise<void> {
  const r = await runAllStages({
    store: refStore(),
    now: SETUP_AT - 40 * 86_400,
    fetch: (() => Promise.reject(new Error('offline'))) as unknown as typeof fetch,
    cursor: null,
    text: ctyNewer,
    sourceUrl: 'import:cty-newer.dat',
  });
  if (r.at(-1)?.outcome !== 'applied') throw new Error(`country import: ${JSON.stringify(r.at(-1))}`);
  const store = refStore();
  const add = (list: string, call: string, group: string) =>
    addOverride(store, { list, call, group, from: SETUP_AT - 86_400, reason: 'test', author: 'test', now: SETUP_AT });
  await add('members', 'G0TST', 'SWINDON');
  await add('members', 'M0KYB', 'SWINDON');
  await add('invited', 'G4AND', 'ANDOVER');
  await registerContest(scrabble2026, 'open', SETUP_AT);
  if (status !== 'open') await env.DB.prepare('UPDATE contests SET status = ?2 WHERE id = ?1').bind(CONTEST, status).run();
}

/** Every row of every table, for "writes nothing" checks. */
export async function digest(): Promise<string> {
  const tables = (
    await env.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name NOT LIKE 'd1_%' ORDER BY name",
    ).all<{
      name: string;
    }>()
  ).results;
  const parts: string[] = [];
  for (const t of tables) parts.push(`${t.name}:${JSON.stringify((await env.DB.prepare(`SELECT * FROM ${t.name} ORDER BY 1`).all()).results)}`);
  return parts.join('\n');
}

export const playerIdOf = async (callsign: string) =>
  (await env.DB.prepare('SELECT id FROM players WHERE callsign = ?1').bind(callsign).first<{ id: number }>())?.id ?? null;
