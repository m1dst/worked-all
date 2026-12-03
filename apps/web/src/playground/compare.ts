/**
 * The draft against a baseline over the same logs (010 research R6; FR-012): per board, every
 * entrant's two ranks and totals and the change in rank; boards in only one version listed as
 * added or removed; and the generated rules pages' line differences.
 */
import { diffLines, rulesViewToMarkdown, type DiffLine, type RulesView } from '@worked-all/rules-engine';
import type { PlaygroundResult } from './score.js';

export interface ComparedRow {
  callsign: string;
  draft: { rank: number; total: number } | null;
  baseline: { rank: number; total: number } | null;
  /** Places gained (positive) or lost; null when on one side only. */
  change: number | null;
}

export interface ComparedBoard {
  id: string;
  title: string;
  status: 'both' | 'added' | 'removed';
  rows: ComparedRow[];
}

export interface Comparison {
  boards: ComparedBoard[];
}

export function compare(draft: PlaygroundResult, baseline: PlaygroundResult): Comparison {
  const boards: ComparedBoard[] = [];
  for (const b of draft.boards) {
    const other = baseline.boards.find((x) => x.id === b.id);
    if (!other) {
      boards.push({ id: b.id, title: b.title, status: 'added', rows: [] });
      continue;
    }
    const was = new Map(other.standings.map((s) => [s.callsign, s]));
    const rows: ComparedRow[] = b.standings.map((s) => {
      const w = was.get(s.callsign);
      return {
        callsign: s.callsign,
        draft: { rank: s.rank, total: s.total },
        baseline: w ? { rank: w.rank, total: w.total } : null,
        change: w ? w.rank - s.rank : null,
      };
    });
    for (const s of other.standings)
      if (!b.standings.some((x) => x.callsign === s.callsign))
        rows.push({ callsign: s.callsign, draft: null, baseline: { rank: s.rank, total: s.total }, change: null });
    boards.push({ id: b.id, title: b.title, status: 'both', rows });
  }
  for (const b of baseline.boards) if (!draft.boards.some((x) => x.id === b.id)) boards.push({ id: b.id, title: b.title, status: 'removed', rows: [] });
  return { boards };
}

/** The baseline's rules page against the draft's, line by line. */
export function rulesDiff(baseline: RulesView, draft: RulesView): DiffLine[] {
  return diffLines(rulesViewToMarkdown(baseline).split('\n'), rulesViewToMarkdown(draft).split('\n'));
}
