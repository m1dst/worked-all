/** 007 T026 (US3; FR-014, FR-017, SC-003; research R6): the award preview. */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { allocateAwards, type CompiledContest, type Contest } from '@worked-all/rules-engine';
import { registerAs } from '../client.js';
import { resetDb } from '../helpers.js';
import { JUDGING_NOW, segmentedRules, tiedAwardsContest, tiedAwardsRules } from '../results-helpers.js';
import { NOW, playerId } from '../scoring-helpers.js';
import { makeAdjustment } from '../../src/results/adjust.js';
import { awardsPreview, previewText } from '../../src/results/awards-preview.js';
import { rankScores, scoreRowsByBoard } from '../../src/public/boards.js';

describe('awards preview', () => {
  beforeEach(async () => {
    await resetDb();
  });

  it('equals the engine on the adjusted standings and explains every decision', async () => {
    await tiedAwardsContest();
    const p = (await awardsPreview(env.DB, 'tied-2027'))!;
    // The engine on the same adjusted standings.
    const byBoard = await scoreRowsByBoard(env.DB, 'tied-2027');
    const contest = tiedAwardsRules as unknown as Contest;
    const engine = allocateAwards(
      { contest } as unknown as CompiledContest,
      Object.fromEntries(contest.leaderboards.map((b) => [b.id, rankScores(contest, b.id, byBoard.get(b.id) ?? [])])),
    );
    expect(p.results.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => k !== 'callsign')))).toEqual(engine);

    const [gold, silver, club] = p.awards;
    expect(gold!.places).toEqual([{ place: 1, shared: false, winners: [{ playerId: expect.any(Number), callsign: 'G4AAA', score: 30 }] }]);
    // G4BBB and G4CCC tie for Silver.
    expect(silver!.places[0]).toMatchObject({ place: 1, shared: true });
    expect(silver!.places[0]!.winners.map((w) => w.callsign).sort()).toEqual(['G4BBB', 'G4CCC']);
    expect(silver!.skipped).toEqual([{ callsign: 'G4AAA', reason: 'holds-award', award: 'Gold' }]);
    // Swindon best (2 places, minimum 5): everyone above the minimum already holds an award.
    expect(club!.skipped.map((s) => s.callsign)).toEqual(['G4AAA', 'G4BBB', 'G4CCC', 'G4DDD'].filter((c) => club!.skipped.some((s) => s.callsign === c)));
    expect(club!.skipped.find((s) => s.callsign === 'G4DDD')).toEqual({ callsign: 'G4DDD', reason: 'below-minimum', score: 3, minimum: 5 });
    expect(club!.notAwarded.map((x) => x.place)).toEqual([1, 2]);
    expect(previewText(p)).toMatch(/1st \(shared\): G4BBB \(20\), G4CCC \(20\)|1st \(shared\): G4CCC \(20\), G4BBB \(20\)/);
    expect(previewText(p)).toMatch(/skipped G4DDD: 3 is below the minimum of 5/);
  });

  it('a disqualified entrant is left out, with the public reason; the award passes on', async () => {
    await tiedAwardsContest();
    await makeAdjustment(env.DB, {
      contestId: 'tied-2027',
      callsign: 'G4AAA',
      kind: 'disqualify',
      publicReason: 'Broke the station rules',
      actor: 'j',
      reason: 'r',
      now: JUDGING_NOW,
    });
    const p = (await awardsPreview(env.DB, 'tied-2027'))!;
    expect(p.disqualified).toEqual([{ callsign: 'G4AAA', board: null, reason: 'Broke the station rules' }]);
    expect(p.awards[0]!.places[0]!.winners.map((w) => w.callsign).sort()).toEqual(['G4BBB', 'G4CCC']);
    expect(JSON.stringify(p.awards)).not.toContain('G4AAA');
  });

  it('per-segment awards name their segment', async () => {
    const { setupWae } = await import('../scoring-helpers.js');
    await setupWae(['G4AAA']);
    const { registerContest } = await import('../client.js');
    await registerContest(segmentedRules, 'open');
    await registerAs('G4AAA', { now: NOW });
    const pid = await playerId('G4AAA');
    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO entries (contest_id, player_id, status, entered_at, entered_by, updated_at) VALUES ('seg-2027', ?1, 'active', 0, 'entrant', 0)",
      ).bind(pid),
      env.DB.prepare(
        "INSERT INTO scores (contest_id, board, player_id, total, entities, credits, reached_at, completed_at, breakdown_json, bonuses_json, versions_json, engine_version, rules_hash, computed_at) VALUES ('seg-2027', 'p1', ?1, 5, 5, 5, 1, NULL, '{}', '[]', '{}', 'x', 'h', 0)",
      ).bind(pid),
    ]);
    const p = (await awardsPreview(env.DB, 'seg-2027'))!;
    expect(p.awards.map((a) => [a.title, a.segment, a.places.flatMap((x) => x.winners.map((w) => w.callsign))])).toEqual([
      ['Period 1 winner', 'p1', ['G4AAA']],
      ['Period 2 winner', 'p2', []],
    ]);
  });
});
