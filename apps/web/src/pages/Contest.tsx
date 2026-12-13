/**
 * A contest's public page (006 US2): tabs Overview, Rules, Leaderboards, Activity and Changelog,
 * each its own URL (`/contests/:id`, `/contests/:id/rules`, …). Results arrive with feature 007.
 */
import { lazy, Suspense, useEffect, useState } from 'react';
import { Link, useRouter } from '@sdarc/radio-kit/web';
import { ErrorSummary } from '../frame/forms.js';
import { useApp } from '../lib/app-state.js';
import { PageBanner } from '../frame/PageBanner.js';
import { api, formatUtc } from '../lib/site.js';
import { RulesView, type RulesViewData } from '../public/rules-view.js';
import { Explained } from '../frame/InfoTip.js';
import { Flag } from '../frame/Flag.js';

// The Results tab loads on its own (its award and fun cards), keeping the main bundle in budget.
const Results = lazy(() => import('./Results.js').then((m) => ({ default: m.Results })));

export type ContestTab = 'overview' | 'rules' | 'leaderboards' | 'results' | 'activity' | 'changelog';

interface Overview {
  id: string;
  title: string;
  tagline: string | null;
  status: string;
  startsAt: string;
  endsAt: string;
  uploadsCloseAt: string;
  rule: string;
  entrants: number;
  boards: { id: string; title: string; entrants: number }[];
  /** 011: the period in progress. */
  currentSegment?: { id: string; title: string; counts: string; board: string | null } | null;
  /** 025: a contest re-run from members' logs, and the organiser's note about it. */
  rerun?: { note: string };
}

const TABS: { tab: ContestTab; label: string; path: string }[] = [
  { tab: 'overview', label: 'Overview', path: '' },
  { tab: 'rules', label: 'Rules', path: '/rules' },
  { tab: 'leaderboards', label: 'Leaderboards', path: '/leaderboards' },
  { tab: 'results', label: 'Results', path: '/results' },
  { tab: 'activity', label: 'Activity', path: '/activity' },
  { tab: 'changelog', label: 'Changelog', path: '/changelog' },
];
const STATUS: Record<string, string> = { published: 'Opens soon', open: 'Open', closed: 'Uploads closing', judging: 'Results pending', final: 'Final' };

/** "1 Jan 2027" (021: the banner's subtitle). */
const dateOnly = (iso: string) => formatUtc(iso).split(',')[0]!;

function useJson<T>(path: string): { data: T | null; error: string | null } {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setData(null);
    setError(null);
    api.get<T>(path).then(setData, (e) => setError(api.errorText(e)));
  }, [path]);
  return { data, error };
}

/** `top`: the cards sit directly under the page's h1 (the Leaderboards tab), so they are h2s, styled as before (019). */
function Boards({ o, top = false }: { o: Overview; top?: boolean }) {
  const Heading = top ? 'h2' : 'h3';
  return (
    <ul className="cards">
      {o.boards.map((b) => (
        <li key={b.id} className="card">
          <Heading className={top ? 'h3' : undefined}>
            <Link to={`/contests/${encodeURIComponent(o.id)}/leaderboards/${encodeURIComponent(b.id)}`}>{b.title}</Link>
          </Heading>
          <p>
            {b.entrants} {b.entrants === 1 ? 'entrant' : 'entrants'}
          </p>
        </li>
      ))}
    </ul>
  );
}

function Lines({ id, kind }: { id: string; kind: 'activity' | 'changelog' }) {
  const { data, error } = useJson<{ callsign?: string; label?: string; on?: string; at?: string; text?: string }[]>(
    `/contests/${encodeURIComponent(id)}/${kind}`,
  );
  if (error) return <ErrorSummary message={error} />;
  if (!data) return <p>Loading…</p>;
  if (!data.length) return <p>{kind === 'activity' ? 'No activity yet.' : 'No changes yet.'}</p>;
  return (
    <ul className="activity">
      {data.map((x, i) =>
        kind === 'activity' ? (
          <li key={i}>
            {x.callsign} worked {x.label} <span className="field__hint">({x.on})</span>
          </li>
        ) : (
          <li key={i}>
            <span className="field__hint">{formatUtc(x.at)}:</span> {x.text}
          </li>
        ),
      )}
    </ul>
  );
}

function Rules({ id }: { id: string }) {
  const { data, error } = useJson<
    RulesViewData & {
      bingo?: { fingerprint: string | null; seed: string | null };
      secretBonuses?: { scope: string }[];
      countries?: { id: string; name: string; flag: string }[];
    }
  >(`/contests/${encodeURIComponent(id)}/rules`);
  if (error) return <ErrorSummary message={error} />;
  if (!data) return <p>Loading…</p>;
  return (
    <>
      <RulesView view={data} />
      {data.countries && (
        // 028: the countries that count, each with its flag; a long list starts closed.
        <details className="countries" open={data.countries.length <= 20}>
          <summary>The {data.countries.length} countries that count</summary>
          <ul>
            {data.countries.map((c) => (
              <li key={c.id}>
                <Flag code={c.flag} />
                {c.name}
              </li>
            ))}
          </ul>
        </details>
      )}
      {data.bingo?.fingerprint && (
        <p>
          Card fingerprint: <code className="break">{data.bingo.fingerprint}</code>.{' '}
          <Link to={`/contests/${encodeURIComponent(id)}/cards`}>Check the cards</Link>
        </p>
      )}
      {data.secretBonuses && data.secretBonuses.length > 0 && (
        <p>
          <Link to={`/contests/${encodeURIComponent(id)}/secrets`}>Check the secret bonuses</Link>: their fingerprints in full, and the rules once they are
          revealed.
        </p>
      )}
    </>
  );
}

export function Contest({ contestId, tab, revision }: { contestId: string; tab: ContestTab; revision?: number }) {
  const { principal, config } = useApp();
  const { path } = useRouter();
  const { data: o, error } = useJson<Overview>(`/contests/${encodeURIComponent(contestId)}`);
  if (!o)
    return (
      <>
        <PageBanner pill={config?.clubName ?? 'Contest'} title="Contest" />
        <ErrorSummary message={error} />
        {!error && <p>Loading…</p>}
      </>
    );
  const base = `/contests/${encodeURIComponent(o.id)}`;
  return (
    <>
      <PageBanner
        pill={config?.clubName ?? 'Contest'}
        title={o.title}
        subtitle={`${dateOnly(o.startsAt)} to ${dateOnly(o.endsAt)} · ${STATUS[o.status] ?? o.status}`}
      />
      <nav aria-label="Contest" className="tabs">
        <ul>
          {TABS.map((t) => (
            <li key={t.tab}>
              <Link to={`${base}${t.path}`} aria-current={t.tab === tab && path.startsWith(`${base}${t.path}`) ? 'page' : undefined}>
                {t.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {o.rerun && (tab === 'overview' || tab === 'results') && <p className="notice notice--info">{o.rerun.note}</p>}
      {tab === 'overview' && (
        <>
          {o.tagline && <p className="lead">{o.tagline}</p>}
          <dl className="facts">
            <dt>
              <Explained label="status" info="Opens soon, Open (taking logs), Uploads closing, Results pending or Final.">
                Status
              </Explained>
            </dt>
            <dd>{STATUS[o.status] ?? o.status}</dd>
            <dt>
              <Explained label="dates" info="Contacts made between these times (UTC) count. The end is not included.">
                Dates
              </Explained>
            </dt>
            <dd>
              {formatUtc(o.startsAt)} to {formatUtc(o.endsAt)}
            </dd>
            <dt>
              <Explained label="logs by" info="The last moment you can upload a log for this contest (UTC).">
                Logs by
              </Explained>
            </dt>
            <dd>{formatUtc(o.uploadsCloseAt)}</dd>
            <dt>
              <Explained label="who can enter" info="Register with your callsign, then enter the contest from its page. The rules page has the details.">
                Who can enter
              </Explained>
            </dt>
            <dd>{o.rule}</dd>
            <dt>
              <Explained label="entrants" info="Stations that have entered this contest so far.">
                Entrants
              </Explained>
            </dt>
            <dd>{o.entrants}</dd>
          </dl>
          {o.currentSegment && (
            <p className="notice notice--info">
              This month:{' '}
              {o.currentSegment.board ? (
                <Link to={`${base}/leaderboards/${encodeURIComponent(o.currentSegment.board)}`}>{o.currentSegment.title}</Link>
              ) : (
                o.currentSegment.title
              )}
              , {o.currentSegment.counts}
            </p>
          )}
          <p className="row">
            <Link to={`${base}/enter`} className="btn btn--primary">
              Enter or manage your entry
            </Link>
            {principal && (
              <Link to="/upload" className="btn">
                Upload your log
              </Link>
            )}
          </p>
          <h2>Leaderboards</h2>
          <Boards o={o} />
        </>
      )}
      {tab === 'rules' && <Rules id={o.id} />}
      {tab === 'leaderboards' && <Boards o={o} top />}
      {tab === 'results' && (
        <Suspense fallback={<p role="status">Loading…</p>}>
          <Results contestId={o.id} {...(revision ? { revision } : {})} />
        </Suspense>
      )}
      {tab === 'activity' && <Lines id={o.id} kind="activity" />}
      {tab === 'changelog' && <Lines id={o.id} kind="changelog" />}
    </>
  );
}
