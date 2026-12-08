/**
 * The award preview (007 US3; FR-014; research R6): the engine's allocation on the adjusted
 * standings, with every decision explained. Disqualified entrants never reach the engine; they're
 * listed with the public reason. Finalising records exactly this.
 */
import { explainAwards, type AwardResult, type CompiledContest, type Contest } from '@worked-all/rules-engine';
import { rankScores, scoreRowsByBoard, type RankedRow } from '../public/boards.js';
import { isActive, type AdjustmentRow } from './apply.js';

export interface PreviewWinner {
  playerId: number;
  callsign: string;
  score: number;
}

export interface PreviewAward {
  awardId: string;
  title: string;
  board: string;
  boardTitle: string;
  segment: string | null;
  places: { place: number; shared: boolean; winners: PreviewWinner[] }[];
  skipped: ({ callsign: string; reason: 'holds-award'; award: string } | { callsign: string; reason: 'below-minimum'; score: number; minimum: number })[];
  notAwarded: { place: number; reason: 'no-eligible-entrant' }[];
}

export interface AwardsPreview {
  contest: { id: string; title: string; status: string };
  awards: PreviewAward[];
  disqualified: { callsign: string; board: string | null; reason: string }[];
  /** The allocation itself, one row per place and winner (entrantId = player id). */
  results: (AwardResult & { callsign: string | null })[];
  /** Every board's adjusted, ranked standings. */
  standings: Map<string, RankedRow[]>;
}

interface Row {
  id: string;
  title: string;
  status: string;
  rules_json: string;
}

/**
 * `adjustments` (a correction's list, pending ones included) replaces the adjustments in force.
 */
export async function awardsPreview(db: D1Database, contestId: string, opts: { adjustments?: readonly AdjustmentRow[] } = {}): Promise<AwardsPreview | null> {
  const row = await db.prepare('SELECT id, title, status, rules_json FROM contests WHERE id = ?1').bind(contestId).first<Row>();
  if (!row) return null;
  const contest = JSON.parse(row.rules_json) as Contest;
  const byBoard = await scoreRowsByBoard(db, contestId, opts);
  const standings = new Map(contest.leaderboards.map((b) => [b.id, rankScores(contest, b.id, byBoard.get(b.id) ?? [])]));
  const callsign = new Map<string, string>();
  for (const rows of standings.values()) for (const r of rows) callsign.set(r.entrantId, r.callsign);
  // The engine reads only the rules for ranking and awards (006 research R3).
  const cc = { contest } as unknown as CompiledContest;
  const { results, awards } = explainAwards(cc, Object.fromEntries(standings));
  const boardOf = new Map(contest.leaderboards.map((b) => [b.id, b]));
  const titleOf = new Map((contest.awards ?? []).map((a) => [a.id, a.title]));

  const adjustments =
    opts.adjustments ??
    (
      await db
        .prepare(
          "SELECT a.id, a.player_id, a.kind, a.board, a.amount, a.phase, a.published_in, a.undone_at FROM adjustments a WHERE a.contest_id = ?1 AND a.kind = 'disqualify'",
        )
        .bind(contestId)
        .all<AdjustmentRow>()
    ).results;
  const dq = adjustments.filter((a) => a.kind === 'disqualify' && isActive(a));
  const dqRows = dq.length
    ? (
        await db
          .prepare(
            `SELECT a.id, p.callsign, a.board, a.public_reason FROM adjustments a JOIN players p ON p.id = a.player_id
              WHERE a.id IN (SELECT value FROM json_each(?1)) ORDER BY a.id`,
          )
          .bind(JSON.stringify(dq.map((a) => a.id)))
          .all<{ id: number; callsign: string; board: string | null; public_reason: string }>()
      ).results
    : [];

  return {
    contest: { id: row.id, title: row.title, status: row.status },
    awards: awards.map((a) => ({
      awardId: a.awardId,
      title: a.title,
      board: a.board,
      boardTitle: boardOf.get(a.board)?.title ?? a.board,
      segment: boardOf.get(a.board)?.segment ?? null,
      places: a.places.map((p) => ({
        place: p.place,
        shared: p.shared,
        winners: p.winners.map((w) => ({ playerId: Number(w.entrantId), callsign: callsign.get(w.entrantId)!, score: w.score })),
      })),
      skipped: a.skipped.map((s) =>
        s.reason === 'holds-award'
          ? { callsign: callsign.get(s.entrantId)!, reason: s.reason, award: titleOf.get(s.award) ?? s.award }
          : { callsign: callsign.get(s.entrantId)!, reason: s.reason, score: s.score, minimum: s.minimum },
      ),
      notAwarded: a.notAwarded,
    })),
    disqualified: dqRows.map((d) => ({ callsign: d.callsign, board: d.board, reason: d.public_reason })),
    results: results.map((r) => ({ ...r, callsign: r.entrantId ? (callsign.get(r.entrantId) ?? null) : null })),
    standings,
  };
}

/** The preview as text for the organiser. */
export function previewText(p: AwardsPreview): string {
  const lines: string[] = [`Awards for ${p.contest.title} (${p.contest.status}):`];
  const ord = (n: number) => `${n}${[11, 12, 13].includes(n % 100) ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`;
  for (const a of p.awards) {
    lines.push('', `${a.title} (${a.boardTitle}${a.segment ? `, ${a.segment}` : ''})`);
    for (const pl of a.places)
      lines.push(`  ${ord(pl.place)}${pl.shared ? ' (shared)' : ''}: ${pl.winners.map((w) => `${w.callsign} (${w.score})`).join(', ')}`);
    for (const n of a.notAwarded) lines.push(`  ${ord(n.place)}: not awarded (no eligible entrant)`);
    for (const s of a.skipped)
      lines.push(
        s.reason === 'holds-award'
          ? `  skipped ${s.callsign}: already holds ${s.award}`
          : `  skipped ${s.callsign}: ${s.score} is below the minimum of ${s.minimum}`,
      );
  }
  if (p.disqualified.length) {
    lines.push('', 'Disqualified:');
    for (const d of p.disqualified) lines.push(`  ${d.callsign}${d.board ? ` from ${d.board}` : ''}: ${d.reason}`);
  }
  return lines.join('\n');
}
