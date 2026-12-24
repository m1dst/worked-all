/**
 * An entrant's progress in a contest (006 US3): score card per board, progress grid and map, open
 * to everyone. On their own page, the entrant also sees "What you need next" and a link to their
 * explained contacts (005). Never contacts, worked callsigns or times.
 */
import { Avatar } from '../avatar/Avatar.js';
import { useEffect, useState } from 'react';
import { Link, useRouter } from '@sdarc/radio-kit/web';
import { ErrorSummary } from '../frame/forms.js';
import { useApp } from '../lib/app-state.js';
import { api } from '../lib/site.js';
import { ProgressGrid, type GridData } from '../public/grid.js';
import { ProgressMap, type MapData } from '../public/map.js';
import { BingoCard, type CardData } from '../public/BingoCard.js';
import { signed } from './Leaderboard.js';
import { PageBanner } from '../frame/PageBanner.js';
import { QrzLink } from '../frame/QrzLink.js';
import { Flag } from '../frame/Flag.js';

interface EntrantView {
  callsign: string;
  /** 027: the approved photo's version, or null for the callsign badge. */
  avatar?: number | null;
  /** 028: the entrant's flag, when they have a home country. */
  flag?: string;
  group: string | null;
  contest: { id: string; title: string };
  boards: { id: string; title: string; rank: number; total: number; breakdown: Record<string, number>; entrants: number; adjustment?: number }[];
  /** Judges' adjustments in force (007): effect and public reason. */
  adjustments?: { board: string | null; effect: string; reason: string }[];
  grid: GridData | null;
  map: MapData | null;
  /** 011: a Bingo contest's public card. */
  card?: CardData | null;
  /** 011: each period's score and rank. */
  segments?: { id: string; title: string; score: number; rank: number | null; board: string }[];
}

export function Entrant({ contestId, callsign }: { contestId: string; callsign: string }) {
  const { principal } = useApp();
  const { navigate } = useRouter();
  const [view, setView] = useState<EntrantView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [next, setNext] = useState<{ label: string; flag?: string; holders: number }[] | null>(null);
  const [ownCard, setOwnCard] = useState<CardData | null>(null);
  const own = principal?.callsign === callsign.toUpperCase();

  useEffect(() => {
    setView(null);
    setError(null);
    let live = true;
    api.get<EntrantView | { redirect: string }>(`/contests/${encodeURIComponent(contestId)}/entrants/${encodeURIComponent(callsign)}`).then(
      (r) => {
        if (!live) return;
        // 040 (research R7): a link under an old callsign goes on to the primary's page, as wrapped does.
        if ('redirect' in r) return navigate(`/contests/${encodeURIComponent(contestId)}/entrants/${encodeURIComponent(r.redirect)}`, { replace: true });
        setView(r);
      },
      (e) => live && setError(api.errorText(e)),
    );
    return () => {
      live = false;
    };
  }, [contestId, callsign, navigate]);
  // 011: on their own page, the entrant's card shows each square's marking contact.
  const bingo = !!view?.card;
  useEffect(() => {
    setOwnCard(null);
    if (own && bingo)
      api.get<{ card: CardData }>(`/me/contests/${encodeURIComponent(contestId)}/card`).then(
        (r) => setOwnCard(r.card),
        () => setOwnCard(null),
      );
  }, [own, bingo, contestId]);
  useEffect(() => {
    setNext(null);
    if (own)
      api.get<{ items: { label: string; flag?: string; holders: number }[] }>(`/contests/${encodeURIComponent(contestId)}/me/next`).then(
        (r) => setNext(r.items),
        () => setNext([]),
      );
  }, [own, contestId]);

  if (!view)
    return (
      <>
        <PageBanner art="antenna" title={callsign.toUpperCase()} />
        {error ? <p>{error.includes('Not entered') ? 'Not entered in this contest.' : error}</p> : <p>Loading…</p>}
        <ErrorSummary message={error && !error.includes('Not entered') ? error : null} />
      </>
    );

  const base = `/contests/${encodeURIComponent(view.contest.id)}`;
  return (
    <>
      <PageBanner
        art="antenna"
        title={
          <>
            {view.flag && <Flag code={view.flag} />}
            {view.callsign}
          </>
        }
      >
        <p className="crumbs hero__crumbs">
          <Link to={base}>← {view.contest.title}</Link>
          {' · '}
          <QrzLink callsign={view.callsign}>{`View ${view.callsign} on QRZ.com`}</QrzLink>
        </p>
      </PageBanner>
      <div className="entrant-head">
        <Avatar callsign={view.callsign} size="large" version={view.avatar} />
        {view.group && <p>Club: {view.group}</p>}
      </div>
      {view.boards.length === 0 ? (
        <p>No score yet.</p>
      ) : (
        <ul className="cards">
          {view.boards.map((b) => (
            <li key={b.id} className="card">
              <h2 className="h3">
                <Link to={`${base}/leaderboards/${encodeURIComponent(b.id)}`}>{b.title}</Link>
              </h2>
              <p>
                <strong>{b.total}</strong>, {ordinal(b.rank)} of {b.entrants}
              </p>
              {Object.keys(b.breakdown).length > 0 && (
                <p className="field__hint">
                  {Object.entries(b.breakdown)
                    .map(([k, v]) => `${k}: ${v}`)
                    .join(' · ')}
                </p>
              )}
              {(b.adjustment ?? 0) !== 0 && <p className="field__hint">Includes a judges' adjustment of {signed(b.adjustment!)}</p>}
            </li>
          ))}
        </ul>
      )}
      {(view.adjustments?.length ?? 0) > 0 && (
        <section aria-labelledby="adjustments-heading">
          <h2 id="adjustments-heading">Judges' adjustments</h2>
          <ul>
            {view.adjustments!.map((a, i) => (
              <li key={i}>
                {a.effect}: {a.reason}
              </li>
            ))}
          </ul>
        </section>
      )}
      {own && (
        <section aria-labelledby="next-heading">
          <h2 id="next-heading">What you need next</h2>
          {next === null ? (
            <p>Loading…</p>
          ) : next.length === 0 ? (
            <p>Nothing to suggest yet.</p>
          ) : (
            <ol>
              {next.map((n) => (
                <li key={n.label}>
                  {n.flag && <Flag code={n.flag} />}
                  {n.label}{' '}
                  <span className="field__hint">
                    ({n.holders} {n.holders === 1 ? 'entrant has' : 'entrants have'} it)
                  </span>
                </li>
              ))}
            </ol>
          )}
          <p>
            <Link to={`${base}/my-contacts`}>Your contacts</Link>
          </p>
        </section>
      )}
      {view.card && <BingoCard card={ownCard ?? view.card} caption={`${view.callsign}'s Bingo card`} />}
      {(view.segments?.length ?? 0) > 0 && (
        <section aria-labelledby="months-heading">
          <h2 id="months-heading">Months</h2>
          <ul>
            {view.segments!.map((s) => (
              <li key={s.id}>
                <Link to={`${base}/leaderboards/${encodeURIComponent(s.board)}`}>{s.title}</Link>: {s.score}
                {s.rank !== null && s.score > 0 ? `, ${ordinal(s.rank)}` : ''}
              </li>
            ))}
          </ul>
        </section>
      )}
      {view.map && <ProgressMap data={view.map} title={`${view.callsign}'s ${view.contest.title} map`} />}
      {view.grid && <ProgressGrid grid={view.grid} caption={`${view.callsign}'s progress`} />}
    </>
  );
}

/** 1st, 2nd, 3rd, 4th … 11th, 12th, 13th … 21st, 22nd. */
export function ordinal(n: number): string {
  const t = n % 100;
  if (t >= 11 && t <= 13) return `${n}th`;
  return `${n}${['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
}
