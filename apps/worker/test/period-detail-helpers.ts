/** 034: test helper — each (player, board) period detail recounted from the stored credits. */
import { env } from 'cloudflare:test';
import { detailFor, periodBonuses, periodDetail, type CandidateCredit, type Contest } from '@worked-all/rules-engine';

interface CreditRow {
  player_id: number;
  board: string;
  key: string;
  fingerprint: string;
  qso_at: number;
  call: string;
  points: number;
  multiplier_label: string | null;
}

/** What each scored (player, board) detail should be, recounted from the stored credits. */
export async function recount(contestId: string, rules: Contest): Promise<Map<string, unknown>> {
  const rows = (
    await env.DB.prepare('SELECT player_id, board, key, fingerprint, qso_at, call, points, multiplier_label FROM credits WHERE contest_id = ?1')
      .bind(contestId)
      .all<CreditRow>()
  ).results;
  const groups = new Map<string, CandidateCredit[]>();
  // A board the entrant is on but made no contact in still has a (zero) detail.
  const scored = (await env.DB.prepare('SELECT player_id, board FROM scores WHERE contest_id = ?1').bind(contestId).all<{ player_id: number; board: string }>())
    .results;
  for (const s of scored) groups.set(`${s.player_id}|${s.board}`, []);
  for (const r of rows) {
    const k = `${r.player_id}|${r.board}`;
    const c: CandidateCredit = { board: r.board, key: r.key, qsoAt: r.qso_at, fingerprint: r.fingerprint, call: r.call, points: r.points, dims: {} };
    if (r.multiplier_label !== null) c.multiplierLabel = r.multiplier_label;
    (groups.get(k) ?? groups.set(k, []).get(k)!).push(c);
  }
  const out = new Map<string, unknown>();
  for (const [k, credits] of groups) {
    const board = k.split('|')[1]!;
    const d = detailFor(rules, board);
    if (!d) continue;
    out.set(k, periodDetail(credits, { ...d, sizes: periodBonuses(rules, d.segmentId).map((b) => b.times) }));
  }
  return out;
}
