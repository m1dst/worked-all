/**
 * 021: league tables in the club website's style. The top score in each column is marked yellow
 * outlined in red, the overall winner's total solid red with a cup by the callsign; the legend says
 * so in words, and each marked cell carries hidden text for screen readers (never colour alone).
 */
import { Cup } from './Winner.js';

/** The highest positive value in each column, or null when a column has none. */
export function columnTops(rows: readonly (readonly (number | null)[])[], columns: number): (number | null)[] {
  return Array.from({ length: columns }, (_, i) => {
    let best: number | null = null;
    for (const r of rows) {
      const v = r[i];
      if (v !== null && v !== undefined && v > 0 && (best === null || v > best)) best = v;
    }
    return best;
  });
}

/** A published score as a number ("1,077" → 1077), or null when it isn't one. */
export function numberOf(text: string): number | null {
  const t = text.replace(/[,\s]/g, '');
  return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : null;
}

export function LeagueLegend({ top = true, winner = 'Overall winner' }: { top?: boolean; winner?: string }) {
  return (
    <ul className="league-legend" aria-label="Key">
      {top && (
        <li>
          <span className="chip chip--top">Top in category</span>
        </li>
      )}
      <li>
        <span className="chip chip--overall">{winner}</span>
      </li>
    </ul>
  );
}

/** A cell's marks: hidden words for the top score; the cup and words go by the winner's callsign. */
export function TopMark() {
  return <span className="visually-hidden"> (top in category)</span>;
}

export function OverallMark({ label = 'overall winner' }: { label?: string }) {
  return (
    <>
      {' '}
      <Cup />
      <span className="visually-hidden"> {label}</span>
    </>
  );
}
