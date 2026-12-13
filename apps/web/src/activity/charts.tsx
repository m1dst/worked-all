/**
 * 030 research R12: the Activity charts. Each drawing is decorative (aria-hidden); its figures are
 * given in a sentence and in a table inside "Show as a table". Colours come from tokens via classes.
 */
import type { ReactNode } from 'react';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** The Monday of an ISO week ("2027-W48"), as seconds. */
export function weekMonday(week: string): number {
  const [y, w] = week.split('-W').map(Number) as [number, number];
  // 4 January is always in week 1.
  const jan4 = Date.UTC(y, 0, 4);
  const day = new Date(jan4).getUTCDay() || 7;
  return (jan4 - (day - 1) * 86_400_000 + (w - 1) * 7 * 86_400_000) / 1000;
}

/** "29 Nov 2027". */
export function shortDate(seconds: number): string {
  const d = new Date(seconds * 1000);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

export const weekLabel = (week: string) => shortDate(weekMonday(week));

const n = (x: number) => x.toLocaleString('en-GB');

/** Bars, one per item, scaled to the largest. */
export function Bars({ values, className }: { values: number[]; className?: string }) {
  const max = Math.max(1, ...values);
  const W = 8;
  const H = 60;
  return (
    <svg
      className={`activity-chart ${className ?? ''}`.trim()}
      viewBox={`0 0 ${Math.max(1, values.length) * W} ${H}`}
      preserveAspectRatio="none"
      aria-hidden="true"
      focusable="false"
    >
      {values.map((v, i) => {
        const h = (v / max) * (H - 2);
        return <rect key={i} className="activity-bar" x={i * W + 1} y={H - h} width={W - 2} height={h} />;
      })}
    </svg>
  );
}

/** A chart's table version, folded away under "Show as a table". */
export function ChartTable({ head, rows, caption }: { head: string[]; rows: ReactNode[][]; caption: string }) {
  return (
    <details className="activity-table">
      <summary>Show as a table</summary>
      <div className="table-wrap" role="region" aria-label={`${caption}, as a table`} tabIndex={0}>
        <table className="table">
          <caption className="visually-hidden">{caption}</caption>
          <thead>
            <tr>
              {head.map((h) => (
                <th key={h} scope="col">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                {r.map((c, j) =>
                  j === 0 ? (
                    <th key={j} scope="row">
                      {c}
                    </th>
                  ) : (
                    <td key={j}>{typeof c === 'number' ? n(c) : c}</td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
