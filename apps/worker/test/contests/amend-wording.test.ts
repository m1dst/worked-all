/**
 * A change to the rules' wording alone (`text`, `tagline`) is allowed in judging and final as well,
 * re-scores nobody, and moves the stored scores to the new rules hash so they don't look stale.
 */
import { env } from 'cloudflare:test';
import type { Contest } from '@worked-all/rules-engine';
import { beforeEach, describe, expect, it } from 'vitest';
import { applyAmendment, diffRules, validateAmendment, wordingOnly } from '../../src/contests/amend.js';
import { getContest } from '../../src/contests/store.js';
import { createD1RefStore } from '../../src/refdata/d1-store.js';
import { staleScores } from '../../src/scoring/rebuild.js';
import { setStatus } from '../results-helpers.js';
import { wae2027 } from '../scoring-helpers.js';
import { runScoringUntilIdle, scriptedSeason, SEASON_END } from '../season-005.js';

const NOW = SEASON_END + 600;
const base = wae2027 as unknown as Contest;
const notes = (base.text?.notes ?? []).map((n) => n.replace(/ ?Results are announced at the Christmas Dinner\./, ''));
const reworded: Contest = { ...base, text: { ...base.text, notes } };
const noUhf: Contest = { ...base, contacts: { ...base.contacts, bands: ['160m', '80m', '40m', '20m', '15m', '10m', '6m', '2m'] } };
const row = async () => (await getContest(env.DB, 'wae-2027'))!.row;
const count = async (sql: string) => (await env.DB.prepare(sql).first<{ n: number }>())!.n;

describe('wording-only amendments', () => {
  beforeEach(scriptedSeason);

  it('tells wording from anything that scores, enters or dates', () => {
    expect(notes.join(' ')).not.toMatch(/Christmas/);
    expect(wordingOnly(base, reworded)).toBe(true);
    expect(wordingOnly(base, { ...base, tagline: 'Something new' })).toBe(true);
    expect(wordingOnly(base, noUhf)).toBe(false);
    expect(wordingOnly(base, { ...reworded, title: 'Another title' })).toBe(false);
  });

  it('are allowed in judging and final, while other changes are still refused', async () => {
    for (const status of ['judging', 'final']) {
      await setStatus('wae-2027', status);
      const v = await validateAmendment(await row(), reworded, NOW, NOW - 60);
      expect(v, status).toMatchObject({ ok: true, wordingOnly: true });
      expect((await validateAmendment(await row(), noUhf, NOW, NOW - 60)).reason).toMatch(
        /can't be amended\. Only the wording \(text, tagline\) can still change/,
      );
    }
    await setStatus('wae-2027', 'draft');
    expect((await validateAmendment(await row(), reworded, NOW, null)).reason).toMatch(/is a draft/);
  });

  it('change the rules in judging without re-scoring anyone, and keep the scores current', async () => {
    await runScoringUntilIdle(NOW - 30);
    await setStatus('wae-2027', 'judging');
    const before = await row();
    const scores = await env.DB.prepare("SELECT player_id, board, total, breakdown_json FROM scores WHERE contest_id = 'wae-2027' ORDER BY 1, 2").all();
    expect(scores.results.length).toBeGreaterThan(0);
    const jobs = await count("SELECT count(*) AS n FROM scoring_jobs WHERE contest_id = 'wae-2027'");

    const v = await validateAmendment(before, reworded, NOW, NOW - 60);
    const lines = diffRules(base, reworded);
    expect(lines).toEqual(['Rules text changed']);
    const r = await applyAmendment(env.DB, createD1RefStore(env.DB), {
      row: before,
      contest: v.contest!,
      fromHash: v.fromHash!,
      toHash: v.toHash!,
      lines,
      reason: 'Dinner line removed',
      actor: 'organiser:test',
      now: NOW,
    });

    expect(r.queued).toBe(0);
    const after = await row();
    expect(after).toMatchObject({ status: 'judging', rules_hash: v.toHash });
    expect(JSON.parse(after.rules_json).text.notes).toEqual(notes);
    expect(await count("SELECT count(*) AS n FROM scoring_jobs WHERE contest_id = 'wae-2027'")).toBe(jobs);
    expect(await env.DB.prepare("SELECT player_id, board, total, breakdown_json FROM scores WHERE contest_id = 'wae-2027' ORDER BY 1, 2").all()).toEqual(
      expect.objectContaining({ results: scores.results }),
    );
    expect(await count(`SELECT count(*) AS n FROM scores WHERE contest_id = 'wae-2027' AND rules_hash <> '${v.toHash}'`)).toBe(0);
    const engine = (await env.DB.prepare("SELECT engine_version AS e FROM scores WHERE contest_id = 'wae-2027' LIMIT 1").first<{ e: string }>())!.e;
    expect(await staleScores(env.DB, 'wae-2027', engine, v.toHash!)).toEqual([]);
    expect(await env.DB.prepare("SELECT summary, reason FROM contest_amendments WHERE contest_id = 'wae-2027'").first()).toEqual({
      summary: 'Rules text changed',
      reason: 'Dinner line removed',
    });
    const audit = await env.DB.prepare("SELECT detail_json FROM audit_log WHERE action = 'contest.amend'").first<{ detail_json: string }>();
    expect(JSON.parse(audit!.detail_json)).toMatchObject({ wordingOnly: true, changes: ['Rules text changed'] });
  });
});
