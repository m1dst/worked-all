/**
 * 005 T029 (SC-008, master acceptance 4): after a season of uploads and reference-data and entry
 * changes, the stored results equal a rebuild from scratch, byte for byte; that includes a
 * country file applied between two batches of one import.
 */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { resetDb } from './helpers.js';
import { playerId } from './scoring-helpers.js';
import { scriptedSeason, SEASON_END } from './season-005.js';
import { createD1RefStore } from '../src/refdata/d1-store.js';
import { canonicalResults, compareResults, rebuildContest, storedContest } from '../src/scoring/rebuild.js';

beforeEach(() => resetDb());

describe('reproducible results (SC-008)', () => {
  it('stored credits and scores equal a full rebuild after a scripted season', async () => {
    await scriptedSeason();
    expect(await env.DB.prepare('SELECT COUNT(*) AS n FROM rescore_requests WHERE done_at IS NULL').first()).toEqual({ n: 0 });
    const rebuilt = await rebuildContest(env.DB, createD1RefStore(env.DB), 'wae-2027', SEASON_END);
    const stored = await storedContest(env.DB, 'wae-2027');
    expect(compareResults(stored, rebuilt)).toEqual([]);
    expect(canonicalResults(stored)).toBe(canonicalResults(rebuilt));

    // The season mattered: Germany left Europe, the deleted account is gone, M1DST changed club.
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM credits WHERE key LIKE '%Germany%' OR dims_json LIKE '%\"DL\"%'").first<{ n: number }>())!.n).toBe(
      0,
    );
    const del = await playerId('G4DEL');
    expect((await env.DB.prepare('SELECT COUNT(*) AS n FROM contacts WHERE player_id = ?1').bind(del).first<{ n: number }>())!.n).toBe(0);
    expect(rebuilt.entrants.find((e) => e.callsign === 'G4OED')!.credits.length).toBeGreaterThan(20);
    expect(
      await env.DB.prepare("SELECT grp FROM entries WHERE player_id = ?1 AND contest_id = 'wae-2027'")
        .bind(await playerId('M1DST'))
        .first(),
    ).toEqual({ grp: 'ANDOVER' });
  });
});
