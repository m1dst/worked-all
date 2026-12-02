/** Shared set-up for the 004 Worker tests. */
import { env } from 'cloudflare:test';
import wae2027 from '../../../contests/presets/wae-2027.json';
import { enter } from '../src/entries/service.js';
import { loadLists, registerContest, T0 } from './client.js';

/** Puts `call` on the members list, registers WAE 2027 (open) and enters `call`; returns the entry row. */
export async function wae2027Entry(call: string): Promise<unknown> {
  const exists = await env.DB.prepare("SELECT 1 FROM contests WHERE id = 'wae-2027'").first();
  if (!exists) await registerContest(wae2027, 'open');
  const p = await env.DB.prepare('SELECT id FROM players WHERE callsign = ?1').bind(call).first<{ id: number }>();
  const entry = await env.DB.prepare("SELECT * FROM entries WHERE contest_id = 'wae-2027' AND player_id = ?1").bind(p!.id).first();
  if (entry) return entry;
  const onList = await env.DB.prepare("SELECT 1 FROM list_periods WHERE list = 'members' AND value = ?1").bind(call).first();
  if (!onList) await loadLists({ members: [call] });
  await enter(env.DB, { contestId: 'wae-2027', entrant: { playerId: p!.id, callsign: call }, actor: { kind: 'entrant', playerId: p!.id }, now: T0 });
  return env.DB.prepare("SELECT * FROM entries WHERE contest_id = 'wae-2027' AND player_id = ?1").bind(p!.id).first();
}
