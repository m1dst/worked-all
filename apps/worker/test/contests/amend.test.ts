/** 008 T015 (US4 AS2–AS5; FR-012, FR-014, FR-015; SC-004): audited amendments, re-scoring every entry. */
import { env } from 'cloudflare:test';
import type { Contest } from '@worked-all/rules-engine';
import { beforeEach, describe, expect, it } from 'vitest';
import { amendmentChangelog, applyAmendment, diffRules, summaryOf, validateAmendment } from '../../src/contests/amend.js';
import { getContest } from '../../src/contests/store.js';
import { withdraw } from '../../src/entries/service.js';
import { createD1RefStore } from '../../src/refdata/d1-store.js';
import { compareResults, rebuildContest, storedContest } from '../../src/scoring/rebuild.js';
import { setStatus } from '../results-helpers.js';
import { playerId, wae2027 } from '../scoring-helpers.js';
import { runScoringUntilIdle, scriptedSeason, SEASON_END } from '../season-005.js';

const NOW = SEASON_END + 600;
const store = () => createD1RefStore(env.DB);
const base = wae2027 as unknown as Contest;
/** Everything but 70cm: G4OED and M1DST both lose credits. */
const noUhf: Contest = { ...base, contacts: { ...base.contacts, bands: ['160m', '80m', '40m', '20m', '15m', '10m', '6m', '2m'] } };

async function row() {
  return (await getContest(env.DB, 'wae-2027'))!.row;
}

describe('validateAmendment', () => {
  beforeEach(scriptedSeason);

  it('accepts a valid change to an open contest', async () => {
    const v = await validateAmendment(await row(), noUhf, NOW, null);
    expect(v.ok, v.reason).toBe(true);
    expect(v.fromHash).not.toBe(v.toHash);
  });

  it('refuses judging and final, a different id, identical rules and an invalid document', async () => {
    const reasons: string[] = [];
    for (const status of ['judging', 'final']) {
      await setStatus('wae-2027', status);
      reasons.push((await validateAmendment(await row(), noUhf, NOW, null)).reason!);
    }
    expect(reasons[0]).toMatch(/in judging.*adjustments/);
    expect(reasons[1]).toMatch(/is final.*correction/);
    await setStatus('wae-2027', 'open');
    expect((await validateAmendment(await row(), { ...noUhf, id: 'other-2027' }, NOW, null)).reason).toMatch(/for contest other-2027, not wae-2027/);
    expect((await validateAmendment(await row(), base, NOW, null)).reason).toMatch(/identical/);
    expect((await validateAmendment(await row(), { ...noUhf, period: { ...noUhf.period, end: 'soon' } }, NOW, null)).reason).toMatch(/errors/);
  });

  it('refuses changes that contradict the status: a passed start or end moved after now, and a frozen deadline', async () => {
    const later = { ...noUhf, period: { ...noUhf.period, start: '2028-01-01T00:00:00Z', end: '2028-12-01T00:00:00Z', uploadsCloseAt: '2028-12-05T00:00:00Z' } };
    expect((await validateAmendment(await row(), later, NOW, null)).reason).toMatch(
      /started on 1 January 2027 at 00:00 UTC; its start can't move into the future/,
    );
    const longer = { ...noUhf, period: { ...noUhf.period, end: '2027-12-31T00:00:00Z', uploadsCloseAt: '2028-01-05T00:00:00Z' } };
    await setStatus('wae-2027', 'closed');
    expect((await validateAmendment(await row(), longer, NOW, null)).reason).toMatch(/is closed and ended on 1 December 2027.*can't move into the future/);
    const deadline = { ...noUhf, period: { ...noUhf.period, uploadsCloseAt: '2027-12-04T00:00:00Z' } };
    expect((await validateAmendment(await row(), deadline, NOW, NOW - 60)).reason).toMatch(/froze when uploads closed.*can't change/);
    expect((await validateAmendment(await row(), noUhf, NOW, NOW - 60)).ok).toBe(true);
  });
});

describe('diffRules and summaryOf', () => {
  it('summarises the changes in plain lines', () => {
    const banded = { ...base, contacts: { ...base.contacts, bands: ['20m', '2m'] } };
    expect(diffRules(banded, { ...banded, contacts: { ...banded.contacts, bands: ['20m', '2m', '4m'] } })).toEqual(['Bands: added 4m']);
    expect(diffRules(base, noUhf)).toEqual(['Bands: all → 160m, 80m, 40m, 20m, 15m, 10m, 6m, 2m']);
    const lines = diffRules(base, {
      ...base,
      title: 'WAE 2027',
      period: { ...base.period, end: '2027-11-30T00:00:00Z' },
      leaderboards: base.leaderboards.filter((b) => b.id !== 'andover'),
      awards: (base.awards ?? []).filter((a) => a.leaderboard !== 'andover'),
    });
    expect(lines).toEqual([
      'Title: "Worked All Europe 2027" → "WAE 2027"',
      'End: 1 December 2027 at 00:00 UTC → 30 November 2027 at 00:00 UTC',
      'Boards: removed Andover',
      'Awards: removed Andover Club Winner',
    ]);
  });

  it('keeps the public summary within 500 characters, ending "and N more changes"', () => {
    const many = Array.from({ length: 40 }, (_, i) => `Boards: added Board number ${i} with a long title`);
    const s = summaryOf(many);
    expect(s.length).toBeLessThanOrEqual(500);
    expect(s).toMatch(/; and \d+ more changes$/);
    expect(summaryOf(['Bands: added 4m'])).toBe('Bands: added 4m');
  });
});

describe('applyAmendment', () => {
  beforeEach(scriptedSeason);

  it('records the amendment in one batch and queues every entry, withdrawn included; after the jobs a rebuild agrees (SC-004)', async () => {
    const m1 = await playerId('M1DST');
    await withdraw(env.DB, { contestId: 'wae-2027', entrant: { playerId: m1, callsign: 'M1DST' }, actor: { kind: 'organiser', name: 'test' }, now: NOW - 60 });
    await runScoringUntilIdle(NOW - 30);
    const before = await row();
    const v = await validateAmendment(before, noUhf, NOW, null);
    const lines = diffRules(base, noUhf);
    const r = await applyAmendment(env.DB, store(), {
      row: before,
      contest: v.contest!,
      fromHash: v.fromHash!,
      toHash: v.toHash!,
      lines,
      reason: '70cm dropped at the AGM',
      actor: 'organiser:test',
      now: NOW,
    });

    const after = await row();
    expect(after).toMatchObject({ rules_hash: v.toHash, status: 'open' });
    expect(await env.DB.prepare("SELECT updated_at FROM contests WHERE id = 'wae-2027'").first()).toEqual({ updated_at: NOW });
    expect(JSON.parse(after.rules_json).contacts.bands).toEqual(noUhf.contacts.bands);
    expect(
      await env.DB.prepare('SELECT contest_id, from_hash, to_hash, from_rules_json, summary, reason, amended_by, amended_at FROM contest_amendments').first(),
    ).toEqual({
      contest_id: 'wae-2027',
      from_hash: v.fromHash,
      to_hash: v.toHash,
      from_rules_json: before.rules_json,
      summary: lines[0],
      reason: '70cm dropped at the AGM',
      amended_by: 'organiser:test',
      amended_at: NOW,
    });
    expect(r.summary).toBe(lines[0]);
    const log = await env.DB.prepare("SELECT kind, text, detail_json FROM changelog_entries WHERE contest_id = 'wae-2027' AND kind = 'amendment'").first<{
      text: string;
      detail_json: string;
    }>();
    expect(log!.text).toBe(`Rules amended: ${lines[0]}`);
    expect(JSON.parse(log!.detail_json)).toEqual({ fromHash: v.fromHash, toHash: v.toHash, amendment: r.id });
    expect(await env.DB.prepare("SELECT actor, reason, detail_json FROM audit_log WHERE action = 'contest.amend'").first()).toMatchObject({
      actor: 'organiser:test',
      reason: '70cm dropped at the AGM',
      detail_json: JSON.stringify({ fromHash: v.fromHash, toHash: v.toHash, changes: lines }),
    });
    expect(await env.DB.prepare("SELECT scores_version FROM contest_versions WHERE contest_id = 'wae-2027'").first()).toBeTruthy();

    const entries = (
      await env.DB.prepare("SELECT player_id, status FROM entries WHERE contest_id = 'wae-2027' ORDER BY player_id").all<{
        player_id: number;
        status: string;
      }>()
    ).results;
    expect(entries.some((e) => e.status === 'withdrawn')).toBe(true);
    const jobs = (
      await env.DB.prepare(
        "SELECT player_id FROM scoring_jobs WHERE contest_id = 'wae-2027' AND cause = 'organiser' AND status = 'pending' ORDER BY player_id",
      ).all<{ player_id: number }>()
    ).results;
    expect(jobs.map((j) => j.player_id)).toEqual(entries.map((e) => e.player_id));
    expect(r.queued).toBe(entries.length);

    await runScoringUntilIdle(NOW + 60);
    const rebuilt = await rebuildContest(env.DB, store(), 'wae-2027', NOW + 60);
    expect(compareResults(await storedContest(env.DB, 'wae-2027'), rebuilt)).toEqual([]);
    // The withdrawn entrant was re-scored too: none of their stored credits is on 70cm any more.
    const uhf = await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM credits cr JOIN contacts c ON c.player_id = cr.player_id AND c.fingerprint = cr.fingerprint WHERE cr.contest_id = 'wae-2027' AND cr.player_id = ?1 AND upper(c.band) = '70CM'",
    )
      .bind(m1)
      .first<{ n: number }>();
    expect(uhf!.n).toBe(0);
  });

  it('lists amendments for the rules page, oldest first', async () => {
    const before = await row();
    const v = await validateAmendment(before, noUhf, NOW, null);
    await applyAmendment(env.DB, store(), {
      row: before,
      contest: v.contest!,
      fromHash: v.fromHash!,
      toHash: v.toHash!,
      lines: ['Bands: x'],
      reason: 'r',
      actor: 'organiser:t',
      now: NOW,
    });
    expect(await amendmentChangelog(env.DB, 'wae-2027')).toEqual([{ at: NOW, kind: 'amendment', summary: 'Bands: x', fromHash: v.fromHash, toHash: v.toHash }]);
  });

  it('refuses when the rules changed meanwhile, changing nothing', async () => {
    const before = await row();
    const v = await validateAmendment(before, noUhf, NOW, null);
    await env.DB.prepare("UPDATE contests SET rules_hash = 'someone-else' WHERE id = 'wae-2027'").run();
    await expect(
      applyAmendment(env.DB, store(), {
        row: before,
        contest: v.contest!,
        fromHash: v.fromHash!,
        toHash: v.toHash!,
        lines: ['x'],
        reason: 'r',
        actor: 'organiser:t',
        now: NOW,
      }),
    ).rejects.toThrow(/changed while this amendment was being prepared/);
    expect(await env.DB.prepare('SELECT COUNT(*) AS n FROM contest_amendments').first()).toEqual({ n: 0 });
  });
});
