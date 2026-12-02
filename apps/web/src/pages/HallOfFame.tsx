/**
 * The Hall of Fame (006 US4) and an archived scheme's page. Past schemes are shown exactly as
 * published at the time, never re-scored (owner's decision 2026-12-02).
 */
import { useEffect, useState } from 'react';
import { Link } from '@sdarc/radio-kit/web';
import { ErrorSummary } from '../frame/forms.js';
import { api } from '../lib/site.js';

type Scheme =
  | { kind: 'site'; id: string; title: string; status: string; winners?: { table: string; callsigns: string[] }[] }
  | { kind: 'archive'; id: string; title: string; winners: { table: string; callsigns: string[] }[] };

interface Archived {
  id: string;
  title: string;
  year: number;
  startsOn: string | null;
  endsOn: string | null;
  sourceUrl: string | null;
  note: string | null;
  tables: { title: string; columns: string[]; rows: { place: number; callsign: string; score: string; extra: string[] }[] }[];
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
      <h1 tabIndex={-1}>Hall of Fame</h1>
      <p className="lead">Every Worked All scheme by year, with its winners.</p>
      <ErrorSummary message={error} />
      {!data && !error && <p>Loading…</p>}
      {data?.years.length === 0 && <p>No schemes yet.</p>}
      {data?.years.map((y) => (
        <section key={y.year} aria-labelledby={`y${y.year}`}>
          <h2 id={`y${y.year}`}>{y.year}</h2>
          <ul className="cards">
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
                        <ul>
                          {s.winners.map((w) => (
                            <li key={w.table}>
                              {w.table}: {w.callsigns.join(', ')}
                            </li>
                          ))}
                        </ul>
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
                    <ul>
                      {s.winners.map((w) => (
                        <li key={w.table}>
                          {w.table}: {w.callsigns.join(', ')}
                        </li>
                      ))}
                    </ul>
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
        <h1 tabIndex={-1}>Hall of Fame</h1>
        <ErrorSummary message={error} />
        {!error && <p>Loading…</p>}
      </>
    );
  return (
    <>
      <p className="crumbs">
        <Link to="/hall-of-fame">Hall of Fame</Link>
      </p>
      <h1 tabIndex={-1}>{s.title}</h1>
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
      {s.tables.map((t, i) => (
        <div key={i} className="table-wrap" role="region" aria-label={t.title} tabIndex={0}>
          <table className="table">
            <caption>{t.title}</caption>
            <thead>
              <tr>
                <th scope="col">Place</th>
                <th scope="col">Callsign</th>
                <th scope="col">Score</th>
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
                  <td>{r.place}</td>
                  <td>{r.callsign}</td>
                  <td>{r.score}</td>
                  {r.extra.map((x, j) => (
                    <td key={j}>{x}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </>
  );
}
