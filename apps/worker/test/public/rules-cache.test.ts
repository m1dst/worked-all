/**
 * The stored rules page is rebuilt when the rules' wording or layout changes on deploy
 * (RULES_TEXT_VERSION), and when the contest's amendments change.
 */
import { env } from 'cloudflare:test';
import { RULES_TEXT_VERSION, type Contest } from '@worked-all/rules-engine';
import { beforeEach, describe, expect, it } from 'vitest';
import { applyAmendment, diffRules, validateAmendment } from '../../src/contests/amend.js';
import { getContest } from '../../src/contests/store.js';
import { clearPublicMemo } from '../../src/public/cache.js';
import { createD1RefStore } from '../../src/refdata/d1-store.js';
import { client } from '../client.js';
import { setStatus } from '../results-helpers.js';
import { wae2027 } from '../scoring-helpers.js';
import { scriptedSeason, SEASON_END } from '../season-005.js';

const NOW = SEASON_END + 600;
const base = wae2027 as unknown as Contest;
const reworded: Contest = { ...base, tagline: 'Reworded' };
const sections = async () => ((await client({ now: NOW }).get('/contests/wae-2027/rules')).json.sections as { id: string }[]).map((s) => s.id);

describe('the stored rules page', () => {
  beforeEach(async () => {
    await scriptedSeason();
    await setStatus('wae-2027', 'judging');
    clearPublicMemo();
  });

  it('is rebuilt when a stored copy was written by an older rules text', async () => {
    await sections();
    await env.DB.prepare(
      'UPDATE public_cache SET json = \'{"sections":[{"id":"stale"}]}\', version = replace(version, ?1, \':t0\') WHERE key = \'rules:wae-2027\'',
    )
      .bind(`:t${RULES_TEXT_VERSION}`)
      .run();
    clearPublicMemo();
    expect(await sections()).not.toContain('stale');
  });

  it('shows an amendment, and drops it again if the amendment is removed', async () => {
    expect(await sections()).not.toContain('changes');
    const row = (await getContest(env.DB, 'wae-2027'))!.row;
    const v = await validateAmendment(row, reworded, NOW, NOW - 60);
    await applyAmendment(env.DB, createD1RefStore(env.DB), {
      row,
      contest: v.contest!,
      fromHash: v.fromHash!,
      toHash: v.toHash!,
      lines: diffRules(base, reworded),
      reason: 'Tagline reworded',
      actor: 'organiser:test',
      now: NOW,
    });
    expect(await sections()).toContain('changes');

    await env.DB.batch([
      env.DB.prepare("DELETE FROM changelog_entries WHERE contest_id = 'wae-2027' AND kind = 'amendment'"),
      env.DB.prepare("DELETE FROM contest_amendments WHERE contest_id = 'wae-2027'"),
    ]);
    expect(await sections()).not.toContain('changes');
  });
});
