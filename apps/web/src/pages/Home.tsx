/** Placeholder home (004; feature 006 replaces it): the club's contests, with links to enter. */
import { useEffect, useState } from 'react';
import { Link } from '@sdarc/radio-kit/web';
import { ErrorSummary } from '../frame/forms.js';
import { useApp } from '../lib/app-state.js';
import { api, formatUtc } from '../lib/site.js';

interface ContestSummary {
  id: string;
  title: string;
  status: string;
  startsAt: string;
  endsAt: string;
  uploadsCloseAt: string;
  entryOpen: boolean;
}

const STATUS: Record<string, string> = { published: 'Starts soon', open: 'Open now', closed: 'Finished: late logs still accepted' };

export function Home() {
  const { config, principal } = useApp();
  const [contests, setContests] = useState<ContestSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api.get<ContestSummary[]>('/contests').then(setContests, (e: unknown) => setError(api.errorText(e)));
  }, []);
  return (
    <>
      <h1 tabIndex={-1}>{config?.clubName ?? 'Club'} Worked All</h1>
      <p className="lead">Collect countries, squares, members and more over the year, scored automatically from your log.</p>
      {!principal && (
        <p className="row">
          <Link to="/register" className="btn btn--primary">
            Register
          </Link>
          <Link to="/signin" className="btn">
            Sign in
          </Link>
        </p>
      )}
      <h2>Contests</h2>
      <ErrorSummary message={error} />
      {contests === null && !error && <p>Loading contests…</p>}
      {contests?.length === 0 && <p>There are no contests to enter at the moment.</p>}
      <ul className="cards">
        {contests?.map((c) => (
          <li key={c.id} className="card">
            <h3>{c.title}</h3>
            <p className="tag">{STATUS[c.status] ?? c.status}</p>
            <p>
              {formatUtc(c.startsAt)} to {formatUtc(c.endsAt)}. Logs by {formatUtc(c.uploadsCloseAt)}.
            </p>
            {c.entryOpen && (
              <Link to={`/contests/${encodeURIComponent(c.id)}/enter`} className="btn btn--primary">
                Enter {c.title}
              </Link>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
