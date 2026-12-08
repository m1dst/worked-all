/**
 * 007 T021 (US2; FR-011; constitution V "entrants can see that an adjustment was made"): the
 * entrant's explanation of a disallowed contact gives the public reason, never the private note; a
 * re-upload doesn't clear it; the entrant page shows the adjustments in force.
 */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import g4oed1200 from '../fixtures/logs/g4oed-1200.adi?raw';
import { client } from '../client.js';
import { resetDb } from '../helpers.js';
import { JUDGING_NOW, seasonInJudging, setStatus } from '../results-helpers.js';
import { NOW, playerId, recordsOf, upload } from '../scoring-helpers.js';
import { makeAdjustment, runEntrantJobs } from '../../src/results/adjust.js';
import { createD1RefStore } from '../../src/refdata/d1-store.js';

const base = { contestId: 'wae-2027', actor: 'judge', reason: 'judging', now: JUDGING_NOW };

describe('entrants see adjustments', () => {
  let clients: Awaited<ReturnType<typeof seasonInJudging>>;
  beforeEach(async () => {
    await resetDb();
    clients = await seasonInJudging();
  });

  it('a disallowed contact explains itself with the public reason only', async () => {
    const pid = await playerId('G4OED');
    const fp = (await env.DB.prepare("SELECT fingerprint FROM credits WHERE contest_id = 'wae-2027' AND player_id = ?1 LIMIT 1")
      .bind(pid)
      .first<{ fingerprint: string }>())!.fingerprint;
    await makeAdjustment(env.DB, {
      ...base,
      callsign: 'G4OED',
      kind: 'disallow',
      fingerprint: fp,
      publicReason: 'Not in the other station’s log',
      privateNote: 'DL7SECRET checked his log',
    });
    await runEntrantJobs(env.DB, createD1RefStore(env.DB), 'wae-2027', pid, JUDGING_NOW);
    const all = [];
    let after = '';
    for (let i = 0; i < 20; i++) {
      const page = (await clients.g.get(`/contests/wae-2027/me/contacts${after ? `?cursor=${encodeURIComponent(after)}` : ''}`)).json;
      all.push(...page.contacts);
      if (!page.next) break;
      after = page.next;
    }
    const c = all.find((x: { fingerprint: string }) => x.fingerprint === fp);
    expect(c.excluded).toBe(true);
    expect(c.explanations[0].message).toBe('Disallowed by the organiser: Not in the other station’s log');
    expect(JSON.stringify(all)).not.toContain('DL7SECRET');
  });

  it("re-uploading the contact doesn't clear the organiser's exclusion", async () => {
    const pid = await playerId('G4OED');
    const fp = (await env.DB.prepare("SELECT fingerprint FROM credits WHERE contest_id = 'wae-2027' AND player_id = ?1 LIMIT 1")
      .bind(pid)
      .first<{ fingerprint: string }>())!.fingerprint;
    const a = await makeAdjustment(env.DB, { ...base, callsign: 'G4OED', kind: 'disallow', fingerprint: fp, publicReason: 'Duplicate' });
    // Re-open briefly so an upload stores contacts for the contest again (the exclusion-clearing path).
    await setStatus('wae-2027', 'open');
    clients.g.now = NOW;
    await upload(clients.g, recordsOf(g4oed1200));
    await setStatus('wae-2027', 'judging');
    expect(await env.DB.prepare('SELECT adjustment_id FROM contact_exclusions WHERE player_id = ?1 AND fingerprint = ?2').bind(pid, fp).first()).toEqual({
      adjustment_id: a.id,
    });
  });

  it('the entrant page shows the points line and a board disqualification with its public reason', async () => {
    await makeAdjustment(env.DB, {
      ...base,
      callsign: 'M1DST',
      kind: 'points',
      board: 'overall',
      amount: -4,
      publicReason: 'Contacts outside the rules',
      privateNote: 'secret',
    });
    await makeAdjustment(env.DB, { ...base, callsign: 'M1DST', kind: 'disqualify', board: 'swindon', publicReason: 'Not a Swindon member in 2027' });
    const page = (await client({ now: JUDGING_NOW }).get('/contests/wae-2027/entrants/M1DST')).json;
    expect(page.boards.find((b: { id: string }) => b.id === 'overall')).toMatchObject({ adjustment: -4 });
    expect(page.boards.map((b: { id: string }) => b.id)).not.toContain('swindon');
    expect(page.adjustments).toEqual([
      { board: 'overall', effect: '−4 points', reason: 'Contacts outside the rules' },
      { board: 'swindon', effect: 'Disqualified from Swindon', reason: 'Not a Swindon member in 2027' },
    ]);
    expect(JSON.stringify(page)).not.toContain('secret');
  });
});
