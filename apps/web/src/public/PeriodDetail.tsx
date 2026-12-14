/**
 * 034 (contracts/ui.md): a period table's extra columns — contacts counted, a count per bonus size,
 * the best contact — and the introduction listing the period's bonuses. One component for the
 * Leaderboard and Results tables, so both look the same (FR-006). The worked station links to its
 * QRZ.com page (owner, 2026-12-13), never to an entrant page: it isn't an entrant (research R10).
 */
import { ColumnHeader } from '../frame/InfoTip.js';
import { Flag } from '../frame/Flag.js';
import { QrzLink } from '../frame/QrzLink.js';

export interface PeriodBonusItem {
  times: number;
  label: string;
  when: string;
}
export type PeriodBonuses = { kind: 'none' } | { kind: 'listed'; items: PeriodBonusItem[] } | { kind: 'secret'; revealsAt: string };

export interface RowDetail {
  contacts: number;
  bonuses?: Record<string, number>;
  best?: { call: string; points: number; times?: number; label?: string; flag?: string };
}

const N = (n: number) => n.toLocaleString('en-GB');
const DATE = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/** The sizes the table shows a column for: every size any row counts, smallest first. */
export function sizesOf(rows: readonly { detail?: RowDetail }[]): number[] {
  return [...new Set(rows.flatMap((r) => Object.keys(r.detail?.bonuses ?? {}).map(Number)))].sort((a, b) => a - b);
}

/** True when the table has detail to show. */
export const hasDetail = (rows: readonly { detail?: RowDetail }[]) => rows.some((r) => r.detail);

const sizeName = (n: number) => (n === 2 ? 'Doubles (×2)' : n === 3 ? 'Triples (×3)' : `×${n} bonuses`);
const sizeWords = (n: number) => (n === 2 ? 'double' : n === 3 ? 'triple' : `×${n}`);

export function DetailHeaders({ sizes }: { sizes: readonly number[] }) {
  return (
    <>
      <ColumnHeader label="Contacts" info="The contacts that counted in this period: each one once, as the rules count them." />
      {sizes.map((n) => (
        <ColumnHeader key={n} label={sizeName(n)} info={`How many of the contacts that counted earned a ${sizeWords(n)} bonus.`} />
      ))}
      <ColumnHeader
        label="Best contact"
        info="The station worked for the entrant's highest-scoring contact in this period, its points, and its bonus if it earned one."
      />
    </>
  );
}

/** A bonus's size as a badge: "×2" blue, "×3" gold, bigger navy (owner, 2026-12-13). */
export function BonusBadge({ times }: { times: number }) {
  return <span className={`bonus-badge bonus-badge--${times === 2 ? '2' : times === 3 ? '3' : 'more'}`}>×{times}</span>;
}

export function bestText(best: NonNullable<RowDetail['best']>): string {
  const bonus = (best.times ?? 1) > 1 ? ` · ×${best.times}${best.label ? ` ${best.label}` : ''}` : '';
  return `${best.call} · ${N(best.points)} pts${bonus}`;
}

export function DetailCells({ detail, sizes }: { detail: RowDetail | undefined; sizes: readonly number[] }) {
  return (
    <>
      <td className="num">{detail ? N(detail.contacts) : ''}</td>
      {sizes.map((n) => (
        <td key={n} className="num">
          {detail?.bonuses ? N(detail.bonuses[String(n)] ?? 0) : ''}
        </td>
      ))}
      <td className="period-best">{detail?.best ? <BestContact best={detail.best} /> : ''}</td>
    </>
  );
}

function BestContact({ best }: { best: NonNullable<RowDetail['best']> }) {
  return (
    <>
      {best.flag && <Flag code={best.flag} />}
      <QrzLink callsign={best.call} /> · {N(best.points)} pts
      {(best.times ?? 1) > 1 && (
        <>
          {' · '}
          <BonusBadge times={best.times!} />
          {best.label && ` ${best.label}`}
        </>
      )}
    </>
  );
}

/** The introduction above a period's table. `past` once the period can no longer change. */
export function BonusIntro({ title, bonuses, past }: { title: string; bonuses: PeriodBonuses | undefined; past: boolean }) {
  if (!bonuses) return null;
  if (bonuses.kind === 'secret')
    return (
      <p className="period-intro">
        {title}’s bonuses are secret until {DATE.format(new Date(bonuses.revealsAt))}. Scores already include them.
      </p>
    );
  if (bonuses.kind === 'none') return <p className="period-intro">{past ? `There were no bonuses in ${title}.` : `There are no bonuses in ${title}.`}</p>;
  return (
    <p className="period-intro">
      <strong>{title}’s bonuses:</strong>{' '}
      {bonuses.items.map((b, i) => (
        <span key={i}>
          {i > 0 && ' · '}
          <BonusBadge times={b.times} /> {b.label}
          {b.when && ` (${b.when})`}
        </span>
      ))}
    </p>
  );
}
