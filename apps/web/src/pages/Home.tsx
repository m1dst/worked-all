/**
 * Home (006 US2; contracts/pages.md): the contests running now with the time left to upload and
 * their top five, contests opening soon, the call to action, and recent activity. 037: a notice
 * card first in the Contests list when the club's contest runs on another site.
 */
import { Winners } from './HallOfFame.js';
import { useEffect, useState } from 'react';
import { Link } from '@sdarc/radio-kit/web';
import { ErrorSummary } from '../frame/forms.js';
import { useApp } from '../lib/app-state.js';
import { api, formatUtc, type SiteNotice } from '../lib/site.js';
import { PageBanner } from '../frame/PageBanner.js';
import { QrzLink } from '../frame/QrzLink.js';
import { WrappedBanner } from '../wrapped/Banner.js';

interface HomeContest {
  id: string;
  title: string;
  status: string;
  startsAt: string;
  uploadsCloseAt: string;
  takingUploads: boolean;
  entrants: number;
  board: { id: string; title: string } | null;
  top: { rank: number; callsign: string; total: number }[];
}
interface HomeView {
  contests: HomeContest[];
  activity: { contest: string; callsign: string; label: string; on: string }[];
  /** 007: contests whose results came out in the last 30 days. */
  winners?: { id: string; title: string; publishedAt: string; awards: { title: string; callsigns: string[]; flags?: (string | null)[]; whole?: boolean }[] }[];
  /** 029: the Year on the Air edition showing, for the banner. */
  wrapped?: { year: number } | null;
}

/** "12 days left to upload", "1 day left", "Last day to upload". */
export function timeLeft(untilIso: string, nowMs = Date.now()): string {
  const days = Math.floor((Date.parse(untilIso) - nowMs) / 86_400_000);
  if (days >= 2) return `${days} days left to upload`;
  if (days === 1) return '1 day left to upload';
  return 'Last day to upload';
}

const PLACES = ['1st', '2nd', '3rd'];

/**
 * 037 (contracts/ui.md): a contest run on another site. Its heading is not a link, so the card
 * doesn't lift on hover; the one link leaves the site and says so.
 */
function NoticeCard({ notice }: { notice: SiteNotice }) {
  return (
    <li className="card card--notice">
      <h3>{notice.title}</h3>
      <p className="tag" id="home-notice-where">
        On another site
      </p>
      <p>{notice.text}</p>
      <a className="btn" href={notice.url} rel="noopener noreferrer" aria-describedby="home-notice-where">
        {notice.linkText}
      </a>
    </li>
  );
}

export function Home() {
  const { config, principal } = useApp();
  const [view, setView] = useState<HomeView | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api.get<HomeView>('/home').then(setView, (e: unknown) => setError(api.errorText(e)));
  }, []);
  const titleOf = (id: string) => view?.contests.find((c) => c.id === id)?.title ?? id;

  return (
    <>
      {view?.wrapped && <WrappedBanner year={view.wrapped.year} callsign={principal?.callsign ?? null} club={config?.clubName ?? 'The club'} />}
      <PageBanner
        title={`${config?.clubName ?? 'Club'} Worked All`}
        subtitle="Collect countries, squares, members and more over the year, scored automatically from your log."
      >
        <p className="row hero__actions">
          {principal ? (
            <Link to="/upload" className="btn btn--primary">
              Upload your log
            </Link>
          ) : (
            <>
              <Link to="/register" className="btn btn--cta">
                Register
              </Link>
              <Link to="/signin" className="btn">
                Sign in
              </Link>
            </>
          )}
        </p>
      </PageBanner>
      <h2>Contests</h2>
      <ErrorSummary message={error} />
      {view === null && !error && <p>Loading contests…</p>}
      <ul className="cards">
        {config?.notice && <NoticeCard notice={config.notice} />}
        {view?.contests.map((c) => (
          <li key={c.id} className="card">
            <h3>
              <Link to={`/contests/${encodeURIComponent(c.id)}`}>{c.title}</Link>
            </h3>
            {c.status === 'published' ? (
              <p className="tag">Opens {formatUtc(c.startsAt)}</p>
            ) : c.takingUploads ? (
              <p className="tag">{timeLeft(c.uploadsCloseAt)}</p>
            ) : (
              <p className="tag">Uploads closed</p>
            )}
            {c.top.length > 0 && c.board && (
              <>
                <ol className="top5" aria-label={`${c.title}: top ${c.top.length}`}>
                  {c.top.map((t) => (
                    <li key={t.callsign}>
                      <span className="top5__place">{PLACES[t.rank - 1] ?? `${t.rank}th`}</span>{' '}
                      <Link to={`/contests/${encodeURIComponent(c.id)}/entrants/${encodeURIComponent(t.callsign)}`}>{t.callsign}</Link>
                      <QrzLink callsign={t.callsign} compact /> {t.total}
                    </li>
                  ))}
                </ol>
                <p>
                  <Link to={`/contests/${encodeURIComponent(c.id)}/leaderboards/${encodeURIComponent(c.board.id)}`}>
                    Full leaderboard ({c.entrants} {c.entrants === 1 ? 'entrant' : 'entrants'})
                  </Link>
                </p>
              </>
            )}
            {(c.takingUploads || c.status === 'published') && (
              <Link to={`/contests/${encodeURIComponent(c.id)}/enter`} className="btn">
                Enter {c.title}
              </Link>
            )}
          </li>
        ))}
      </ul>
      {view?.contests.length === 0 && (
        <p>{config?.notice ? 'There are no Worked All contests to enter at the moment.' : 'There are no contests to enter at the moment.'}</p>
      )}
      {view && (view.winners?.length ?? 0) > 0 && (
        <section aria-labelledby="home-winners">
          <h2 id="home-winners">Winners announced</h2>
          {/* The Hall of Fame's card and winner list, in the same order (owner, 2026-12-13). */}
          <ul className="cards winners-cards">
            {view.winners!.map((w) => (
              <li key={w.id} className="card">
                <h3>
                  <Link to={`/contests/${encodeURIComponent(w.id)}/results`}>{w.title}</Link>
                </h3>
                <Winners winners={w.awards.map((a) => ({ table: a.title, callsigns: a.callsigns, flags: a.flags ?? [], whole: a.whole === true }))} />
                <p>
                  <Link to={`/contests/${encodeURIComponent(w.id)}/results`}>Full results</Link>
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}
      {view && view.activity.length > 0 && (
        <section aria-labelledby="home-activity">
          <h2 id="home-activity">Recent activity</h2>
          <ul className="activity">
            {view.activity.map((a, i) => (
              <li key={i}>
                {a.callsign} worked {a.label}{' '}
                <span className="field__hint">
                  ({titleOf(a.contest)}, {a.on})
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
