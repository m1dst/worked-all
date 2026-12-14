/**
 * A contest's leaderboard (006 US1; contracts/pages.md): ranks from the server (the engine's
 * ranking), a board switcher, a callsign search that never re-ranks, sortable columns and weekly
 * movement in words. Public: no sign-in needed.
 */
import { Avatar } from '../avatar/Avatar.js';
import { Flag } from '../frame/Flag.js';
import { useEffect, useMemo, useState } from 'react';
import { Link, useRouter } from '@sdarc/radio-kit/web';
import { ErrorSummary } from '../frame/forms.js';
import { api } from '../lib/site.js';
import { PageBanner } from '../frame/PageBanner.js';
import { CallsignTiles, type TileValues } from '../frame/CallsignTiles.js';
import { QrzLink } from '../frame/QrzLink.js';
import { columnTops, LeagueLegend, OverallMark, TopMark } from '../frame/League.js';
import { ColumnHeader } from '../frame/InfoTip.js';
import { BoardSummary } from '../public/BoardSummary.js';
import { BonusIntro, DetailCells, DetailHeaders, hasDetail, sizesOf, type PeriodBonuses, type RowDetail } from '../public/PeriodDetail.js';

interface Row {
  rank: number;
  callsign: string;
  /** 027: the approved photo's version, or null for the callsign badge. */
  avatar?: number | null;
  /** 028: the entrant's flag, when they have a home country. */
  flag?: string;
  group: string | null;
  total: number;
  breakdown: Record<string, number>;
  bonuses: { label: string; points: number }[];
  /** Judges' points (007), included in the total. */
  adjustment?: number;
  movement?: { kind: 'up' | 'down' | 'same' | 'new'; by?: number };
  /** 034: a period table's detail (contacts, bonus counts, best contact). */
  detail?: RowDetail;
}
export interface BoardView {
  board: { id: string; title: string; breakdown: { key: string; label: string }[]; tiles?: TileValues; bonuses?: PeriodBonuses };
  contest: { id: string; title: string; status: string; groupLabel: string | null };
  boards: { id: string; title: string }[];
  snapshotWeek: string | null;
  rows: Row[];
}

type SortKey = 'rank' | 'callsign' | `b:${string}`;

/** 034: a period that can no longer change says "there were", not "there are". */
const PAST = new Set(['closed', 'judging', 'final']);

const ARROWS = { up: '▲', down: '▼', same: '–', new: '★' } as const;
function movementText(m: Row['movement']): string {
  if (!m) return '';
  if (m.kind === 'up') return `up ${m.by} since last week`;
  if (m.kind === 'down') return `down ${m.by} since last week`;
  if (m.kind === 'same') return 'no change since last week';
  return 'new this week';
}
const PLACES = ['1st', '2nd', '3rd'];

/** "+5", "−3" (a true minus sign) or "0". */
export const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');

export function Leaderboard({ contestId, boardId }: { contestId: string; boardId: string }) {
  const { navigate } = useRouter();
  const [view, setView] = useState<BoardView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<{ key: SortKey; dir: 'ascending' | 'descending' }>({ key: 'rank', dir: 'ascending' });

  useEffect(() => {
    setView(null);
    setError(null);
    api.get<BoardView>(`/contests/${encodeURIComponent(contestId)}/boards/${encodeURIComponent(boardId)}`).then(setView, (e) => setError(api.errorText(e)));
  }, [contestId, boardId]);

  // 007: the adjustment column appears only when a judge has adjusted someone on this board.
  const adjusted = !!view?.rows.some((r) => (r.adjustment ?? 0) !== 0);
  // 034: a period table's detail columns, a count for every bonus size any row has.
  const detailed = !!view && hasDetail(view.rows);
  const sizes = view ? sizesOf(view.rows) : [];
  // 021: the top score in each breakdown column, over the whole board (a search never changes it).
  const tops = useMemo(
    () =>
      view
        ? columnTops(
            view.rows.map((r) => view.board.breakdown.map((b) => r.breakdown[b.key] ?? 0)),
            view.board.breakdown.length,
          )
        : [],
    [view],
  );
  const shown = useMemo(() => {
    if (!view) return [];
    const q = query.trim().toUpperCase();
    const rows = q ? view.rows.filter((r) => r.callsign.includes(q)) : [...view.rows];
    const val = (r: Row): string | number => (sort.key === 'rank' ? r.rank : sort.key === 'callsign' ? r.callsign : (r.breakdown[sort.key.slice(2)] ?? 0));
    rows.sort((a, b) => {
      const x = val(a);
      const y = val(b);
      const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y));
      return (sort.dir === 'ascending' ? c : -c) || a.rank - b.rank;
    });
    return rows;
  }, [view, query, sort]);

  if (!view)
    return (
      <>
        <PageBanner art="chart" title="Leaderboard" />
        <ErrorSummary message={error} />
        {!error && <p>Loading…</p>}
      </>
    );

  // Owner, 2026-12-14: the group column only when someone in the table has a group.
  const groupLabel = view.contest.groupLabel && view.rows.some((r) => r.group) ? view.contest.groupLabel : null;
  const sortBy = (key: SortKey) =>
    setSort((s) => ({ key, dir: s.key === key && s.dir === 'ascending' ? 'descending' : key === 'rank' || key === 'callsign' ? 'ascending' : 'descending' }));
  const header = (key: SortKey, label: string, info: string) => (
    <ColumnHeader label={label} info={info} sort={sort.key === key ? sort.dir : undefined} onSort={() => sortBy(key)} />
  );

  return (
    <>
      <PageBanner art="chart" title={`${view.board.title} leaderboard`}>
        <p className="crumbs hero__crumbs">
          <Link to={`/contests/${encodeURIComponent(view.contest.id)}`}>← {view.contest.title}</Link>
        </p>
      </PageBanner>
      <BoardSummary contestId={view.contest.id} boardTitle={view.board.title} />
      <BonusIntro title={view.board.title} bonuses={view.board.bonuses} past={PAST.has(view.contest.status)} />
      <div className="toolbar">
        {view.boards.length > 1 && (
          <label className="field">
            <span className="field__label">Leaderboard</span>
            <select
              value={view.board.id}
              onChange={(e) => navigate(`/contests/${encodeURIComponent(contestId)}/leaderboards/${encodeURIComponent(e.target.value)}`)}
            >
              {view.boards.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.title}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="field">
          <span className="field__label">Find a callsign</span>
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} autoCapitalize="characters" />
        </label>
      </div>
      <p aria-live="polite" className="field__hint">
        {query.trim() ? `${shown.length} of ${view.rows.length} entrants` : ''}
      </p>
      {view.rows.length === 0 ? (
        <p>No scores yet.</p>
      ) : shown.length === 0 ? (
        <p>No callsign matches "{query.trim()}".</p>
      ) : (
        <>
          <LeagueLegend top={view.board.breakdown.length > 0} />
          <div className="table-wrap" role="region" aria-label="Leaderboard table" tabIndex={0}>
            <table className="table table--league">
              <caption>
                {view.contest.title}: {view.board.title}
              </caption>
              <thead>
                <tr>
                  {header('rank', 'Rank', "The place on this table. Ties are broken as the contest's rules say. Select the heading to sort.")}
                  {view.snapshotWeek && <ColumnHeader label="Since last week" info="How each place has changed since the weekly snapshot." />}
                  {header('callsign', 'Callsign', 'The entrant. Their callsign opens their page here; QRZ opens their QRZ.com page in a new tab.')}
                  {groupLabel && <ColumnHeader label={groupLabel} info="The club or group the entrant belongs to." />}
                  <ColumnHeader label="Total" info="The score: points from counting contacts, plus any bonuses and judges' adjustments." />
                  {adjusted && <ColumnHeader label="Adjustment" info="Points the judges added or removed. They're already in the total." />}
                  {detailed && <DetailHeaders sizes={sizes} />}
                  {view.board.breakdown.map((b) => (
                    <ColumnHeader
                      key={b.key}
                      label={b.label}
                      info={`Points from contacts in ${b.label}. The top score in this category is marked.`}
                      sort={sort.key === `b:${b.key}` ? sort.dir : undefined}
                      onSort={() => sortBy(`b:${b.key}`)}
                    />
                  ))}
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.callsign}>
                    <td className="league__place">
                      {r.rank <= 3 ? (
                        <span className={`medal medal--${r.rank}`}>
                          <span aria-hidden="true">● </span>
                          {PLACES[r.rank - 1]}
                        </span>
                      ) : (
                        r.rank
                      )}
                    </td>
                    {view.snapshotWeek && (
                      <td>
                        {r.movement && (
                          <>
                            <span aria-hidden="true">{ARROWS[r.movement.kind]} </span>
                            <span className="movement">{movementText(r.movement)}</span>
                          </>
                        )}
                      </td>
                    )}
                    <td className="league__call">
                      <Avatar callsign={r.callsign} size="small" version={r.avatar} />
                      {r.flag && <Flag code={r.flag} />}
                      <Link to={`/contests/${encodeURIComponent(view.contest.id)}/entrants/${encodeURIComponent(r.callsign)}`}>
                        {view.board.tiles ? (
                          <>
                            <span className="visually-hidden">{r.callsign}</span>
                            <CallsignTiles callsign={r.callsign} tiles={view.board.tiles} />
                          </>
                        ) : (
                          r.callsign
                        )}
                      </Link>
                      {r.rank === 1 && <OverallMark />}
                      <QrzLink callsign={r.callsign} compact />
                    </td>
                    {groupLabel && <td>{r.group ?? ''}</td>}
                    <td className={r.rank === 1 ? 'num league__overall' : 'num'}>
                      {r.total}
                      {r.bonuses.length > 0 && <span className="field__hint"> (includes {r.bonuses.map((b) => `${b.label} +${b.points}`).join(', ')})</span>}
                    </td>
                    {adjusted && <td className="num">{signed(r.adjustment ?? 0)}</td>}
                    {detailed && <DetailCells detail={r.detail} sizes={sizes} />}
                    {view.board.breakdown.map((b, i) => {
                      const v = r.breakdown[b.key] ?? 0;
                      const top = tops[i] !== null && v === tops[i];
                      return (
                        <td key={b.key} className={top ? 'num league__top' : 'num'}>
                          {v}
                          {top && <TopMark />}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}
