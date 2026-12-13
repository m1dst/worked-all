/**
 * 029 (spec US2, data-model.md): the cards of a member's story, in order. A card whose block is
 * missing is left out; fewer than 10 contacts gives the short version.
 */
import type { ReactNode } from 'react';
import type { MemberYear } from '@worked-all/rules-engine';
import { Avatar } from '../avatar/Avatar.js';
import { CountUp, fmt } from './count-up.js';
import type { Card } from './Player.js';
import { Burst } from './cards/charts.js';
import { bands, buddy, furthest, grids, modes, newForYou, outdoors, personality, rarest, schemes, world } from './cards/more.js';

export interface StoryData {
  year: number;
  period: { from: number; to: number };
  club: { name: string | null };
  avatar: { version: number } | null;
}

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const plural = (n: number, one: string, many = `${one}s`) => `${fmt(n)} ${n === 1 ? one : many}`;
const Line = ({ text }: { text: string | undefined }) => (text ? <p className="wrap-line">{text}</p> : null);

/** Radio waves rising behind the avatar (decorative). */
const Waves = () => (
  <svg className="wrap-waves" viewBox="0 0 200 200" aria-hidden="true" focusable="false">
    {[40, 65, 90].map((r) => (
      <circle key={r} cx="100" cy="100" r={r} />
    ))}
  </svg>
);

function hello(m: MemberYear, d: StoryData): Card {
  const club = d.club.name ? `${d.club.name}'s` : "the club's";
  return {
    id: 'hello',
    theme: 1,
    title: m.callsign,
    body: (
      <>
        <div className="wrap-hello-art">
          <Waves />
          <Avatar callsign={m.callsign} size="large" version={d.avatar?.version} />
        </div>
        <p className="wrap-lead wrap-rise">
          Your {d.year} in {club} schemes
        </p>
        <p className="wrap-line">This covers your contacts in the club's schemes this year.</p>
      </>
    ),
  };
}

function big(m: MemberYear): Card {
  const { lastYear, percentile } = m.big;
  const change =
    lastYear === undefined
      ? null
      : lastYear === m.contacts
        ? 'The same as last year.'
        : m.contacts > lastYear
          ? `Up from ${fmt(lastYear)} last year.`
          : `Last year you made ${fmt(lastYear)}.`;
  return {
    id: 'big',
    theme: 2,
    headline: plural(m.contacts, 'contact'),
    title: (
      <>
        <CountUp value={m.contacts} /> {m.contacts === 1 ? 'contact' : 'contacts'}
      </>
    ),
    body: (
      <>
        <p className="wrap-lead">in the club's schemes this year</p>
        <Line text={m.lines.big} />
        {change && <p className="wrap-line">{change}</p>}
        {percentile !== undefined && <p className="wrap-line">More than {percentile}% of the club.</p>}
      </>
    ),
  };
}

function rhythm(m: MemberYear): Card | null {
  const months = m.rhythm.months;
  const max = Math.max(...months);
  if (max === 0) return null;
  const W = 24;
  return {
    id: 'rhythm',
    theme: 3,
    title: 'Your rhythm',
    body: (
      <>
        <svg className="wrap-bars" viewBox={`0 0 ${12 * W} 100`} aria-hidden="true" focusable="false" preserveAspectRatio="none">
          {months.map((n, i) => {
            const h = n === 0 ? 0 : Math.max(2, Math.round((n / max) * 96));
            return (
              <rect
                key={i}
                className={i + 1 === m.rhythm.top ? 'wrap-bar wrap-bar--top' : 'wrap-bar'}
                data-i={i}
                x={i * W + 3}
                y={100 - h}
                width={W - 6}
                height={h}
                rx="3"
              />
            );
          })}
        </svg>
        <div className="wrap-bar-labels" aria-hidden="true">
          {MONTHS.map((n) => (
            <span key={n}>{n[0]}</span>
          ))}
        </div>
        <table className="visually-hidden">
          <caption>Contacts per month</caption>
          <tbody>
            {months.map((n, i) => (
              <tr key={i}>
                <th scope="row">{MONTHS[i]}</th>
                <td>{fmt(n)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <Line text={m.lines.rhythm} />
      </>
    ),
  };
}

function short(m: MemberYear): Card {
  const countries = m.world?.countries;
  return {
    id: 'short',
    theme: 2,
    title: 'A quiet year',
    body: (
      <p className="wrap-lead wrap-rise">
        A quiet year, but you were there: {plural(m.contacts, 'contact')}
        {countries ? `, ${plural(countries, 'country', 'countries')}` : ''}.
      </p>
    ),
  };
}

/** The six best figures, for the summary card and the share picture. */
export function summaryFigures(m: MemberYear): [string, string][] {
  const figures: [string, string][] = [['Contacts', fmt(m.contacts)]];
  if (m.world) figures.push(['Countries', fmt(m.world.countries)]);
  if (m.bands) figures.push(['Top band', m.bands.top]);
  if (m.modes) figures.push(['Top mode', m.modes.top]);
  if (m.furthest) figures.push(['Furthest', `${fmt(m.furthest.km)} km`]);
  if (m.grids) figures.push(['Squares', fmt(m.grids.count)]);
  if (figures.length < 6) figures.push(['Busiest month', MONTHS[m.rhythm.top - 1]!]);
  return figures.slice(0, 6);
}

/** The best figures on one card (US3 adds the share picture). */
function summary(m: MemberYear, d: StoryData, actions?: ReactNode): Card {
  const figures = summaryFigures(m);
  return {
    id: 'summary',
    theme: 15,
    title: `Your ${d.year} in one picture`,
    body: (
      <>
        <Burst />
        <dl className="wrap-summary">
          {figures.map(([k, v], i) => (
            <div key={k} data-i={i}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
        {actions}
      </>
    ),
  };
}

/** `actions`: what the last card offers (the story page adds the links and "Copy my link"). */
export function cardsFor(m: MemberYear, d: StoryData, actions?: ReactNode): Card[] {
  if (m.short)
    return [
      hello(m, d),
      {
        ...short(m),
        body: (
          <>
            {short(m).body}
            {actions}
          </>
        ),
      },
    ];
  return [
    hello(m, d),
    big(m),
    rhythm(m),
    bands(m),
    modes(m),
    world(m),
    newForYou(m),
    furthest(m),
    rarest(m),
    buddy(m),
    grids(m),
    outdoors(m),
    schemes(m),
    personality(m),
    summary(m, d, actions),
  ].filter((c): c is Card => c !== null);
}
