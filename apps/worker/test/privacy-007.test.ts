/**
 * 007 T044 (SC-008; FR-025; constitution VII): after a season with every kind of adjustment
 * (private notes naming a worked station), finalising and a correction, no public response holds
 * a worked callsign, a contact time, a fingerprint, a private note, or a withdrawn entrant.
 */
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { client } from './client.js';
import { resetDb } from './helpers.js';
import { JUDGING_NOW, seasonInJudging, setStatus } from './results-helpers.js';
import { playerId } from './scoring-helpers.js';
import { withdraw } from '../src/entries/service.js';
import { makeAdjustment, runEntrantJobs } from '../src/results/adjust.js';
import { finalise } from '../src/results/finalise.js';
import { correct } from '../src/results/correct.js';
import { createD1RefStore } from '../src/refdata/d1-store.js';

describe('public results hold no contact-level or hidden data (SC-008)', () => {
  it('crawls every results, certificate and public endpoint', async () => {
    await resetDb();
    const clients = await seasonInJudging();
    // G4XYZ withdraws before judging.
    await setStatus('wae-2027', 'open');
    const x = await playerId('G4XYZ');
    await withdraw(env.DB, {
      contestId: 'wae-2027',
      entrant: { playerId: x, callsign: 'G4XYZ' },
      actor: { kind: 'entrant', playerId: x },
      now: JUDGING_NOW - 86_400 * 3,
    });
    await setStatus('wae-2027', 'judging');

    const pid = await playerId('G4OED');
    const worked = (await env.DB.prepare('SELECT worked_call, fingerprint FROM contacts WHERE player_id = ?1 LIMIT 1')
      .bind(pid)
      .first<{ worked_call: string; fingerprint: string }>())!;
    const note = `PRIVATE ${worked.worked_call} confirmed no contact`;
    const base = { contestId: 'wae-2027', actor: 'judge', reason: 'r', now: JUDGING_NOW };
    await makeAdjustment(env.DB, {
      ...base,
      callsign: 'G4OED',
      kind: 'disallow',
      fingerprint: worked.fingerprint,
      publicReason: 'Not in the other station’s log',
      privateNote: note,
    });
    await runEntrantJobs(env.DB, createD1RefStore(env.DB), 'wae-2027', pid, JUDGING_NOW);
    await makeAdjustment(env.DB, { ...base, callsign: 'M1DST', kind: 'points', board: 'overall', amount: -2, publicReason: 'Duplicates', privateNote: note });
    await makeAdjustment(env.DB, {
      ...base,
      callsign: 'M1DST',
      kind: 'disqualify',
      board: 'swindon',
      publicReason: 'Not a member that year',
      privateNote: note,
    });
    await finalise(env.DB, { ...base });
    const later = JUDGING_NOW + 86_400;
    await makeAdjustment(env.DB, {
      ...base,
      now: later,
      callsign: 'G4OED',
      kind: 'points',
      board: 'overall',
      amount: 1,
      publicReason: 'Appeal',
      privateNote: note,
    });
    await correct(env.DB, createD1RefStore(env.DB), { ...base, now: later, note: 'Appeal upheld.' });

    const c = client({ now: later });
    const bodies: string[] = [];
    const get = async (path: string, who = c) => bodies.push(JSON.stringify((await who.get(path)).json));
    for (const p of [
      '/home',
      '/hall-of-fame',
      '/contests/wae-2027',
      '/contests/wae-2027/changelog',
      '/contests/wae-2027/activity',
      '/contests/wae-2027/results',
      '/contests/wae-2027/results/revisions/1',
    ])
      await get(p);
    for (const b of ['overall', 'swindon', 'andover']) {
      await get(`/contests/wae-2027/boards/${b}`);
      for (const r of [1, 2]) await get(`/contests/wae-2027/results/boards/${b}?revision=${r}`);
    }
    for (const call of ['G4OED', 'M1DST', 'G4XYZ']) await get(`/contests/wae-2027/entrants/${call}`);
    const refs = (await env.DB.prepare('SELECT ref FROM certificates').all<{ ref: string }>()).results.map((r) => r.ref);
    expect(refs.length).toBeGreaterThan(2);
    for (const ref of refs) {
      await get(`/certificates/${ref}`);
      await get(`/verify/${ref}`);
      await get(`/certificates/${ref}`, clients.m);
    }
    const all = bodies.join('\n');
    expect(all).toContain('G4OED'); // the crawl did see public data

    expect(all).not.toContain('PRIVATE');
    expect(all).not.toContain('G4XYZ');
    const rules = (await env.DB.prepare("SELECT rules_json AS r FROM contests WHERE id = 'wae-2027'").first<{ r: string }>())!.r;
    const contacts = (
      await env.DB.prepare('SELECT worked_call, qso_at, fingerprint FROM contacts').all<{ worked_call: string; qso_at: number; fingerprint: string }>()
    ).results;
    const entrants = new Set(['G4OED', 'M1DST', 'G4XYZ']);
    for (const k of contacts) {
      if (!entrants.has(k.worked_call) && !rules.includes(k.worked_call))
        expect(all, k.worked_call).not.toMatch(new RegExp(`(^|[^A-Z0-9/])${k.worked_call.replace(/\//g, '\\/')}([^A-Z0-9/]|$)`));
      expect(all).not.toContain(k.fingerprint);
      expect(all).not.toContain(new Date(k.qso_at * 1000).toISOString().slice(0, 16));
    }
  }, 120_000);
});
