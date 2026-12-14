/**
 * A contest's results (007 US4; contracts/pages.md): the revision line, a podium per award with
 * links to the winners' certificates, per-segment winners, the final table of each board, and the
 * judges' adjustments. Before the results are published it says why there are none yet.
 */
import { Avatar } from '../avatar/Avatar.js';
import { Flag } from '../frame/Flag.js';
import { useEffect, useState } from 'react';
import { ApiClientError, Link } from '@sdarc/radio-kit/web';
import { ErrorSummary } from '../frame/forms.js';
import { api } from '../lib/site.js';
import { ordinal } from './Entrant.js';
import { signed } from './Leaderboard.js';
import { QrzLink } from '../frame/QrzLink.js';
import { ColumnHeader } from '../frame/InfoTip.js';
import { BonusIntro, DetailCells, DetailHeaders, hasDetail, sizesOf, type PeriodBonuses, type RowDetail } from '../public/PeriodDetail.js';
import { FunFigure, FunIcon, FunWaves } from '../results/FunIcon.js';

interface Revision {
  number: number;
  kind: 'final' | 'correction';
  publishedAt: string;
  note: string | null;
}

export interface ResultsData {
  contest: { id: string; title: string; status: string };
  revision: Revision;
  revisions: Revision[];
  awards: {
    id: string;
    title: string;
    board: string;
    segment: string | null;
    places: { place: number; shared: boolean; winners: { callsign: string; flag?: string; score: number; certificate: string | null }[] }[];
  }[];
  boards: { id: string; title: string; segment: string | null; entrants: number }[];
  segments: { id: string; title: string; winners: { award: string; callsign: string; flag?: string }[] }[];
  adjustments: { callsign: string; board: string | null; kind: string; effect: string; reason: string; revision: number }[];
  /** 026 (FR-011): unofficial fun awards; absent from older responses. */
  funAwards?: { kind: string; label: string; winners: { callsign: string; flag?: string; certificate: string | null }[]; figure: string; joint: boolean }[];
}

interface BoardData {
  board: { id: string; title: string; breakdown: { key: string; label: string }[]; bonuses?: PeriodBonuses };
  revision: number;
  rows: {
    rank: number;
    callsign: string;
    group: string | null;
    total: number;
    breakdown: Record<string, number>;
    adjustment: number;
    /** 027: the approved photo's version, or null for the callsign badge. */
    avatar?: number | null;
    /** 028: the entrant's flag, when they have a home country. */
    flag?: string;
    /** 034: a period table's detail (contacts, bonus counts, best contact). */
    detail?: RowDetail;
  }[];
}

const DATE = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const day = (iso: string) => DATE.format(new Date(iso));

function revisionLine(r: Revision): string {
  return r.kind === 'final' ? `Results published ${day(r.publishedAt)}.` : `Revision ${r.number}, corrected ${day(r.publishedAt)}: ${r.note ?? ''}`;
}

function Place({ place, shared }: { place: number; shared: boolean }) {
  const text = `${ordinal(place)}${shared ? ' (shared)' : ''}`;
  return place <= 3 ? (
    <span className={`medal medal--${place}`}>
      <span aria-hidden="true">● </span>
      {text}
    </span>
  ) : (
    <span>{text}</span>
  );
}

type Award = ResultsData['awards'][number];

/** A trophy for the whole-contest award: decoration only. */
function Trophy() {
  return (
    <svg
      className="award-card__trophy"
      viewBox="0 0 48 48"
      width="48"
      height="48"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M15 6h18v11a9 9 0 0 1-18 0z" />
      <path d="M15 10H8.5v3a7 7 0 0 0 7 7M33 10h6.5v3a7 7 0 0 1-7 7" />
      <path d="M24 26v8M17 42h14M19 42l1.5-8h7l1.5 8" />
      <path d="M24 10.5l1.4 2.9 3.1.4-2.3 2.2.6 3.1-2.8-1.5-2.8 1.5.6-3.1-2.3-2.2 3.1-.4z" />
    </svg>
  );
}

/** One award: its places as medals, each winner on a line with their score. */
function AwardCard({ award: a, hero }: { award: Award; hero: boolean }) {
  return (
    <li className={hero ? 'award-card award-card--hero' : 'award-card'}>
      {hero && <FunWaves className="award-card__waves" />}
      <div className="award-card__head">
        {hero && <Trophy />}
        <h3 className="award-card__title">{a.title}</h3>
      </div>
      <ol className="award-card__places">
        {a.places.map((p) => (
          <li key={p.place} className="award-place">
            <span className={`award-medal award-medal--${p.place <= 3 ? p.place : 'n'}`}>{ordinal(p.place)}</span>
            <div className="award-place__who">
              {p.shared && <span className="award-shared">Shared</span>}
              {p.winners.length === 0 ? (
                <span className="award-none">Not awarded</span>
              ) : (
                p.winners.map((w) => (
                  <div key={w.callsign} className="award-winner">
                    <span className="award-winner__call">
                      {w.flag && <Flag code={w.flag} />}
                      {w.certificate ? <Link to={`/certificates/${w.certificate}`}>{w.callsign}</Link> : <QrzLink callsign={w.callsign} />}
                      {w.certificate && <QrzLink callsign={w.callsign} compact />}
                    </span>
                    <span className="award-winner__score">
                      <span className="award-winner__score-label">Score</span> <span className="award-winner__points">{w.score.toLocaleString('en-GB')}</span>
                    </span>
                  </div>
                ))
              )}
            </div>
          </li>
        ))}
      </ol>
    </li>
  );
}

function FinalTable({ contestId, data, revision }: { contestId: string; data: ResultsData; revision: number }) {
  const [board, setBoard] = useState(data.boards[0]?.id ?? '');
  const [table, setTable] = useState<BoardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!board) return;
    setTable(null);
    setError(null);
    api
      .get<BoardData>(`/contests/${encodeURIComponent(contestId)}/results/boards/${encodeURIComponent(board)}?revision=${revision}`)
      .then(setTable, (e) => setError(api.errorText(e)));
  }, [contestId, board, revision]);
  const adjusted = !!table?.rows.some((r) => r.adjustment !== 0);
  const groups = !!table?.rows.some((r) => r.group);
  return (
    <section aria-labelledby="tables-heading">
      <h2 id="tables-heading">Final tables</h2>
      {data.boards.length > 1 && (
        <div className="field">
          <label htmlFor="final-board">Table</label>
          <select id="final-board" value={board} onChange={(e) => setBoard(e.target.value)}>
            {data.boards.map((b) => (
              <option key={b.id} value={b.id}>
                {b.title}
              </option>
            ))}
          </select>
        </div>
      )}
      <ErrorSummary message={error} />
      {!table && !error && <p>Loading…</p>}
      {table && <BonusIntro title={table.board.title} bonuses={table.board.bonuses} past />}
      {table && table.rows.length === 0 && <p>No scores on this table.</p>}
      {table && table.rows.length > 0 && (
        <div className="table-wrap" role="region" aria-label={`${table.board.title} final table`} tabIndex={0}>
          <table className="table">
            <caption>{`${data.contest.title}: ${table.board.title} final table`}</caption>
            <thead>
              <tr>
                <ColumnHeader label="Rank" info="The final place on this table, after any judges' adjustments." />
                <ColumnHeader label="Callsign" info="The entrant. The callsign opens their QRZ.com page in a new tab." />
                {groups && <ColumnHeader label="Club" info="The club or group the entrant belongs to." />}
                <ColumnHeader label="Total" info="The final score: points from counting contacts, plus bonuses and judges' adjustments." />
                {adjusted && (
                  <ColumnHeader label="Adjustment" info="Points the judges added or removed; already in the total. The reasons are listed under Adjustments." />
                )}
                {hasDetail(table.rows) && <DetailHeaders sizes={sizesOf(table.rows)} />}
                {table.board.breakdown.map((b) => (
                  <th key={b.key} scope="col">
                    {b.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {table.rows.map((r) => (
                <tr key={r.callsign}>
                  <td>{r.rank <= 3 ? <Place place={r.rank} shared={false} /> : r.rank}</td>
                  <td className="results__call">
                    <Avatar callsign={r.callsign} size="small" version={r.avatar} />
                    {r.flag && <Flag code={r.flag} />}
                    <QrzLink callsign={r.callsign} />
                  </td>
                  {groups && <td>{r.group ?? ''}</td>}
                  <td>{r.total}</td>
                  {adjusted && <td>{signed(r.adjustment)}</td>}
                  {hasDetail(table.rows) && <DetailCells detail={r.detail} sizes={sizesOf(table.rows)} />}
                  {table.board.breakdown.map((b) => (
                    <td key={b.key}>{r.breakdown[b.key] ?? 0}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export function Results({ contestId, revision }: { contestId: string; revision?: number }) {
  const [data, setData] = useState<ResultsData | null>(null);
  const [pending, setPending] = useState<{ status: string; uploadsCloseAt: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setData(null);
    setPending(null);
    setError(null);
    const path = `/contests/${encodeURIComponent(contestId)}/results${revision ? `/revisions/${revision}` : ''}`;
    api.get<ResultsData>(path).then(setData, (e: unknown) => {
      if (e instanceof ApiClientError && e.code === 'RESULTS_NOT_PUBLISHED' && e.details) setPending(e.details as { status: string; uploadsCloseAt: string });
      else setError(api.errorText(e));
    });
  }, [contestId, revision]);

  if (pending)
    return pending.status === 'judging' ? (
      <p>Uploads have closed and the results are being prepared.</p>
    ) : (
      <p>Uploads close on {day(pending.uploadsCloseAt)}. The results are published after judging.</p>
    );
  if (error) return <ErrorSummary message={error} />;
  if (!data) return <p>Loading…</p>;

  const latest = data.revisions.at(-1)!;
  const periodsWithoutCard = data.segments.filter((s) => !data.awards.some((a) => a.segment === s.id));
  const base = `/contests/${encodeURIComponent(data.contest.id)}/results`;
  return (
    <>
      {data.revision.number !== latest.number && (
        <p className="notice notice--info">
          This is revision {data.revision.number}; the current results are <Link to={base}>revision {latest.number}</Link>.
        </p>
      )}
      <p>{revisionLine(data.revision)}</p>
      {data.revisions.length > 1 && (
        <nav aria-label="Results revisions">
          <ul>
            {data.revisions
              .filter((r) => r.number !== data.revision.number)
              .map((r) => (
                <li key={r.number}>
                  <Link to={r.number === latest.number ? base : `${base}/revisions/${r.number}`}>
                    Revision {r.number} ({day(r.publishedAt)})
                  </Link>
                </li>
              ))}
          </ul>
        </nav>
      )}

      <section aria-labelledby="awards-heading">
        <h2 id="awards-heading">Awards</h2>
        {data.awards.length === 0 && <p>This contest has no awards.</p>}
        {/* Period awards first; whole-contest awards (the overall winner) last, set apart and larger
            (owner, 2026-12-13: "the overall winner is the most important prize"). */}
        {[data.awards.filter((a) => a.segment !== null), data.awards.filter((a) => a.segment === null)].map((group, g) => {
          const whole = g === 1 && data.awards.some((a) => a.segment !== null);
          return group.length === 0 ? null : (
            <ul key={g} className={whole ? 'award-cards award-cards--whole' : 'award-cards'}>
              {group.map((a) => (
                <AwardCard key={a.id} award={a} hero={whole} />
              ))}
            </ul>
          );
        })}
      </section>

      {/* Only periods without an award card of their own: the cards above already name those
          winners (owner, 2026-12-13). */}
      {periodsWithoutCard.length > 0 && (
        <section aria-labelledby="segments-heading">
          <h2 id="segments-heading">Period winners</h2>
          <ul>
            {periodsWithoutCard.map((s) => (
              <li key={s.id}>
                {s.title}:{' '}
                {s.winners.length
                  ? s.winners.map((w, i) => (
                      <span key={`${w.award}|${w.callsign}`}>
                        {i > 0 && ', '}
                        {w.flag && <Flag code={w.flag} />}
                        {w.callsign} ({w.award})
                      </span>
                    ))
                  : 'not awarded'}
              </li>
            ))}
          </ul>
        </section>
      )}

      <FinalTable contestId={data.contest.id} data={data} revision={data.revision.number} />

      <section aria-labelledby="adjustments-heading">
        <h2 id="adjustments-heading">Adjustments</h2>
        {data.adjustments.length === 0 ? (
          <p>The judges made no adjustments.</p>
        ) : (
          <div className="table-wrap" role="region" aria-label="Adjustments" tabIndex={0}>
            <table className="table">
              <caption>Judges' adjustments</caption>
              <thead>
                <tr>
                  <th scope="col">Entrant</th>
                  <ColumnHeader label="Table" info="The results table the adjustment applies to, or All for every table." />
                  <ColumnHeader label="Effect" info="What the adjustment changed in the entrant's score." />
                  <th scope="col">Reason</th>
                  <ColumnHeader label="Revision" info="The results revision that made this adjustment. Every revision is kept and can be viewed." />
                </tr>
              </thead>
              <tbody>
                {data.adjustments.map((a, i) => (
                  <tr key={i}>
                    <td>
                      <QrzLink callsign={a.callsign} />
                    </td>
                    <td>{a.board ? (data.boards.find((b) => b.id === a.board)?.title ?? a.board) : 'All'}</td>
                    <td>{a.effect}</td>
                    <td>{a.reason}</td>
                    <td>{a.revision}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {data.funAwards && data.funAwards.length > 0 && (
        <section aria-labelledby="fun-heading" className="fun-awards">
          <h2 id="fun-heading">Fun awards</h2>
          <p>Unofficial: for fun; these don’t affect the results.</p>
          <ul className="fun-cards">
            {data.funAwards.map((f) => (
              <li key={f.kind} className="fun-card">
                <FunWaves className="fun-card__waves" />
                <div className="fun-card__head">
                  <span className="fun-card__medal">
                    <FunIcon kind={f.kind} className="fun-card__icon" />
                  </span>
                  <h3 className="fun-card__label">{f.label}</h3>
                </div>
                {/* One winner per line, so joint winners line up (owner, 2026-12-13). */}
                <ul className="fun-card__callsign">
                  {f.winners.map((w) => (
                    <li key={w.callsign}>
                      {w.flag && <Flag code={w.flag} />}
                      {w.certificate ? <Link to={`/certificates/${w.certificate}`}>{w.callsign}</Link> : w.callsign}
                    </li>
                  ))}
                </ul>
                <p className="fun-card__figure">
                  <FunFigure text={f.figure} />
                </p>
                {f.joint && <p className="fun-card__joint">Joint winners</p>}
              </li>
            ))}
          </ul>
          <p>
            <Link to={`/contests/${encodeURIComponent(data.contest.id)}/fun-certificates`}>Print all fun certificates</Link>
          </p>
        </section>
      )}
    </>
  );
}
