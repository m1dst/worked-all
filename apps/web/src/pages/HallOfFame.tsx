/**
 * The Hall of Fame (006 US4) and an archived scheme's page. Past schemes are shown exactly as
 * published at the time, never re-scored (owner's decision 2026-12-02).
 */
import { useEffect, useState } from 'react';
import { Link } from '@sdarc/radio-kit/web';
import { ErrorSummary } from '../frame/forms.js';
import { PageBanner } from '../frame/PageBanner.js';
import { QrzLink } from '../frame/QrzLink.js';
import { Flag } from '../frame/Flag.js';
import { Cup } from '../frame/Winner.js';
import { columnTops, LeagueLegend, numberOf, OverallMark, TopMark } from '../frame/League.js';
import { api } from '../lib/site.js';
import { ColumnHeader } from '../frame/InfoTip.js';

type Scheme =
  | { kind: 'site'; id: string; title: string; status: string; winners?: { table: string; callsigns: string[]; flags?: (string | null)[] }[] }
  | { kind: 'archive'; id: string; title: string; winners: { table: string; callsigns: string[]; flags?: (string | null)[] }[] };

interface Archived {
  id: string;
  title: string;
  year: number;
  startsOn: string | null;
  endsOn: string | null;
  sourceUrl: string | null;
  note: string | null;
  tables: { title: string; columns: string[]; rows: { place: number; callsign: string; flag?: string; score: string; extra: string[] }[] }[];
}

/** A table's winners: each callsign links to QRZ.com (021 US3), with the cup beside the table's name. */
export function Winners({ winners }: { winners: { table: string; callsigns: string[]; flags?: (string | null)[]; whole?: boolean }[] }) {
  return (
    <ul className="winners">
      {winners.map((w, i) => (
        // The first whole-contest award after the period awards is set apart (owner, 2026-12-13).
        <li key={w.table} className={w.whole && i > 0 && !winners[i - 1]!.whole ? 'winners__whole' : undefined}>
          {/* Two aligned columns, the award then its winners (owner, 2026-12-14: the run-on lines were messy). */}
          <span className="winners__award">
            <Cup /> {w.table}:
          </span>{' '}
          {/* A tie reads "A and B" (or "A, B and C"); each flag stays with its callsign, and a wrapped
              line stays in the winners' column (owner, 2026-12-13). */}
          <span className="winners__who">
            {w.callsigns.map((c, i) => (
              <span key={c}>
                {i > 0 && (i === w.callsigns.length - 1 ? ' and ' : ', ')}
                <span className="winners__call">
                  <Flag code={w.flags?.[i] ?? ''} />
                  <QrzLink callsign={c} />
                </span>
              </span>
            ))}
          </span>
        </li>
      ))}
    </ul>
  );
}

function useJson<T>(path: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setData(null);
    setError(null);
    api.get<T>(path).then(setData, (e) => setError(api.errorText(e)));
  }, [path]);
  return { data, error };
}

export function HallOfFame() {
  const { data, error } = useJson<{ years: { year: number; schemes: Scheme[] }[] }>('/hall-of-fame');
  return (
    <>
      <PageBanner
        art="trophy"
        title="Hall of Fame"
        subtitle={
          data && data.years.length > 0
            ? `${data.years.length} ${data.years.length === 1 ? 'year' : 'years'} of Worked All schemes, with their winners`
            : 'Every Worked All scheme by year, with its winners'
        }
      />
      <ErrorSummary message={error} />
      {!data && !error && <p>Loading…</p>}
      {data?.years.length === 0 && <p>No schemes yet.</p>}
      {data?.years.map((y) => (
        <section key={y.year} aria-labelledby={`y${y.year}`}>
          <h2 id={`y${y.year}`}>{y.year}</h2>
          <ul className="cards winners-cards">
            {y.schemes.map((s) => (
              <li key={s.id} className="card">
                {s.kind === 'site' ? (
                  <>
                    <h3>
                      <Link to={`/contests/${encodeURIComponent(s.id)}`}>{s.title}</Link>
                    </h3>
                    <p className="tag">{s.status}</p>
                    {s.winners && s.winners.length > 0 && (
                      <>
                        <Winners winners={s.winners} />
                        <p>
                          <Link to={`/contests/${encodeURIComponent(s.id)}/results`}>Full results</Link>
                        </p>
                      </>
                    )}
                  </>
                ) : (
                  <>
                    <h3>
                      <Link to={`/hall-of-fame/${encodeURIComponent(s.id)}`}>{s.title}</Link>
                    </h3>
                    <Winners winners={s.winners} />
                  </>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

export function ArchivedScheme({ id }: { id: string }) {
  const { data: s, error } = useJson<Archived>(`/hall-of-fame/${encodeURIComponent(id)}`);
  if (!s)
    return (
      <>
        <PageBanner art="trophy" title="Hall of Fame" />
        <ErrorSummary message={error} />
        {!error && <p>Loading…</p>}
      </>
    );
  return (
    <>
      <PageBanner art="trophy" title={s.title} subtitle={`${s.year} · shown as published at the time`}>
        <p className="crumbs hero__crumbs">
          <Link to="/hall-of-fame">← All years</Link>
        </p>
      </PageBanner>
      {s.note && <p className="lead">{s.note}</p>}
      <p className="notice notice--info">
        Shown as published at the time; not re-scored.
        {s.sourceUrl && (
          <>
            {' '}
            <a href={s.sourceUrl} rel="noopener noreferrer">
              The original results
            </a>
            .
          </>
        )}
      </p>
      {s.tables.length > 0 && (
        <LeagueLegend
          top={s.tables.some((t) =>
            columnTops(
              t.rows.map((r) => r.extra.map(numberOf)),
              t.columns.length,
            ).some((v) => v !== null),
          )}
          winner={s.tables.length > 1 ? 'Winner' : 'Overall winner'}
        />
      )}
      {s.tables.map((t, i) => {
        // 021: the top published figure in each extra column, when the column is numeric.
        const tops = columnTops(
          t.rows.map((r) => r.extra.map(numberOf)),
          t.columns.length,
        );
        const winner = s.tables.length > 1 ? 'winner' : 'overall winner';
        return (
          <div key={i} className="table-wrap" role="region" aria-label={t.title} tabIndex={0}>
            <table className="table table--league">
              <caption>{t.title}</caption>
              <thead>
                <tr>
                  <ColumnHeader label="Place" info="The place in this table, worked out from the published scores (ties share a place)." />
                  <ColumnHeader label="Callsign" info="The entrant, as published. The callsign opens their QRZ.com page in a new tab." />
                  <ColumnHeader label="Score" info="The score exactly as published at the time; it is not re-scored." />
                  {t.columns.map((c) => (
                    <th key={c} scope="col">
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {t.rows.map((r) => (
                  <tr key={r.callsign}>
                    <td className="league__place">{r.place}</td>
                    <td className="league__call">
                      {r.flag && <Flag code={r.flag} />}
                      <QrzLink callsign={r.callsign} />
                      {r.place === 1 && <OverallMark label={winner} />}
                    </td>
                    <td className={r.place === 1 ? 'num league__overall' : 'num'}>{r.score}</td>
                    {r.extra.map((x, j) => {
                      const top = tops[j] !== null && numberOf(x) === tops[j];
                      return (
                        <td key={j} className={numberOf(x) === null ? undefined : top ? 'num league__top' : 'num'}>
                          {x}
                          {top && <TopMark />}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      })}
    </>
  );
}
