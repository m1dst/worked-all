/**
 * 025 (research R11): a re-run's scores against the results the club published at the time. A
 * published row is `{ callsign, period, score, board? }`: the period is a segment id or its 1-based
 * position, the board defaults to the contest's first, and the score compared is the board's
 * breakdown for that period. Rows the site scores that were never published are differences too.
 */

export interface BoardScore {
  board: string;
  total: number;
  breakdown: Record<string, number>;
}

export interface EntrantScores {
  callsign: string;
  boards: BoardScore[];
}

export interface PublishedRow {
  callsign: string;
  period: string | number;
  score: number;
  board?: string;
}

export interface Difference {
  callsign: string;
  period: string;
  board: string;
  published: number | null;
  site: number | null;
}

export interface Comparison {
  matched: number;
  total: number;
  differences: Difference[];
}

export function compareWithPublished(
  scores: readonly EntrantScores[],
  rows: readonly PublishedRow[],
  opts: { periods: readonly string[]; board: string },
): Comparison {
  const siteScore = (callsign: string, board: string, period: string): number | null => {
    const v = scores.find((s) => s.callsign === callsign)?.boards.find((b) => b.board === board)?.breakdown[period];
    return typeof v === 'number' && v !== 0 ? v : null;
  };
  const periodOf = (p: string | number): string => {
    if (typeof p === 'number') {
      const id = Number.isInteger(p) ? opts.periods[p - 1] : undefined;
      if (!id) throw new Error(`Published results: period ${p} is not a position between 1 and ${opts.periods.length}.`);
      return id;
    }
    if (!opts.periods.includes(p)) throw new Error(`Published results: "${p}" is not one of the contest's periods (${opts.periods.join(', ')}).`);
    return p;
  };
  const differences: Difference[] = [];
  const published = new Set<string>();
  let matched = 0;
  for (const r of rows) {
    const callsign = r.callsign.trim().toUpperCase();
    const period = periodOf(r.period);
    const board = r.board ?? opts.board;
    published.add(`${callsign}|${board}|${period}`);
    const site = siteScore(callsign, board, period);
    if (site === r.score) matched++;
    else differences.push({ callsign, period, board, published: r.score, site });
  }
  for (const s of [...scores].sort((a, b) => (a.callsign < b.callsign ? -1 : 1)))
    for (const period of opts.periods) {
      const site = siteScore(s.callsign, opts.board, period);
      if (site !== null && !published.has(`${s.callsign}|${opts.board}|${period}`))
        differences.push({ callsign: s.callsign, period, board: opts.board, published: null, site });
    }
  return { matched, total: rows.length, differences };
}
