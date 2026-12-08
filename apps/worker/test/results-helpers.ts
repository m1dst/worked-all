/**
 * 007 test helpers (T002): a WAE 2027 season moved into judging, a contest with tied awards, and
 * a contest whose segments close for uploads at different times. Synthetic data only.
 */
import { env } from 'cloudflare:test';
import g4oed1200 from './fixtures/logs/g4oed-1200.adi?raw';
import m1dst300 from './fixtures/logs/m1dst-300.adi?raw';
import { registerAs, registerContest, type Client } from './client.js';
import { finishAll, NOW, playerId, recordsOf, setupWae, upload, wae2027 } from './scoring-helpers.js';

/** WAE 2027's uploads close on 5 December 2027; this is the next day. */
export const JUDGING_NOW = Date.UTC(2027, 11, 6, 12) / 1000;

export const setStatus = (contestId: string, status: string) => env.DB.prepare('UPDATE contests SET status = ?2 WHERE id = ?1').bind(contestId, status).run();

/**
 * Three entrants with scores in WAE 2027 (G4OED, M1DST, and G4XYZ with half of G4OED's log),
 * then the contest moved to judging. Returns the entrants' clients.
 */
export async function seasonInJudging(): Promise<{ g: Client; m: Client; x: Client }> {
  await setupWae(['G4OED', 'M1DST', 'G4XYZ'], { invited: [{ value: 'M1DST', group: 'SWINDON' }] });
  const { c: g } = await registerAs('G4OED', { now: NOW });
  const { c: m } = await registerAs('M1DST', { now: NOW });
  const { c: x } = await registerAs('G4XYZ', { now: NOW });
  const half = g4oed1200.split('<EOR>').slice(0, 600).join('<EOR>').replaceAll('G4OED', 'G4XYZ') + '<EOR>';
  for (const [c, adif] of [
    [g, g4oed1200],
    [m, m1dst300],
    [x, half],
  ] as const) {
    const { importId } = await upload(c, recordsOf(adif));
    await finishAll(c, importId);
  }
  await setStatus('wae-2027', 'judging');
  for (const c of [g, m, x]) c.now = JUDGING_NOW;
  return { g, m, x };
}

/**
 * Rules with one award per entrant, two awards on the same board and a minimum score; scores are
 * written directly so that two entrants tie at the second award's cut-off.
 */
export const tiedAwardsRules = {
  ...wae2027,
  id: 'tied-2027',
  title: 'Tied Awards 2027',
  awards: [
    { id: 'gold', title: 'Gold', leaderboard: 'overall', places: 1 },
    { id: 'silver', title: 'Silver', leaderboard: 'overall', places: 1 },
    { id: 'club', title: 'Swindon best', leaderboard: 'swindon', places: 2, minimumScore: 5 },
  ],
  awardPolicy: { oneAwardPerEntrant: true },
};

export async function tiedAwardsContest(): Promise<{ contestId: string; players: Record<string, number> }> {
  const calls = ['G4AAA', 'G4BBB', 'G4CCC', 'G4DDD'];
  await setupWae(calls, { invited: calls.map((value) => ({ value, group: 'SWINDON' })) });
  await registerContest(tiedAwardsRules, 'open');
  const players: Record<string, number> = {};
  // G4AAA 30, G4BBB 20 and G4CCC 20 (tied), G4DDD 3 (below Swindon's minimum of 5).
  const totals: Record<string, number> = { G4AAA: 30, G4BBB: 20, G4CCC: 20, G4DDD: 3 };
  for (const call of calls) {
    await registerAs(call, { now: NOW });
    const pid = await playerId(call);
    players[call] = pid;
    const t = totals[call]!;
    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO entries (contest_id, player_id, status, grp, entered_at, entered_by, first_upload_at, updated_at) VALUES ('tied-2027', ?1, 'active', 'SWINDON', 0, 'entrant', 0, 0)",
      ).bind(pid),
      ...['overall', 'swindon'].map((board) =>
        env.DB.prepare(
          `INSERT INTO scores (contest_id, board, player_id, total, entities, credits, reached_at, completed_at, breakdown_json, bonuses_json, versions_json, engine_version, rules_hash, computed_at)
           VALUES ('tied-2027', ?2, ?1, ?3, ?3, ?3, 1000, NULL, '{}', '[]', '{}', 'x', 'h', 0)`,
        ).bind(pid, board, t),
      ),
    ]);
  }
  await setStatus('tied-2027', 'judging');
  return { contestId: 'tied-2027', players };
}

/**
 * WAE 2027 split into two segments with their own boards and awards: Period 1 (January–June,
 * uploads close 1 July) and Period 2 (July–November, uploads close with the contest).
 */
export const segmentedRules = {
  ...wae2027,
  id: 'seg-2027',
  title: 'Segmented 2027',
  period: {
    ...wae2027.period,
    segments: [
      { id: 'p1', title: 'Period 1', start: '2027-01-01T00:00:00Z', end: '2027-07-01T00:00:00Z', uploadsCloseAt: '2027-07-01T00:00:00Z' },
      { id: 'p2', title: 'Period 2', start: '2027-07-01T00:00:00Z', end: '2027-12-01T00:00:00Z', uploadsCloseAt: '2027-12-05T00:00:00Z' },
    ],
  },
  leaderboards: [
    { ...wae2027.leaderboards[0]!, id: 'p1', title: 'Period 1', segment: 'p1' },
    { ...wae2027.leaderboards[0]!, id: 'p2', title: 'Period 2', segment: 'p2' },
  ],
  awards: [
    { id: 'p1-winner', title: 'Period 1 winner', leaderboard: 'p1', places: 1 },
    { id: 'p2-winner', title: 'Period 2 winner', leaderboard: 'p2', places: 1 },
  ],
};

export async function segmentedContest(members: string[]): Promise<void> {
  await setupWae(members);
  await registerContest(segmentedRules, 'open');
}
