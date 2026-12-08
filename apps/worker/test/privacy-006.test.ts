/**
 * 006 T035 (SC-005; constitution VII): after a scripted season with a withdrawal and a deletion,
 * no public response contains a worked station's callsign, a contact time, a fingerprint, or a
 * withdrawn or deleted entrant's callsign.
 */
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { client } from './client.js';
import { resetDb } from './helpers.js';
import { playerId } from './scoring-helpers.js';
import { scriptedSeason, SEASON_END } from './season-005.js';
import { withdraw } from '../src/entries/service.js';

describe('public pages hold no contact-level or hidden data (SC-005)', () => {
  it('crawls every public endpoint after a season', async () => {
    await resetDb();
    await scriptedSeason();
    await withdraw(env.DB, {
      contestId: 'wae-2027',
      entrant: { playerId: await playerId('M1DST'), callsign: 'M1DST' },
      actor: { kind: 'entrant', playerId: await playerId('M1DST') },
      now: SEASON_END,
    });
    const c = client({ now: SEASON_END });
    const bodies: string[] = [];
    const get = async (path: string) => {
      const r = await c.get(path);
      bodies.push(JSON.stringify(r.json));
      return r;
    };
    await get('/home');
    await get('/hall-of-fame');
    const contests = (await env.DB.prepare("SELECT id, rules_json FROM contests WHERE status <> 'draft'").all<{ id: string; rules_json: string }>()).results;
    for (const k of contests) {
      for (const p of ['', '/rules', '/changelog', '/activity']) await get(`/contests/${k.id}${p}`);
      const boards = (JSON.parse(k.rules_json) as { leaderboards: { id: string }[] }).leaderboards;
      for (const b of boards) await get(`/contests/${k.id}/boards/${b.id}`);
      const players = (await env.DB.prepare('SELECT callsign FROM players').all<{ callsign: string }>()).results;
      for (const p of players) await get(`/contests/${k.id}/entrants/${p.callsign}`);
    }
    const all = bodies.join('\n');
    expect(all).toContain('G4OED'); // the scan did see public data

    const entrants = new Set((await env.DB.prepare('SELECT callsign FROM players').all<{ callsign: string }>()).results.map((p) => p.callsign));
    const rules = contests.map((k) => k.rules_json).join('\n');
    const contacts = (
      await env.DB.prepare('SELECT worked_call, qso_at, fingerprint FROM contacts').all<{ worked_call: string; qso_at: number; fingerprint: string }>()
    ).results;
    expect(contacts.length).toBeGreaterThan(100);
    for (const k of contacts) {
      if (!entrants.has(k.worked_call) && !rules.includes(k.worked_call))
        expect(all, k.worked_call).not.toMatch(new RegExp(`(^|[^A-Z0-9/])${k.worked_call.replace(/\//g, '\\/')}([^A-Z0-9/]|$)`));
      expect(all).not.toContain(k.fingerprint);
      expect(all).not.toContain(new Date(k.qso_at * 1000).toISOString().slice(0, 16));
    }
    for (const hidden of ['M1DST', 'G4DEL']) expect(all, hidden).not.toContain(hidden);
  }, 120_000);
});
