/**
 * 029 (US5, FR-016): the club's Year on the Air: club totals and the members who made theirs
 * public, never anyone else. Uses the story player, so it works the same way as a member's.
 */
import { useEffect, useState } from 'react';
import { Link } from '@sdarc/radio-kit/web';
import type { ClubYear } from '@worked-all/rules-engine';
import { api } from '../lib/site.js';
import { useApp } from '../lib/app-state.js';
import { ErrorSummary } from '../frame/forms.js';
import { MONTHS } from './cards.js';
import { Burst, Donut, topShares, WorldDots } from './cards/charts.js';
import { CountUp, fmt } from './count-up.js';
import { Player, type Card } from './Player.js';
import './wrapped.css';

type ClubResponse =
  | { status: 'ok'; year: number; period: { from: number; to: number }; club: { name: string | null; logoUrl: string | null }; figures: ClubYear }
  | { status: 'none'; year: number };

const pct = (n: number, total: number) => `${Math.round((n / (total || 1)) * 100)}%`;

export function clubCards(f: ClubYear, year: number, name: string): Card[] {
  const totalBands = f.bands.reduce((s, [, n]) => s + n, 0);
  const groups: [string, number][] = [
    ['CW', f.modes.cw],
    ['Phone', f.modes.phone],
    ['Digital', f.modes.digital],
  ];
  return [
    {
      id: 'club',
      theme: 1,
      headline: `${fmt(f.contacts)} contacts`,
      title: (
        <>
          <CountUp value={f.contacts} /> contacts
        </>
      ),
      body: (
        <>
          <p className="wrap-lead">
            {name}'s {year} on the air
          </p>
          <p className="wrap-line">{fmt(f.members)} members in the club's schemes this year.</p>
        </>
      ),
    },
    {
      id: 'clubWorld',
      theme: 6,
      title: `${fmt(f.countries)} ${f.countries === 1 ? 'country' : 'countries'}`,
      body: (
        <>
          <WorldDots points={f.points} />
          <p className="wrap-line">Every country the club worked together.</p>
        </>
      ),
    },
    {
      id: 'clubBands',
      theme: 4,
      title: `${MONTHS[f.topMonth - 1]} was the busiest month`,
      body: (
        <>
          <Donut parts={topShares(f.bands)} />
          <table className="visually-hidden">
            <caption>Contacts per band</caption>
            <tbody>
              {f.bands.map(([band, n]) => (
                <tr key={band}>
                  <th scope="row">{band}</th>
                  <td>{fmt(n)}</td>
                  <td>{pct(n, totalBands)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <ul className="wrap-split">
            {groups.map(([label, n], i) => (
              <li key={label} data-i={i}>
                <span className="wrap-split-label">
                  {label} {pct(n, f.contacts)}
                </span>
                <svg className="wrap-split-bar" viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true" focusable="false">
                  <rect className="wrap-split-track" width="100" height="6" rx="3" />
                  <rect className="wrap-split-fill" width={Math.round((n / (f.contacts || 1)) * 100)} height="6" rx="3" />
                </svg>
              </li>
            ))}
          </ul>
        </>
      ),
    },
    {
      id: 'members',
      theme: 15,
      title: 'Watch their years',
      body: f.publicMembers.length ? (
        <>
          <Burst />
          <ul className="wrap-members" aria-label="Members who shared their year">
            {f.publicMembers.map((c, i) => (
              <li key={c} data-i={Math.min(i, 11)}>
                <Link to={`/wrapped/${year}/${c}`}>{c}</Link>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="wrap-line">No one has shared their year yet.</p>
      ),
    },
  ];
}

export function ClubStory({ year }: { year: string }) {
  const { config } = useApp();
  const [data, setData] = useState<ClubResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setData(null);
    api.get<ClubResponse>(`/wrapped/${encodeURIComponent(year)}`).then(
      (r) => live && setData(r),
      (e: unknown) => live && setError(api.errorText(e)),
    );
    return () => {
      live = false;
    };
  }, [year]);
  if (error) return <ErrorSummary title="We couldn't load the club's year" message={error} />;
  if (!data) return <p role="status">Loading…</p>;
  if (data.status === 'none')
    return (
      <section className="wrap-page wrap-message">
        <h1>Nothing to see here</h1>
        <p>There's no club Year on the Air for {data.year}.</p>
      </section>
    );
  const name = data.club.name ?? 'The club';
  return (
    <section className="wrap-page">
      <h1 className="visually-hidden">
        {name}'s {data.year} on the air
      </h1>
      <Player label={`${name}'s ${data.year} on the air`} cards={clubCards(data.figures, data.year, name)} music={config?.music ?? null} />
    </section>
  );
}

export default ClubStory;
