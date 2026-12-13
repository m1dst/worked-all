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

/** A small line of weekly figures for a table row. Decorative: the row gives the numbers in text. */
export function Sparkline({ values }: { values: number[] }) {
  const max = Math.max(1, ...values);
  const W = 60;
  const H = 16;
  const step = values.length > 1 ? W / (values.length - 1) : 0;
  const points = values.map((v, i) => `${(i * step).toFixed(1)},${(H - 1 - (v / max) * (H - 2)).toFixed(1)}`).join(' ');
  return (
    <svg className="activity-spark" viewBox={`0 0 ${W} ${H}`} aria-hidden="true" focusable="false">
      <polyline className="activity-spark-line" points={points} />
    </svg>
  );
}

/** Bars grouped by item, one bar per series, each series scaled to its own largest value. */
export function GroupedBars({ groups, series }: { groups: number[][]; series: number }) {
  const maxes = Array.from({ length: series }, (_, s) => Math.max(1, ...groups.map((g) => g[s] ?? 0)));
  const BAR = 4;
  const W = series * BAR + 4;
  const H = 60;
  return (
    <svg className="activity-chart" viewBox={`0 0 ${Math.max(1, groups.length) * W} ${H}`} preserveAspectRatio="none" aria-hidden="true" focusable="false">
      {groups.map((g, i) => (
        <g key={i} className="activity-group">
          {g.map((v, s) => {
            const h = (v / maxes[s]!) * (H - 2);
            return <rect key={s} className={`activity-bar activity-bar--${s + 1}`} x={i * W + 2 + s * BAR} y={H - h} width={BAR - 1} height={h} />;
          })}
        </g>
      ))}
    </svg>
  );
}

/**
 * US4: rows written each day against the stop point (the dashed line). Paused days are hatched as
 * well as coloured, so they don't rely on colour; the page also names them in words.
 */
export function UsageBars({ days, stopAt }: { days: { rowsWritten: number; paused: boolean }[]; stopAt: number }) {
  const W = 8;
  const H = 60;
  const max = Math.max(stopAt, ...days.map((d) => d.rowsWritten));
  const y = (v: number) => H - (v / max) * (H - 2);
  return (
    <svg className="activity-chart" viewBox={`0 0 ${Math.max(1, days.length) * W} ${H}`} preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <defs>
        <pattern id="activity-paused" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect className="activity-paused-ground" width="4" height="4" />
          <rect className="activity-paused-stripe" width="2" height="4" />
        </pattern>
      </defs>
      {days.map((d, i) => (
        <rect
          key={i}
          className={d.paused ? 'activity-bar activity-bar--paused' : 'activity-bar'}
          x={i * W + 1}
          y={y(d.rowsWritten)}
          width={W - 2}
          height={H - y(d.rowsWritten)}
        />
      ))}
      <line className="activity-stop" x1="0" x2={days.length * W} y1={y(stopAt)} y2={y(stopAt)} />
    </svg>
  );
}
